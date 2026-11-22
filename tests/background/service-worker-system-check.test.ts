import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import type { Settings } from '../../src/shared/protocol/settings-types';
import { parseSettings } from '../../src/shared/persistence/settings-schema';
import { providerOffNerStatus } from '../../src/shared/detection/detection-config';

import {
  SYSTEM_CHECK_STORAGE_KEY,
  buildSystemCheckResult,
} from '../../src/shared/persistence/system-check-storage';

const SETTINGS_KEY = 'pg_settings';
const EXTENSION_ID = 'test-extension-id';

/** Sender shape for popup / options / offscreen messages. */
const EXTENSION_SENDER = {
  id: EXTENSION_ID,
  url: 'chrome-extension://test/options/options.html',
} as chrome.runtime.MessageSender;
/** Sender shape for messages from our content scripts. */
const CONTENT_SENDER = {
  id: EXTENSION_ID,
  tab: { id: 7, url: 'https://chatgpt.com/c/1' },
} as chrome.runtime.MessageSender;

// Each test boots the background graph from scratch. Under coverage and the
// parallel suites in `validate:ci`, that import occasionally crosses Jest's
// 5 s default on a loaded machine even though the orchestration itself is
// fast; a 20 s ceiling keeps the suite honest without hiding a real hang.
jest.setTimeout(20_000);

describe('background system compatibility orchestration', () => {
  let store: Record<string, unknown>;
  let sessionStore: Record<string, unknown>;
  let installedListener: (() => Promise<void>) | undefined;
  let messageListener:
    | ((message: unknown, sender: unknown, sendResponse: (response: unknown) => void) => boolean)
    | undefined;
  let sendMessage: jest.Mock;
  let createDocument: jest.Mock;
  let closeDocument: jest.Mock;
  let hasDocument: jest.Mock;
  let activatedListener: ((info: { tabId: number; windowId: number }) => void) | undefined;
  let updatedListener:
    ((tabId: number, changeInfo: { status?: string }, tab: chrome.tabs.Tab) => void) | undefined;
  let storageChangedListener:
    ((changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void) | undefined;
  let supportedPage: typeof import('../../src/background/supported-page-activity');
  let applySettingsChange:
    (typeof import('../../src/background/settings-transitions'))['applySettingsChange'] | undefined;

  async function importWorker(): Promise<void> {
    jest.resetModules();
    store = {};
    sessionStore = {};
    installedListener = undefined;
    activatedListener = undefined;
    updatedListener = undefined;
    storageChangedListener = undefined;
    sendMessage = jest.fn().mockImplementation(async (message) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'COLLECT_SYSTEM_SIGNALS') {
        return { type: 'SYSTEM_SIGNALS', payload: { browserMemoryGb: 2, webGpu: 'available' } };
      }
      return {};
    });
    createDocument = jest.fn().mockResolvedValue(undefined);
    closeDocument = jest.fn().mockResolvedValue(undefined);
    hasDocument = jest.fn().mockResolvedValue(false);

    (globalThis as any).chrome = {
      storage: {
        local: {
          get: jest.fn(async (key: string) => ({ [key]: store[key] })),
          set: jest.fn(async (value: Record<string, unknown>) => {
            store = { ...store, ...value };
          }),
          remove: jest.fn(async (key: string) => {
            delete store[key];
          }),
        },
        onChanged: {
          addListener: jest.fn((listener) => {
            storageChangedListener = listener;
          }),
        },
        session: {
          get: jest.fn(async (key: string) => ({ [key]: sessionStore[key] })),
          set: jest.fn(async (value: Record<string, unknown>) => {
            sessionStore = { ...sessionStore, ...value };
          }),
          remove: jest.fn(async (key: string) => {
            delete sessionStore[key];
          }),
        },
      },
      runtime: {
        id: EXTENSION_ID,
        sendMessage,
        onMessage: {
          addListener: jest.fn((listener) => {
            messageListener = listener;
          }),
        },
        onInstalled: {
          addListener: jest.fn((listener) => {
            installedListener = listener;
          }),
        },
        onStartup: { addListener: jest.fn() },
        getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
      },
      offscreen: {
        hasDocument,
        createDocument,
        closeDocument,
      },
      tabs: {
        query: jest.fn().mockResolvedValue([]),
        get: jest.fn(),
        create: jest.fn(),
        onActivated: {
          addListener: jest.fn((listener) => {
            activatedListener = listener;
          }),
        },
        onUpdated: {
          addListener: jest.fn((listener) => {
            updatedListener = listener;
          }),
        },
      },
      action: {
        setIcon: jest.fn(),
        setBadgeText: jest.fn(),
      },
      alarms: {
        create: jest.fn(),
        clear: jest.fn().mockResolvedValue(undefined),
        onAlarm: {
          addListener: jest.fn(),
        },
      },
    };

    await import('../../src/background/service-worker');
    applySettingsChange = (await import('../../src/background/settings-transitions'))
      .applySettingsChange;
    supportedPage = await import('../../src/background/supported-page-activity');
  }

  /**
   * Resolve once the worker paints an icon for `tabId`. The tab listeners are
   * fire-and-forget, so the paint — the handler's last step — is the signal
   * that the handler finished, independent of its await depth.
   */
  function waitForIconPaint(tabId: number): Promise<void> {
    const setIcon = chrome.action.setIcon as unknown as jest.Mock;
    const paint = setIcon.getMockImplementation();
    return new Promise((resolve) => {
      setIcon.mockImplementation(async (details: { tabId?: number }) => {
        await paint?.(details);
        if (details.tabId === tabId) resolve();
      });
    });
  }

  /** Resolve once the worker persists the matching storage record. */
  function waitForStorageWrite(
    predicate: (value: Record<string, unknown>) => boolean,
  ): Promise<void> {
    const area = chrome.storage.local as unknown as { set: jest.Mock };
    return new Promise((resolve) => {
      const write = area.set.getMockImplementation()!;
      area.set.mockImplementation(async (value: Record<string, unknown>) => {
        await write(value);
        if (predicate(value)) resolve();
      });
    });
  }

  test('auto-disables transformer Local AI once on a first critical compatibility result', async () => {
    await importWorker();

    await installedListener?.();

    expect(store[SETTINGS_KEY]).toEqual(
      expect.objectContaining({
        nerProvider: 'off',
        nerModel: DEFAULT_SETTINGS.nerModel,
      }),
    );
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({
        tier: 'critical',
        recommendation: 'auto-disable-local-ai',
        localAiState: 'off-low-memory-auto',
        criticalModal: 'pending',
      }),
    );
    expect(createDocument).toHaveBeenCalledTimes(1);
  });

  test('does not disable Local AI on warning memory', async () => {
    await importWorker();
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'COLLECT_SYSTEM_SIGNALS') {
        return { type: 'SYSTEM_SIGNALS', payload: { browserMemoryGb: 4, webGpu: 'available' } };
      }
      return {};
    });

    await installedListener?.();

    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({
        tier: 'warning',
        localAiState: 'enabled',
      }),
    );
  });

  test('existing low-memory override prevents repeated automatic disabling', async () => {
    await importWorker();
    store[SYSTEM_CHECK_STORAGE_KEY] = {
      ...buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, undefined, 100),
      localAiState: 'enabled-low-memory-override',
      lowMemoryOverride: true,
    };
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };

    await installedListener?.();

    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(createDocument).not.toHaveBeenCalled();
  });

  test('re-enables Local AI when an old auto-disable record is no longer critical', async () => {
    await importWorker();
    store[SYSTEM_CHECK_STORAGE_KEY] = {
      ...buildSystemCheckResult({ browserMemoryGb: 8, webGpu: 'available' }, undefined, 100),
      policyVersion: 1,
      tier: 'critical',
      recommendation: 'auto-disable-local-ai',
      localAiState: 'off-low-memory-auto',
      criticalModal: 'dismissed',
    };
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'off' };

    await installedListener?.();

    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({
        policyVersion: 2,
        tier: 'ok',
        recommendation: 'none',
        localAiState: 'enabled',
        criticalModal: 'none',
      }),
    );
    expect(createDocument).not.toHaveBeenCalled();
  });

  test('dismiss critical modal message persists dismissal', async () => {
    await importWorker();
    store[SYSTEM_CHECK_STORAGE_KEY] = {
      ...buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, undefined, 100),
      localAiState: 'off-low-memory-auto',
      criticalModal: 'pending',
    };

    const response = await new Promise((resolve) => {
      messageListener?.({ type: 'DISMISS_CRITICAL_LOCAL_AI_MODAL' }, CONTENT_SENDER, resolve);
    });

    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({ criticalModal: 'dismissed' }),
    );
    expect(response).toEqual({
      ok: true,
      payload: expect.objectContaining({ criticalModal: 'dismissed' }),
    });
  });

  test('explicit Local AI enable on critical systems records low-memory override', async () => {
    await importWorker();
    store[SYSTEM_CHECK_STORAGE_KEY] = buildSystemCheckResult(
      { browserMemoryGb: 2, webGpu: 'available' },
      undefined,
      100,
    );
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'off' };

    const response = await new Promise((resolve) => {
      messageListener?.(
        { type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: true } },
        EXTENSION_SENDER,
        resolve,
      );
    });

    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({
        localAiState: 'enabled-low-memory-override',
        lowMemoryOverride: true,
      }),
    );
    expect(response).toEqual({
      type: 'SYSTEM_COMPATIBILITY_STATUS',
      payload: expect.objectContaining({ localAiState: 'enabled-low-memory-override' }),
    });
  });

  test('explicit Local AI off records user choice', async () => {
    await importWorker();
    store[SYSTEM_CHECK_STORAGE_KEY] = buildSystemCheckResult(
      { browserMemoryGb: 16, webGpu: 'available' },
      undefined,
      100,
    );
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    hasDocument.mockResolvedValue(true);

    await new Promise((resolve) => {
      messageListener?.(
        { type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: false } },
        EXTENSION_SENDER,
        resolve,
      );
    });

    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'off' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({ localAiState: 'off-user-choice' }),
    );
    expect(closeDocument).toHaveBeenCalledTimes(1);
  });

  test('warmup message creates the NER offscreen document and returns model status', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'DETECT_PII')
        return {
          type: 'PII_RESULT',
          payload: {
            requestId: message.payload.requestId,
            spans: [],
            nerStatus: { mode: 'transformers', state: 'ready', model: 'bardsai' },
          },
        };
      return {};
    });

    const response = await new Promise((resolve) => {
      messageListener?.(
        { type: 'WARM_UP_LOCAL_AI', payload: { config: { ner_provider: 'transformers' } } },
        EXTENSION_SENDER,
        resolve,
      );
    });

    expect(createDocument).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'DETECT_PII' }));
    // The reply carried the status, so there is nothing left to ask.
    expect(sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'GET_NER_STATUS' }),
    );
    expect(response).toEqual({
      type: 'NER_STATUS',
      payload: expect.objectContaining({ state: 'ready' }),
    });
  });

  test('warmup with Local AI turned off answers without starting the offscreen document', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'off' };

    const response = await new Promise((resolve) => {
      messageListener?.(
        { type: 'WARM_UP_LOCAL_AI', payload: { config: { ner_provider: 'off' } } },
        EXTENSION_SENDER,
        resolve,
      );
    });

    expect(createDocument).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'DETECT_PII' }));
    expect(response).toEqual({
      type: 'NER_STATUS',
      payload: expect.objectContaining({ mode: 'off', state: 'unavailable' }),
    });
  });

  test('failed warmup flips Local AI to off and records a load failure reason', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    store[SYSTEM_CHECK_STORAGE_KEY] = buildSystemCheckResult(
      { browserMemoryGb: 16, webGpu: 'available' },
      undefined,
      100,
    );
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'DETECT_PII') return { ok: false, error: 'WASM init failed' };
      return {};
    });

    const response = await new Promise((resolve) => {
      messageListener?.(
        { type: 'WARM_UP_LOCAL_AI', payload: { config: { ner_provider: 'transformers' } } },
        EXTENSION_SENDER,
        resolve,
      );
    });

    expect(response).toEqual({
      type: 'NER_STATUS',
      payload: expect.objectContaining({ state: 'failed' }),
    });
    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'off' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({
        localAiState: 'off-load-failure',
        runtimeState: 'failed',
        loadFailure: expect.objectContaining({ message: 'WASM init failed' }),
      }),
    );
  });

  test('a transient warm-up failure does not disable Local AI or record a load failure', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    store[SYSTEM_CHECK_STORAGE_KEY] = buildSystemCheckResult(
      { browserMemoryGb: 16, webGpu: 'available' },
      undefined,
      100,
    );
    const storedCheck = store[SYSTEM_CHECK_STORAGE_KEY];
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'DETECT_PII') throw new Error('Receiving end does not exist.');
      return {};
    });

    const response = await new Promise((resolve) => {
      messageListener?.(
        { type: 'WARM_UP_LOCAL_AI', payload: { config: { ner_provider: 'transformers' } } },
        EXTENSION_SENDER,
        resolve,
      );
    });

    expect(response).toEqual({
      type: 'NER_STATUS',
      payload: expect.objectContaining({
        state: 'idle',
        message: 'Receiving end does not exist.',
      }),
    });
    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(storedCheck);
  });

  test('successful warmup persists runtimeState=ready in system-check storage', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    store[SYSTEM_CHECK_STORAGE_KEY] = buildSystemCheckResult(
      { browserMemoryGb: 32, webGpu: 'available' },
      undefined,
      100,
    );
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'DETECT_PII')
        return {
          type: 'PII_RESULT',
          payload: {
            requestId: message.payload.requestId,
            spans: [],
            nerStatus: { mode: 'transformers', state: 'ready', model: 'bardsai', device: 'webgpu' },
          },
        };
      return {};
    });

    await new Promise((resolve) => {
      messageListener?.(
        { type: 'WARM_UP_LOCAL_AI', payload: { config: { ner_provider: 'transformers' } } },
        EXTENSION_SENDER,
        resolve,
      );
    });

    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({ runtimeState: 'ready' }),
    );
  });

  test('retry after failure (re-enable then warmup ready) clears the load-failure marker', async () => {
    await importWorker();
    const failed = {
      ...buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, undefined, 100),
      localAiState: 'off-load-failure' as const,
      runtimeState: 'failed' as const,
      loadFailure: { message: 'old failure', at: 50 },
    };
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'off' };
    store[SYSTEM_CHECK_STORAGE_KEY] = failed;

    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'DETECT_PII')
        return {
          type: 'PII_RESULT',
          payload: {
            requestId: message.payload.requestId,
            spans: [],
            nerStatus: { mode: 'transformers', state: 'ready', model: 'bardsai' },
          },
        };
      return {};
    });

    await new Promise((resolve) => {
      messageListener?.(
        { type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: true } },
        EXTENSION_SENDER,
        resolve,
      );
    });
    await new Promise((resolve) => {
      messageListener?.(
        { type: 'WARM_UP_LOCAL_AI', payload: { config: { ner_provider: 'transformers' } } },
        EXTENSION_SENDER,
        resolve,
      );
    });

    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({
        localAiState: 'enabled',
        runtimeState: 'ready',
        loadFailure: undefined,
      }),
    );
  });

  test('re-run system check updates stored compatibility without disabling Local AI on warning memory', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    store[SYSTEM_CHECK_STORAGE_KEY] = buildSystemCheckResult(
      { browserMemoryGb: 32, webGpu: 'available' },
      undefined,
      100,
    );
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'COLLECT_SYSTEM_SIGNALS') {
        return { type: 'SYSTEM_SIGNALS', payload: { browserMemoryGb: 4, webGpu: 'available' } };
      }
      return {};
    });

    const response = await new Promise<any>((resolve) => {
      messageListener?.({ type: 'RE_RUN_SYSTEM_CHECK' }, EXTENSION_SENDER, resolve);
    });

    expect(response.type).toBe('SYSTEM_CHECK_RERUN_RESULT');
    expect(response.payload).toEqual(expect.objectContaining({ tier: 'warning' }));
    expect(response.pendingCriticalRecommendation).toBe(false);
    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(expect.objectContaining({ tier: 'warning' }));
  });

  test('re-run that becomes critical with Local AI on flags a pending recommendation but does not disable yet', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    store[SYSTEM_CHECK_STORAGE_KEY] = buildSystemCheckResult(
      { browserMemoryGb: 32, webGpu: 'available' },
      undefined,
      100,
    );
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'COLLECT_SYSTEM_SIGNALS') {
        return { type: 'SYSTEM_SIGNALS', payload: { browserMemoryGb: 2, webGpu: 'available' } };
      }
      return {};
    });

    const response = await new Promise<any>((resolve) => {
      messageListener?.({ type: 'RE_RUN_SYSTEM_CHECK' }, EXTENSION_SENDER, resolve);
    });

    expect(response.payload).toEqual(
      expect.objectContaining({
        tier: 'critical',
        recommendation: 'auto-disable-local-ai',
        localAiState: 'enabled',
        criticalModal: 'none',
      }),
    );
    expect(response.pendingCriticalRecommendation).toBe(true);
    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
  });

  test('re-run preserves explicit low-memory override and does not flag a pending recommendation', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    store[SYSTEM_CHECK_STORAGE_KEY] = {
      ...buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, undefined, 100),
      localAiState: 'enabled-low-memory-override',
      lowMemoryOverride: true,
    };
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'COLLECT_SYSTEM_SIGNALS') {
        return { type: 'SYSTEM_SIGNALS', payload: { browserMemoryGb: 2, webGpu: 'available' } };
      }
      return {};
    });

    const response = await new Promise<any>((resolve) => {
      messageListener?.({ type: 'RE_RUN_SYSTEM_CHECK' }, EXTENSION_SENDER, resolve);
    });

    expect(response.pendingCriticalRecommendation).toBe(false);
    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({
        lowMemoryOverride: true,
        localAiState: 'enabled-low-memory-override',
      }),
    );
  });

  test('re-run does not request a NER offscreen document or call GET_NER_STATUS', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    store[SYSTEM_CHECK_STORAGE_KEY] = buildSystemCheckResult(
      { browserMemoryGb: 32, webGpu: 'available' },
      undefined,
      100,
    );
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'COLLECT_SYSTEM_SIGNALS') {
        return { type: 'SYSTEM_SIGNALS', payload: { browserMemoryGb: 32, webGpu: 'available' } };
      }
      return {};
    });

    await new Promise<any>((resolve) => {
      messageListener?.({ type: 'RE_RUN_SYSTEM_CHECK' }, EXTENSION_SENDER, resolve);
    });

    expect(createDocument).toHaveBeenCalledTimes(1);
    expect(createDocument.mock.calls[0][0].url).toContain(
      'system-check/system-check-offscreen.html',
    );
    const nerLoadCalled = sendMessage.mock.calls.some(
      ([msg]) => msg?.type === 'GET_NER_STATUS' || msg?.type === 'DETECT_PII',
    );
    expect(nerLoadCalled).toBe(false);
  });

  test('accepting a critical recommendation disables Local AI and re-pends the modal', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    store[SYSTEM_CHECK_STORAGE_KEY] = {
      ...buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, undefined, 100),
      localAiState: 'enabled',
      criticalModal: 'dismissed',
    };
    hasDocument.mockResolvedValue(true);

    const response = await new Promise<any>((resolve) => {
      messageListener?.(
        { type: 'APPLY_CRITICAL_RECOMMENDATION', payload: { accepted: true } },
        EXTENSION_SENDER,
        resolve,
      );
    });

    expect(response.type).toBe('SYSTEM_COMPATIBILITY_STATUS');
    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'off' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({
        localAiState: 'off-low-memory-auto',
        criticalModal: 'pending',
      }),
    );
    expect(closeDocument).toHaveBeenCalledTimes(1);
  });

  test('declining a critical recommendation preserves Local AI and records the decline', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    store[SYSTEM_CHECK_STORAGE_KEY] = {
      ...buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, undefined, 100),
      localAiState: 'enabled',
    };

    const response = await new Promise<any>((resolve) => {
      messageListener?.(
        { type: 'APPLY_CRITICAL_RECOMMENDATION', payload: { accepted: false } },
        EXTENSION_SENDER,
        resolve,
      );
    });

    expect(response.type).toBe('SYSTEM_COMPATIBILITY_STATUS');
    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    const stored = store[SYSTEM_CHECK_STORAGE_KEY] as any;
    expect(stored.localAiState).toBe('enabled');
    expect(typeof stored.recommendationDeclinedAt).toBe('number');
    expect(stored.criticalModal).not.toBe('pending');
  });

  test('Local AI off status requests do not create the NER offscreen document', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'off' };

    const response = await new Promise((resolve) => {
      messageListener?.({ type: 'GET_NER_STATUS' }, EXTENSION_SENDER, resolve);
    });

    expect(response).toEqual({
      type: 'NER_STATUS',
      payload: providerOffNerStatus(DEFAULT_SETTINGS.nerModel),
    });
    expect(createDocument).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'GET_NER_STATUS' }),
    );
  });

  test('a transient NER status failure reports idle instead of a load failure', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'GET_NER_STATUS') {
        throw new Error('The message channel closed before a response was received.');
      }
      return {};
    });

    const response = await new Promise((resolve) => {
      messageListener?.({ type: 'GET_NER_STATUS' }, EXTENSION_SENDER, resolve);
    });

    expect(response).toEqual({
      type: 'NER_STATUS',
      payload: expect.objectContaining({ mode: 'transformers', state: 'idle' }),
    });
  });

  test('a WASM status request reports not loaded without creating the document', async () => {
    await importWorker();

    const response = await new Promise((resolve) => {
      messageListener?.({ type: 'GET_WASM_STATUS' }, EXTENSION_SENDER, resolve);
    });

    expect(response).toEqual({ type: 'WASM_STATUS', payload: { loaded: false } });
    expect(createDocument).not.toHaveBeenCalled();
  });

  test('turning the global toggle off closes the NER offscreen document', async () => {
    await importWorker();
    hasDocument.mockResolvedValue(true);

    await applySettingsChange!(
      { ...DEFAULT_SETTINGS, nerProvider: 'transformers', enabled: true },
      { ...DEFAULT_SETTINGS, nerProvider: 'transformers', enabled: false },
    );

    expect(closeDocument).toHaveBeenCalledTimes(1);
  });

  test('switching the NER provider to off closes the NER offscreen document', async () => {
    await importWorker();
    hasDocument.mockResolvedValue(true);

    await applySettingsChange!(
      { ...DEFAULT_SETTINGS, nerProvider: 'transformers' },
      { ...DEFAULT_SETTINGS, nerProvider: 'off' },
    );

    expect(closeDocument).toHaveBeenCalledTimes(1);
  });

  test('changing the WebGPU dtype closes the pipeline that pinned the old artifact', async () => {
    await importWorker();
    hasDocument.mockResolvedValue(true);

    await applySettingsChange!(
      { ...DEFAULT_SETTINGS, nerProvider: 'transformers' },
      {
        ...DEFAULT_SETTINGS,
        nerProvider: 'transformers',
        nerWebGpuDtype: 'fp16' as Settings['nerWebGpuDtype'],
      },
    );

    expect(closeDocument).toHaveBeenCalledTimes(1);
  });

  test('stamping the default dtype onto older settings does not tear the runtime down', async () => {
    await importWorker();
    hasDocument.mockResolvedValue(true);
    const migrated: Settings = { ...DEFAULT_SETTINGS, localAiUnloadTimeoutMs: null };
    store[SETTINGS_KEY] = migrated;
    const legacyRecord: Record<string, unknown> = { ...migrated };
    delete legacyRecord.nerWebGpuDtype;

    await applySettingsChange!(parseSettings(legacyRecord), parseSettings(migrated));

    expect(closeDocument).not.toHaveBeenCalled();
  });

  test('settings writes while already disabled do not tear down the offscreen document', async () => {
    await importWorker();
    hasDocument.mockResolvedValue(true);
    const disabled: Settings = {
      ...DEFAULT_SETTINGS,
      nerProvider: 'transformers',
      enabled: false,
      localAiUnloadTimeoutMs: null,
    };
    store[SETTINGS_KEY] = disabled;

    await applySettingsChange!(disabled, { ...disabled, globalSensitivityPosition: 0.7 });

    expect(closeDocument).not.toHaveBeenCalled();
  });

  test('a company-secrets policy change re-reads tenant rules and the sync interval', async () => {
    await importWorker();
    const next: Settings = {
      ...DEFAULT_SETTINGS,
      companySecrets: { ...DEFAULT_SETTINGS.companySecrets, syncIntervalMinutes: 15 },
    };
    store[SETTINGS_KEY] = next;

    await applySettingsChange!({ ...DEFAULT_SETTINGS }, next);

    expect(chrome.alarms.clear).not.toHaveBeenCalled();
    expect(chrome.alarms.create).toHaveBeenCalledWith('company-secrets-sync', {
      periodInMinutes: 15,
    });
  });

  test('disabling company secrets clears the sync alarm without rescheduling', async () => {
    await importWorker();
    const disabled: Settings = {
      ...DEFAULT_SETTINGS,
      companySecrets: { ...DEFAULT_SETTINGS.companySecrets, enabled: false },
    };
    store[SETTINGS_KEY] = disabled;

    await applySettingsChange!({ ...DEFAULT_SETTINGS }, disabled);

    expect(chrome.alarms.clear).toHaveBeenCalledWith('company-secrets-sync');
    expect(chrome.alarms.create).not.toHaveBeenCalled();
  });

  test('an unrelated settings write leaves tenant rules alone', async () => {
    await importWorker();
    const next: Settings = { ...DEFAULT_SETTINGS, globalSensitivityPosition: 0.7 };
    store[SETTINGS_KEY] = next;

    await applySettingsChange!({ ...DEFAULT_SETTINGS }, next);

    expect(chrome.alarms.clear).not.toHaveBeenCalled();
    expect(chrome.alarms.create).not.toHaveBeenCalled();
  });

  test('supported-page activity does not warm Local AI when active-page warmup is disabled', async () => {
    await importWorker();
    store[SETTINGS_KEY] = {
      ...DEFAULT_SETTINGS,
      autoWarmLocalAiOnActiveSupportedPage: false,
    };
    store[SYSTEM_CHECK_STORAGE_KEY] = buildSystemCheckResult(
      { browserMemoryGb: 32, webGpu: 'available' },
      undefined,
      100,
    );
    (chrome.tabs.query as jest.Mock).mockResolvedValue([{ id: 7, url: 'https://chatgpt.com/c/1' }]);

    const response = await new Promise((resolve) => {
      messageListener?.(
        { type: 'SUPPORTED_PAGE_ACTIVITY', payload: { visible: true } },
        CONTENT_SENDER,
        resolve,
      );
    });

    expect(response).toEqual({ ok: true });
    expect(createDocument).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'DETECT_PII' }));
  });

  test('supported-page activity can opt in to Local AI warmup on capable systems', async () => {
    await importWorker();
    store[SETTINGS_KEY] = {
      ...DEFAULT_SETTINGS,
      autoWarmLocalAiOnActiveSupportedPage: true,
    };
    store[SYSTEM_CHECK_STORAGE_KEY] = buildSystemCheckResult(
      { browserMemoryGb: 32, webGpu: 'available' },
      undefined,
      100,
    );
    (chrome.tabs.query as jest.Mock).mockResolvedValue([{ id: 7, url: 'https://chatgpt.com/c/1' }]);
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'DETECT_PII')
        return {
          type: 'PII_RESULT',
          payload: {
            requestId: message.payload.requestId,
            spans: [],
            nerStatus: { mode: 'transformers', state: 'ready', model: 'bardsai' },
          },
        };
      return {};
    });

    const warmupPersisted = waitForStorageWrite((value) => SYSTEM_CHECK_STORAGE_KEY in value);
    await new Promise((resolve) => {
      messageListener?.(
        { type: 'SUPPORTED_PAGE_ACTIVITY', payload: { visible: true } },
        CONTENT_SENDER,
        resolve,
      );
    });
    await warmupPersisted;

    expect(createDocument).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'DETECT_PII' }));
    expect(store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(
      expect.objectContaining({ runtimeState: 'ready' }),
    );
  });

  test('re-warms Local AI after a system check evicted the runtime while the user is active', async () => {
    // Regression: the system check tore the detection document down (it needs
    // the single offscreen slot) and never brought the loaded model back, so
    // the user's next paste paid a full model reload mid-session.
    await importWorker();
    store[SETTINGS_KEY] = {
      ...DEFAULT_SETTINGS,
      nerProvider: 'transformers',
      enabled: true,
      // Off so the activity ping itself does not warm up — the restore path
      // after the system check must be the only warm-up source here.
      autoWarmLocalAiOnActiveSupportedPage: false,
      curatedUrls: ['https://chatgpt.com/'],
    };
    (chrome.tabs.query as jest.Mock).mockResolvedValue([{ id: 7, url: 'https://chatgpt.com/c/1' }]);
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'COLLECT_SYSTEM_SIGNALS') {
        return { type: 'SYSTEM_SIGNALS', payload: { browserMemoryGb: 32, webGpu: 'available' } };
      }
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'DETECT_PII')
        return {
          type: 'PII_RESULT',
          payload: {
            requestId: message.payload.requestId,
            spans: [],
            nerStatus: { mode: 'transformers', state: 'ready', model: 'bardsai' },
          },
        };
      return {};
    });

    // Register recent supported-page activity so the worker treats Local AI
    // as actively in use.
    await new Promise((resolve) => {
      messageListener?.(
        { type: 'SUPPORTED_PAGE_ACTIVITY', payload: { visible: true } },
        CONTENT_SENDER,
        resolve,
      );
    });
    const activityWarmups = sendMessage.mock.calls.filter(([m]) => m?.type === 'DETECT_PII');
    expect(activityWarmups.length).toBe(0);

    let resolveWarmupStarted!: () => void;
    const warmupStarted = new Promise<void>((resolve) => {
      resolveWarmupStarted = resolve;
    });
    const respond = sendMessage.getMockImplementation()!;
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'DETECT_PII') resolveWarmupStarted();
      return respond(message);
    });

    await new Promise((resolve) => {
      messageListener?.({ type: 'RE_RUN_SYSTEM_CHECK' }, EXTENSION_SENDER, resolve);
    });
    await warmupStarted;

    const calls = sendMessage.mock.calls;
    const collectIndex = calls.findIndex(([m]) => m?.type === 'COLLECT_SYSTEM_SIGNALS');
    expect(collectIndex).toBeGreaterThanOrEqual(0);
    const warmupsAfterCheck = calls.slice(collectIndex).filter(([m]) => m?.type === 'DETECT_PII');
    expect(warmupsAfterCheck.length).toBeGreaterThanOrEqual(1);
  });

  test('system check waits for an in-flight detection instead of evicting it', async () => {
    // Regression: the check closed the offscreen document even while a
    // detection was running, aborting the user's paste pipeline mid-run.
    await importWorker();
    store[SETTINGS_KEY] = {
      ...DEFAULT_SETTINGS,
      nerProvider: 'transformers',
      enabled: true,
      autoWarmLocalAiOnActiveSupportedPage: false,
      curatedUrls: ['https://chatgpt.com/'],
    };
    sendMessage.mockImplementation(async (message) => {
      if (message?.type === 'COLLECT_SYSTEM_SIGNALS') {
        return { type: 'SYSTEM_SIGNALS', payload: { browserMemoryGb: 32, webGpu: 'available' } };
      }
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'DETECT_PII')
        return {
          type: 'PII_RESULT',
          payload: {
            requestId: message.payload.requestId,
            spans: [],
            nerStatus: { mode: 'transformers', state: 'ready', model: 'bardsai' },
          },
        };
      return {};
    });
    (chrome.tabs.query as jest.Mock).mockResolvedValue([{ id: 7, url: 'https://chatgpt.com/c/1' }]);

    // Put the worker into the active state so DETECT_PII takes the normal
    // offscreen path.
    await new Promise((resolve) => {
      messageListener?.(
        { type: 'SUPPORTED_PAGE_ACTIVITY', payload: { visible: true } },
        CONTENT_SENDER,
        resolve,
      );
    });

    // A detection whose offscreen answer we hold back (in flight).
    let resolveDetection: (value: unknown) => void = () => undefined;
    let resolveDetectSent!: () => void;
    const detectSent = new Promise<void>((resolve) => {
      resolveDetectSent = resolve;
    });
    sendMessage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDetection = resolve;
          resolveDetectSent();
        }),
    );
    const detectionDone = new Promise<void>((resolve) => {
      void messageListener?.(
        { type: 'DETECT_PII', payload: { text: 'hello', requestId: 'r1' } },
        CONTENT_SENDER,
        () => resolve(),
      );
    });
    await detectSent;

    // Fire the system check while the detection is still in flight.
    const checkDone = new Promise<void>((resolve) => {
      void messageListener?.({ type: 'RE_RUN_SYSTEM_CHECK' }, EXTENSION_SENDER, () => resolve());
    });
    // The message handler queues the exclusive transition synchronously; one
    // microtask lets it run up to waitForOffscreenIdle.
    await Promise.resolve();

    // While the detection is in flight the check must not have torn the
    // document down or started its own offscreen document.
    expect(closeDocument).not.toHaveBeenCalled();
    expect(createDocument).toHaveBeenCalledTimes(1); // only the detection doc

    resolveDetection({ type: 'PII_RESULT', payload: { requestId: 'r1', spans: [] } });
    await detectionDone;
    await checkDone;

    // The check eventually ran (after the detection settled).
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'COLLECT_SYSTEM_SIGNALS' }),
    );
  });

  test('rejects a content-script Local AI toggle without touching settings or the offscreen doc', async () => {
    await importWorker();
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    hasDocument.mockResolvedValue(true);

    const response = await new Promise((resolve) => {
      messageListener?.(
        { type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: false } },
        CONTENT_SENDER,
        resolve,
      );
    });

    expect(response).toEqual({ ok: false, error: 'Unauthorized sender' });
    expect(store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(closeDocument).not.toHaveBeenCalled();
  });

  test('rejects a content-script system check and never starts passive collection', async () => {
    await importWorker();

    const response = await new Promise((resolve) => {
      messageListener?.({ type: 'RE_RUN_SYSTEM_CHECK' }, CONTENT_SENDER, resolve);
    });

    expect(response).toEqual({ ok: false, error: 'Unauthorized sender' });
    expect(createDocument).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'COLLECT_SYSTEM_SIGNALS' }),
    );
  });

  test('rejects requests whose sender id is not this extension', async () => {
    await importWorker();

    const response = await new Promise((resolve) => {
      messageListener?.(
        { type: 'WARM_UP_LOCAL_AI', payload: { config: { ner_provider: 'transformers' } } },
        { id: 'other-extension' },
        resolve,
      );
    });

    expect(response).toEqual({ ok: false, error: 'Unauthorized sender' });
    expect(createDocument).not.toHaveBeenCalled();
  });

  test('logs an onInstalled failure instead of rejecting the listener promise', async () => {
    await importWorker();
    const failure = new Error('storage unavailable');
    (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(failure);
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      await expect(installedListener?.()).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith('[PG:background] onInstalled failed:', failure);
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('tab event listeners', () => {
    const ACTIVE_ICON = expect.objectContaining({ 16: '/assets/icons/active-16.png' });
    const INACTIVE_ICON = expect.objectContaining({ 16: '/assets/icons/inactive-16.png' });

    function tabSettings(): Settings {
      return {
        ...DEFAULT_SETTINGS,
        autoWarmLocalAiOnActiveSupportedPage: false,
        localAiUnloadTimeoutMs: null,
      };
    }

    /** Register tab 7 as the actively-worked supported page. */
    async function trackTabSeven(): Promise<void> {
      (chrome.tabs.query as jest.Mock).mockResolvedValue([
        { id: 7, url: 'https://chatgpt.com/c/1' },
      ]);
      await new Promise((resolve) => {
        messageListener?.(
          { type: 'SUPPORTED_PAGE_ACTIVITY', payload: { visible: true } },
          CONTENT_SENDER,
          resolve,
        );
      });
      expect((await supportedPage.ensureSupportedPageVisibilityLoaded()).tabId).toBe(7);
    }

    test('activating an untracked tab clears activity and paints the inactive icon', async () => {
      await importWorker();
      store[SETTINGS_KEY] = tabSettings();
      await trackTabSeven();
      (chrome.tabs.get as jest.Mock).mockResolvedValue({ id: 8, url: 'https://example.com/' });

      const painted = waitForIconPaint(8);
      activatedListener?.({ tabId: 8, windowId: 1 });
      await painted;

      expect((await supportedPage.ensureSupportedPageVisibilityLoaded()).tabId).toBeNull();
      expect(chrome.action.setIcon).toHaveBeenCalledWith({ path: INACTIVE_ICON, tabId: 8 });
    });

    test('activating the tracked supported tab keeps activity and paints the active icon', async () => {
      await importWorker();
      store[SETTINGS_KEY] = tabSettings();
      await trackTabSeven();
      (chrome.tabs.get as jest.Mock).mockResolvedValue({
        id: 7,
        url: 'https://chatgpt.com/c/1',
      });

      const painted = waitForIconPaint(7);
      activatedListener?.({ tabId: 7, windowId: 1 });
      await painted;

      expect((await supportedPage.ensureSupportedPageVisibilityLoaded()).tabId).toBe(7);
      expect(chrome.action.setIcon).toHaveBeenCalledWith({ path: ACTIVE_ICON, tabId: 7 });
    });

    test('a tracked tab navigating off the supported origin clears activity', async () => {
      await importWorker();
      store[SETTINGS_KEY] = tabSettings();
      await trackTabSeven();

      const painted = waitForIconPaint(7);
      updatedListener?.(7, { status: 'complete' }, {
        id: 7,
        url: 'https://example.com/',
      } as chrome.tabs.Tab);
      await painted;

      expect((await supportedPage.ensureSupportedPageVisibilityLoaded()).tabId).toBeNull();
      expect(chrome.action.setIcon).toHaveBeenCalledWith({ path: INACTIVE_ICON, tabId: 7 });
    });

    test('an untracked tab updating on a supported page keeps the tracked tab', async () => {
      await importWorker();
      store[SETTINGS_KEY] = tabSettings();
      await trackTabSeven();

      const painted = waitForIconPaint(9);
      updatedListener?.(9, { status: 'complete' }, {
        id: 9,
        url: 'https://chatgpt.com/c/9',
      } as chrome.tabs.Tab);
      await painted;

      expect((await supportedPage.ensureSupportedPageVisibilityLoaded()).tabId).toBe(7);
      expect(chrome.action.setIcon).toHaveBeenCalledWith({ path: ACTIVE_ICON, tabId: 9 });
    });

    test('a tab that closed before the icon refresh is skipped without an error', async () => {
      await importWorker();
      store[SETTINGS_KEY] = tabSettings();
      (chrome.tabs.get as jest.Mock).mockRejectedValue(new Error('No tab with id: 8.'));
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      try {
        const run = activatedListener as unknown as (info: {
          tabId: number;
          windowId: number;
        }) => Promise<void>;
        await run({ tabId: 8, windowId: 1 });

        expect(chrome.action.setIcon).not.toHaveBeenCalled();
        expect(errorSpy).not.toHaveBeenCalled();
      } finally {
        errorSpy.mockRestore();
      }
    });

    test('a failed icon paint is logged instead of read as a missing tab', async () => {
      await importWorker();
      store[SETTINGS_KEY] = tabSettings();
      (chrome.tabs.get as jest.Mock).mockResolvedValue({ id: 8, url: 'https://example.com/' });
      const failure = new Error('setIcon failed');
      (chrome.action.setIcon as jest.Mock).mockRejectedValue(failure);
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      try {
        const run = activatedListener as unknown as (info: {
          tabId: number;
          windowId: number;
        }) => Promise<void>;
        await run({ tabId: 8, windowId: 1 });

        expect(errorSpy).toHaveBeenCalledWith('[PG:background] tabs.onActivated failed:', failure);
      } finally {
        errorSpy.mockRestore();
      }
    });
  });

  describe('NER status broadcast gate', () => {
    const broadcast = {
      type: 'NER_STATUS_CHANGED',
      payload: { mode: 'transformers', state: 'ready' },
    };
    const offscreenSender = {
      id: EXTENSION_ID,
      url: 'chrome-extension://test/offscreen/offscreen.html',
    } as chrome.runtime.MessageSender;

    /** Let the fire-and-forget record settle. */
    async function settleRecord(): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    test('records a status the detection document reports', async () => {
      await importWorker();

      messageListener?.(broadcast, offscreenSender, jest.fn());
      await settleRecord();

      expect(sessionStore.pg_ner_status).toEqual(broadcast.payload);
    });

    test('rejects a status broadcast from a content script', async () => {
      await importWorker();
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

      try {
        const handled = messageListener?.(broadcast, CONTENT_SENDER, jest.fn());
        await settleRecord();

        expect(handled).toBe(false);
        expect(sessionStore.pg_ner_status).toBeUndefined();
        expect(warn).toHaveBeenCalledWith(
          '[PG:background] Rejected NER status broadcast from untrusted sender',
          { type: 'NER_STATUS_CHANGED', senderId: EXTENSION_ID, tabId: 7 },
        );
      } finally {
        warn.mockRestore();
      }
    });

    test('rejects a status broadcast from an extension page', async () => {
      await importWorker();
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

      try {
        messageListener?.(broadcast, EXTENSION_SENDER, jest.fn());
        await settleRecord();

        expect(sessionStore.pg_ner_status).toBeUndefined();
        expect(warn).toHaveBeenCalled();
      } finally {
        warn.mockRestore();
      }
    });
  });

  describe('settings change listener', () => {
    /** Let the fire-and-forget transition settle. */
    async function settleTransition(): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    test('normalizes a raw legacy record before applying the transition', async () => {
      await importWorker();
      hasDocument.mockResolvedValue(true);

      storageChangedListener?.(
        {
          [SETTINGS_KEY]: {
            // A record an older version wrote: only the two fields that decide
            // the transition, no dtype and no company-secrets block.
            oldValue: { nerProvider: 'transformers', enabled: true },
            newValue: { ...DEFAULT_SETTINGS, nerProvider: 'off' },
          },
        },
        'local',
      );
      await settleTransition();

      expect(closeDocument).toHaveBeenCalledTimes(1);
    });

    test('ignores a settings write that lands in another storage area', async () => {
      await importWorker();
      hasDocument.mockResolvedValue(true);

      storageChangedListener?.(
        {
          [SETTINGS_KEY]: {
            oldValue: { ...DEFAULT_SETTINGS },
            newValue: { ...DEFAULT_SETTINGS, nerProvider: 'off' },
          },
        },
        'session',
      );
      await settleTransition();

      expect(closeDocument).not.toHaveBeenCalled();
    });
  });

  test('a route that rejects still replies with its error and keeps the channel open', async () => {
    await importWorker();
    (chrome.tabs.create as jest.Mock).mockRejectedValue(new Error('tab create blocked'));
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      const response = await new Promise((resolve) => {
        const keepChannelOpen = messageListener?.(
          {
            type: 'OPEN_OPTIONS_PAGE',
            payload: { url: 'chrome-extension://test/options/options.html' },
          },
          CONTENT_SENDER,
          resolve,
        );

        // The reply arrives later, so the listener must have claimed the
        // channel instead of letting it close on return.
        expect(keepChannelOpen).toBe(true);
      });

      expect(response).toEqual({ ok: false, error: 'tab create blocked' });
    } finally {
      errorSpy.mockRestore();
    }
  });
});
