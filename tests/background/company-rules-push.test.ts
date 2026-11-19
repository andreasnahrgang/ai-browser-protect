/**
 * Regression: the background pushes the company-rule set to the offscreen
 * pipeline on every sync. An emptied set must be pushed too — the Rust
 * pipeline treats `rules: []` as "clear everything", and skipping that push
 * left previously synced tenant rules active in a still-running offscreen
 * document after the tenant disabled or deleted them.
 */

import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';

const SETTINGS_KEY = 'pg_settings';
const EXTENSION_ID = 'test-extension-id';

type FakeSync = {
  initialize: jest.Mock;
  sync: jest.Mock;
  getActiveRuleBatch: jest.Mock;
  applyRuntimeReport: jest.Mock;
};

let mockSync: FakeSync;

jest.mock('../../src/background/company-secrets/company-secrets-sync', () => {
  const actual = jest.requireActual('../../src/background/company-secrets/company-secrets-sync');
  return {
    ...actual,
    CompanySecretsSync: jest.fn().mockImplementation(() => mockSync),
  };
});

let store: Record<string, unknown>;
let sendMessage: jest.Mock;
let alarmListener: ((alarm: { name: string }) => void) | undefined;
let startupListener: (() => Promise<void>) | undefined;
let messageListener:
  | ((
      message: unknown,
      sender: chrome.runtime.MessageSender,
      sendResponse: (response: unknown) => void,
    ) => unknown)
  | undefined;

async function importWorker(): Promise<void> {
  jest.resetModules();
  mockSync = {
    initialize: jest.fn().mockResolvedValue(undefined),
    sync: jest.fn().mockResolvedValue(undefined),
    getActiveRuleBatch: jest.fn().mockReturnValue({ token: 1, rules: [] }),
    applyRuntimeReport: jest.fn().mockResolvedValue(undefined),
  };
  store = {
    [SETTINGS_KEY]: {
      ...DEFAULT_SETTINGS,
      companySecrets: { ...DEFAULT_SETTINGS.companySecrets, enabled: true },
    },
  };
  alarmListener = undefined;
  startupListener = undefined;
  messageListener = undefined;

  sendMessage = jest.fn(
    async (message: { type?: string; payload?: { rules?: unknown[]; requestId?: string } }) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'UPDATE_COMPANY_RULES') {
        return {
          type: 'UPDATE_COMPANY_RULES_RESULT',
          payload: { accepted: message.payload?.rules?.length ?? 0, rejected: [] },
        };
      }
      if (message?.type === 'DETECT_PII') {
        return {
          type: 'PII_RESULT',
          payload: { requestId: message.payload?.requestId, spans: [], timings: { totalMs: 0 } },
        };
      }
      return {};
    },
  );

  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
        set: jest.fn(async (value: Record<string, unknown>) => {
          Object.assign(store, value);
        }),
        remove: jest.fn(async (key: string) => {
          delete store[key];
        }),
      },
      session: {
        setAccessLevel: jest.fn().mockResolvedValue(undefined),
      },
      onChanged: { addListener: jest.fn() },
    },
    runtime: {
      id: EXTENSION_ID,
      sendMessage,
      onMessage: {
        addListener: jest.fn((listener) => {
          messageListener = listener;
        }),
      },
      onInstalled: { addListener: jest.fn() },
      onStartup: {
        addListener: jest.fn((listener) => {
          startupListener = listener;
        }),
      },
      getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
      sendNativeMessage: jest
        .fn()
        .mockRejectedValue(new Error('Native messaging host not available')),
    },
    offscreen: {
      hasDocument: jest.fn().mockResolvedValue(true),
      createDocument: jest.fn().mockResolvedValue(undefined),
      closeDocument: jest.fn().mockResolvedValue(undefined),
    },
    tabs: {
      query: jest.fn().mockResolvedValue([]),
      get: jest.fn(),
      create: jest.fn(),
      onActivated: { addListener: jest.fn() },
      onUpdated: { addListener: jest.fn() },
    },
    action: { setIcon: jest.fn(), setBadgeText: jest.fn() },
    alarms: {
      create: jest.fn(),
      clear: jest.fn().mockResolvedValue(undefined),
      onAlarm: {
        addListener: jest.fn((listener) => {
          alarmListener = listener;
        }),
      },
    },
  };

  await import('../../src/background/service-worker');
}

async function flushAsyncWork(rounds = 20): Promise<void> {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
}

function ruleUpdates(): { rules: { pattern: string }[] }[] {
  return sendMessage.mock.calls
    .map(([message]) => message)
    .filter((message) => message?.type === 'UPDATE_COMPANY_RULES')
    .map((message) => message.payload);
}

describe('company rule push', () => {
  test('pushing an emptied rule set clears the previous rules', async () => {
    await importWorker();
    await startupListener?.();
    await flushAsyncWork();

    mockSync.getActiveRuleBatch.mockReturnValue({
      token: 1,
      rules: [{ pattern: 'ACME-\\d+', entity_type: 'PROJECT_CODE', replacement: '[PROJECT]' }],
    });
    alarmListener?.({ name: 'company-secrets-sync' });
    await flushAsyncWork();
    expect(ruleUpdates()).toEqual([
      {
        rules: [{ pattern: 'ACME-\\d+', entity_type: 'PROJECT_CODE', replacement: '[PROJECT]' }],
      },
    ]);

    // The tenant removed every rule; the next sync must reach the pipeline
    // with an empty batch instead of being treated as "nothing to do".
    mockSync.getActiveRuleBatch.mockReturnValue({ token: 2, rules: [] });
    alarmListener?.({ name: 'company-secrets-sync' });
    await flushAsyncWork();

    expect(ruleUpdates().at(-1)).toEqual({ rules: [] });
    expect(mockSync.applyRuntimeReport).toHaveBeenLastCalledWith(
      { token: 2, rules: [] },
      expect.anything(),
    );
  });

  test('cold-start DETECT_PII resolves tenant rules before forwarding', async () => {
    await importWorker();
    mockSync.getActiveRuleBatch.mockReturnValue({
      token: 1,
      rules: [{ pattern: 'ACME-\\d+', entity_type: 'PROJECT_CODE', replacement: '[PROJECT]' }],
    });

    // A message woke the worker: neither onStartup nor onInstalled ran, and
    // no offscreen document exists in this worker lifetime yet.
    (globalThis as any).chrome.offscreen.hasDocument.mockResolvedValue(false);
    const response = await new Promise<unknown>((resolve) => {
      void messageListener?.(
        { type: 'DETECT_PII', payload: { text: 'hello', requestId: 'r1' } },
        { id: EXTENSION_ID, url: 'chrome-extension://test/popup.html' },
        resolve,
      );
    });
    expect(response).toBeDefined();

    const messageTypes = sendMessage.mock.calls.map(([message]) => message?.type);
    const pushIndex = messageTypes.indexOf('UPDATE_COMPANY_RULES');
    const detectIndex = messageTypes.indexOf('DETECT_PII');
    expect(pushIndex).toBeGreaterThan(-1);
    expect(detectIndex).toBeGreaterThan(pushIndex);
    expect(ruleUpdates()).toEqual([
      {
        rules: [{ pattern: 'ACME-\\d+', entity_type: 'PROJECT_CODE', replacement: '[PROJECT]' }],
      },
    ]);
    expect(mockSync.initialize).toHaveBeenCalledTimes(1);
  });

  test('rules resolved after the document is already open are pushed before the next detection', async () => {
    await importWorker();
    mockSync.getActiveRuleBatch.mockReturnValue({
      token: 1,
      rules: [{ pattern: 'ACME-\\d+', entity_type: 'PROJECT_CODE', replacement: '[PROJECT]' }],
    });

    // The popup's warm-up opens the detection document before any DETECT_PII
    // has run, so tenant rules are still unresolved and nothing is pushed.
    (globalThis as any).chrome.offscreen.hasDocument.mockResolvedValue(false);
    await new Promise<unknown>((resolve) => {
      void messageListener?.(
        { type: 'GET_NER_STATUS', payload: {} },
        { id: EXTENSION_ID, url: 'chrome-extension://test/popup.html' },
        resolve,
      );
    });
    expect(ruleUpdates()).toEqual([]);

    // The first detection resolves the rules while that document stays open.
    // The cached handshake means no new document is created, so the push has
    // to come from the operation entry or the pipeline never learns the rules.
    await new Promise<unknown>((resolve) => {
      void messageListener?.(
        { type: 'DETECT_PII', payload: { text: 'hello', requestId: 'r-after-warmup' } },
        { id: EXTENSION_ID, url: 'chrome-extension://test/popup.html' },
        resolve,
      );
    });

    const messageTypes = sendMessage.mock.calls.map(([message]) => message?.type);
    const pushIndex = messageTypes.lastIndexOf('UPDATE_COMPANY_RULES');
    const detectIndex = messageTypes.lastIndexOf('DETECT_PII');
    expect(pushIndex).toBeGreaterThan(-1);
    expect(detectIndex).toBeGreaterThan(pushIndex);
    expect(ruleUpdates().at(-1)).toEqual({
      rules: [{ pattern: 'ACME-\\d+', entity_type: 'PROJECT_CODE', replacement: '[PROJECT]' }],
    });
  });

  test('a worker with no active sync still pushes the empty set from the alarm path', async () => {
    await importWorker();
    store[SETTINGS_KEY] = {
      ...DEFAULT_SETTINGS,
      companySecrets: { ...DEFAULT_SETTINGS.companySecrets, enabled: false },
    };

    // Company secrets are disabled, so no sync object exists. The alarm still
    // runs the push, and an empty rule set must reach the pipeline rather
    // than be skipped as "nothing to do".
    alarmListener?.({ name: 'company-secrets-sync' });
    await flushAsyncWork();

    expect(ruleUpdates()).toEqual([{ rules: [] }]);
  });
});
