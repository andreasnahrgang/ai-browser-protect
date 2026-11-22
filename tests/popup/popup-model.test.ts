import { get } from 'svelte/store';
import type { SystemCompatibilityStatus } from '../../src/shared/protocol/message-types';
import { Settings } from '../../src/shared/protocol/settings-types';

import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';

const SETTINGS_KEY = 'pg_settings';
const SYSTEM_CHECK_KEY = 'pg_system_check';

type SendMessageHandler = (message: any) => unknown;

interface Harness {
  sendMessage: jest.Mock;
  store: Record<string, unknown>;
  storageChangedListeners: Array<
    (changes: Record<string, { newValue?: unknown }>, area: string) => void
  >;
  messageListeners: Array<(message: unknown, sender?: chrome.runtime.MessageSender) => unknown>;
}

async function setupHarness(opts: {
  settings?: Partial<Settings>;
  systemStatus: SystemCompatibilityStatus | null;
  handle?: SendMessageHandler;
  /** What the active supported page answers about its message box, if any. */
  pageProtection?: { composerMatch: 'adapter' | 'generic' | 'none' | null } | 'no-page';
}): Promise<Harness> {
  jest.resetModules();
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...opts.settings },
  };
  if (opts.systemStatus) store[SYSTEM_CHECK_KEY] = opts.systemStatus;

  const storageChangedListeners: Harness['storageChangedListeners'] = [];
  const messageListeners: Harness['messageListeners'] = [];

  const sendMessage = jest.fn(async (message: any) => {
    if (opts.handle) {
      const result = opts.handle(message);
      if (result !== undefined) return result;
    }
    if (message?.type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
      return opts.systemStatus
        ? { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: opts.systemStatus }
        : {};
    }
    if (message?.type === 'GET_NER_STATUS' || message?.type === 'GET_CACHED_NER_STATUS') {
      return { type: 'NER_STATUS', payload: { mode: 'transformers', state: 'idle' } };
    }
    if (message?.type === 'GET_WASM_STATUS') {
      return { type: 'WASM_STATUS', payload: { loaded: true } };
    }
    if (message?.type === 'DETECT_PII') {
      return {
        type: 'PII_RESULT',
        payload: {
          requestId: message.payload.requestId,
          spans: [],
          nerStatus: { mode: 'transformers', state: 'idle' },
        },
      };
    }
    if (message?.type === 'WARM_UP_LOCAL_AI') {
      return { type: 'NER_STATUS', payload: { mode: 'transformers', state: 'idle' } };
    }
    return {};
  });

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
      onChanged: {
        addListener: jest.fn((listener) => {
          storageChangedListeners.push(listener);
        }),
      },
    },
    runtime: {
      id: 'test-extension-id',
      sendMessage,
      getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
      getManifest: jest.fn(() => ({ version: '0.0.0-test' })),
      openOptionsPage: jest.fn().mockResolvedValue(undefined),
      onMessage: {
        addListener: jest.fn((listener) => {
          messageListeners.push(listener);
        }),
      },
    },
    tabs: {
      query: jest.fn().mockResolvedValue(opts.pageProtection === undefined ? [] : [{ id: 7 }]),
      create: jest.fn().mockResolvedValue({}),
      sendMessage: jest.fn(async () => {
        if (opts.pageProtection === undefined || opts.pageProtection === 'no-page') {
          // A tab with no content script never answers.
          throw new Error('Receiving end does not exist.');
        }
        return { type: 'PAGE_PROTECTION_STATE', payload: opts.pageProtection };
      }),
    },
  };

  return { sendMessage, store, storageChangedListeners, messageListeners };
}

function warmUpCalls(sendMessage: jest.Mock): unknown[] {
  return sendMessage.mock.calls.map(([m]) => m).filter((m: any) => m?.type === 'WARM_UP_LOCAL_AI');
}

function okStatus(overrides: Partial<SystemCompatibilityStatus> = {}): SystemCompatibilityStatus {
  return {
    schemaVersion: 1,
    policyVersion: 2,
    checkedAt: 0,
    browserMemoryGb: 32,
    webGpu: 'available',
    tier: 'ok',
    recommendation: 'none',
    notes: [],
    localAiState: 'enabled',
    runtimeState: 'not-loaded',
    criticalModal: 'none',
    ...overrides,
    lowMemoryOverride: overrides.lowMemoryOverride ?? false,
  };
}

describe('createAppModels — page protection state', () => {
  test('reports that the page is being matched generically', async () => {
    // User story 12: the extension says when it is running on a generic match
    // of the page, so the user can tell that something about the site changed.
    await setupHarness({ systemStatus: okStatus(), pageProtection: { composerMatch: 'generic' } });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    expect(get(app.protection.composerMatch)).toBe('generic');
  });

  test('says nothing when the adapter is matching the page', async () => {
    await setupHarness({ systemStatus: okStatus(), pageProtection: { composerMatch: 'adapter' } });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    expect(get(app.protection.composerMatch)).toBe('adapter');
  });

  test('says nothing about a tab that cannot answer', async () => {
    await setupHarness({ systemStatus: okStatus(), pageProtection: 'no-page' });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    expect(get(app.protection.composerMatch)).toBeNull();
    // A tab without a content script simply does not answer; that is not a
    // status-read failure the popup should report.
    expect(get(app.protection.lastStatusError)).toBeNull();
  });

  test('records why a status read failed instead of showing it as missing', async () => {
    await setupHarness({
      systemStatus: okStatus(),
      pageProtection: 'no-page',
      handle: (message: any) =>
        message?.type === 'GET_SYSTEM_COMPATIBILITY_STATUS'
          ? { ok: false, error: 'background unreachable' }
          : undefined,
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    expect(get(app.protection.systemCompatibility)).toBeNull();
    expect(get(app.protection.lastStatusError)).toBe(
      'System compatibility could not be read: background unreachable',
    );
  });
});

describe('createAppModels — Company Secrets status', () => {
  const SECRETS_STATUS = {
    hostState: 'reachable',
    source: 'native',
    packId: 'tenant-pack',
    packVersion: '1.0.0',
    signatureState: 'verified',
    activeRuleCount: 3,
    rejectedRules: [],
    lastSyncAt: Date.now() - 60_000,
    lastError: null,
    lastErrorCode: null,
    cacheAgeHours: null,
  };

  test('reads the content-free status and renders its pill', async () => {
    await setupHarness({
      systemStatus: okStatus(),
      handle: (message: any) =>
        message?.type === 'GET_COMPANY_SECRETS_STATUS'
          ? {
              type: 'COMPANY_SECRETS_STATUS',
              payload: { status: SECRETS_STATUS, rules: [] },
            }
          : undefined,
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    expect(get(app.protection.companySecrets)).toEqual(
      expect.objectContaining({ label: expect.stringContaining('3 rules'), tone: 'ok' }),
    );
  });

  test('updates the pill when the background rewrites the stored status', async () => {
    const harness = await setupHarness({
      systemStatus: okStatus(),
      handle: (message: any) =>
        message?.type === 'GET_COMPANY_SECRETS_STATUS'
          ? {
              type: 'COMPANY_SECRETS_STATUS',
              payload: { status: SECRETS_STATUS, rules: [] },
            }
          : undefined,
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    const listener = harness.storageChangedListeners[0];
    listener(
      {
        companySecretsStatus: {
          newValue: {
            ...SECRETS_STATUS,
            source: 'cache',
            cacheAgeHours: 5,
            activeRuleCount: 0,
          },
        },
      },
      'local',
    );

    expect(get(app.protection.companySecrets)).toEqual(
      expect.objectContaining({ label: expect.stringContaining('cached'), tone: 'muted' }),
    );
  });

  test('leaves the pill hidden when the status read is unavailable', async () => {
    await setupHarness({ systemStatus: okStatus() });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    expect(get(app.protection.companySecrets)).toBeNull();
  });
});

describe('createAppModels — resource-safe popup', () => {
  test('opens public support and legal links in new tabs', async () => {
    await setupHarness({ systemStatus: okStatus() });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const { packagedTermsUrl, PUBLIC_PROJECT_LINKS } = jest.requireActual<
      typeof import('../../src/shared/project-links')
    >('../../src/shared/project-links');
    const app = createAppModels();

    app.settings.openIssueReport();
    app.settings.openSecurityReport();
    app.settings.openPrivacySupport();
    app.settings.openPrivacyPolicy();
    app.settings.openTermsOfUse();
    app.settings.openImpressum();

    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: PUBLIC_PROJECT_LINKS.newIssue });
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: PUBLIC_PROJECT_LINKS.security });
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: PUBLIC_PROJECT_LINKS.support });
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: PUBLIC_PROJECT_LINKS.privacy });
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: packagedTermsUrl() });
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: PUBLIC_PROJECT_LINKS.impressum });
  });

  test('OK tier with Local AI on auto-warms the model', async () => {
    const h = await setupHarness({ systemStatus: okStatus() });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    await createAppModels().ready;
    expect(warmUpCalls(h.sendMessage).length).toBeGreaterThan(0);
  });

  test('shows the warm-up reply without re-reading the recorded status', async () => {
    const h = await setupHarness({
      systemStatus: okStatus(),
      handle: (message) =>
        message?.type === 'WARM_UP_LOCAL_AI'
          ? {
              type: 'NER_STATUS',
              payload: { mode: 'transformers', state: 'ready', modelLabel: 'BardsAI' },
            }
          : undefined,
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    expect(get(app.protection.nerStatus).label).toBe('Ready: BardsAI');
    const cachedReads = h.sendMessage.mock.calls
      .map(([m]) => m)
      .filter((m: any) => m?.type === 'GET_CACHED_NER_STATUS');
    expect(cachedReads).toHaveLength(0);
  });

  test('falls back to the recorded status when the warm-up has no usable reply', async () => {
    const h = await setupHarness({
      systemStatus: okStatus(),
      handle: (message) => {
        if (message?.type === 'WARM_UP_LOCAL_AI') throw new Error('background gone');
        return undefined;
      },
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    const cachedReads = h.sendMessage.mock.calls
      .map(([m]) => m)
      .filter((m: any) => m?.type === 'GET_CACHED_NER_STATUS');
    expect(cachedReads).toHaveLength(1);
    expect(get(app.protection.nerStatus).label).toBe('Not loaded');
  });

  test('warning tier does not auto-warm', async () => {
    const h = await setupHarness({
      systemStatus: okStatus({ tier: 'warning', browserMemoryGb: 4 }),
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    await createAppModels().ready;
    expect(warmUpCalls(h.sendMessage)).toHaveLength(0);
  });

  test('critical override does not auto-warm', async () => {
    const h = await setupHarness({
      systemStatus: okStatus({
        tier: 'critical',
        browserMemoryGb: 2,
        localAiState: 'enabled-low-memory-override',
      }),
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    await createAppModels().ready;
    expect(warmUpCalls(h.sendMessage)).toHaveLength(0);
  });

  test('unknown memory does not auto-warm', async () => {
    const h = await setupHarness({
      systemStatus: okStatus({ tier: 'unknown', browserMemoryGb: undefined }),
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    await createAppModels().ready;
    expect(warmUpCalls(h.sendMessage)).toHaveLength(0);
  });

  test('CPU/WASM fallback signal does not auto-warm', async () => {
    const h = await setupHarness({
      systemStatus: okStatus({ webGpu: 'unavailable' }),
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    await createAppModels().ready;
    expect(warmUpCalls(h.sendMessage)).toHaveLength(0);
  });

  test('Local AI off in settings does not warm or fetch NER status', async () => {
    const h = await setupHarness({
      settings: { nerProvider: 'off' },
      systemStatus: okStatus({ localAiState: 'off-user-choice' }),
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    expect(warmUpCalls(h.sendMessage)).toHaveLength(0);
    const nerStatusCalls = h.sendMessage.mock.calls
      .map(([m]) => m)
      .filter((m: any) => m?.type === 'GET_NER_STATUS' || m?.type === 'GET_CACHED_NER_STATUS');
    expect(nerStatusCalls).toHaveLength(0);

    const pill = get(app.protection.nerStatus);
    expect(pill.label.toLowerCase()).toContain('off');
  });

  test('exposes a critical resource summary when Local AI auto-disabled', async () => {
    await setupHarness({
      settings: { nerProvider: 'off' },
      systemStatus: okStatus({
        tier: 'critical',
        browserMemoryGb: 2,
        localAiState: 'off-low-memory-auto',
      }),
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;
    const summary = get(app.protection.resourceSummary);
    expect(summary?.tone).toBe('critical');
    expect(summary?.title).toMatch(/low memory protection mode/i);
  });

  test('exposes a warning summary on warning tier with Local AI on', async () => {
    await setupHarness({
      systemStatus: okStatus({ tier: 'warning', browserMemoryGb: 4 }),
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;
    const summary = get(app.protection.resourceSummary);
    expect(summary?.tone).toBe('warning');
    expect(summary?.detail).toMatch(/4 GB/);
  });

  test('OK tier with Local AI on produces no resource summary copy', async () => {
    await setupHarness({ systemStatus: okStatus() });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;
    expect(get(app.protection.resourceSummary)).toBeNull();
  });
});

describe('createAppModels — user actions', () => {
  type HarnessOptions = Parameters<typeof setupHarness>[0];

  async function createModels(options: HarnessOptions) {
    await setupHarness(options);
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;
    return app;
  }

  function detectReply(handle: SendMessageHandler): SendMessageHandler {
    return (message) => (message?.type === 'DETECT_PII' ? handle(message) : undefined);
  }

  test('reports detections with span details and timing breakdown', async () => {
    const app = await createModels({
      systemStatus: okStatus(),
      handle: detectReply((message) => ({
        type: 'PII_RESULT',
        payload: {
          requestId: message.payload.requestId,
          spans: [
            {
              text: 'Ada Lovelace',
              entity_type: 'PERSON',
              score: 0.987,
              start: 0,
              end: 12,
              source: 'ner',
            },
          ],
          timings: { totalMs: 12, nerMs: 8 },
          nerStatus: { mode: 'transformers', state: 'idle' },
        },
      })),
    });

    app.selfTest.testSample.set('Ada Lovelace');
    await app.selfTest.runSelfTest();

    const output = get(app.selfTest.selfTestResult);
    expect(output).toContain('NER not loaded');
    expect(output).toContain('Found 1 PII span(s)');
    expect(output).toContain('in 12ms (NER 8ms)');
    expect(output).toContain('Type: PERSON');
    expect(output).toContain('Score: 98.7%');
    expect(output).toContain('Position: 0-12');
    expect(get(app.selfTest.isRunning)).toBe(false);
  });

  test('labels every NER state in the diagnostic line', async () => {
    const cases = [
      ['idle', 'NER not loaded'],
      ['loading', 'NER loading'],
      ['ready', 'NER ready'],
      ['failed', 'NER failed'],
      ['unavailable', 'NER unavailable'],
    ] as const;

    for (const [state, label] of cases) {
      const app = await createModels({
        systemStatus: okStatus(),
        handle: detectReply((message) => ({
          type: 'PII_RESULT',
          payload: {
            requestId: message.payload.requestId,
            spans: [],
            nerStatus: { mode: 'transformers', state },
          },
        })),
      });

      app.selfTest.testSample.set('nothing sensitive here');
      await app.selfTest.runSelfTest();

      expect(get(app.selfTest.selfTestResult).split('\n')[0]).toBe(label);
    }
  });

  test('reports a clean self-test run without timing data', async () => {
    const app = await createModels({
      systemStatus: okStatus(),
      handle: detectReply((message) => ({
        type: 'PII_RESULT',
        payload: { requestId: message.payload.requestId, spans: [] },
      })),
    });

    app.selfTest.testSample.set('nothing sensitive here');
    await app.selfTest.runSelfTest();

    expect(get(app.selfTest.selfTestResult)).toContain('No obvious PII detected.');
  });

  test('surfaces invalid background replies and thrown failures', async () => {
    const app = await createModels({
      systemStatus: okStatus(),
      handle: detectReply(() => ({ ok: false, error: 'offscreen unavailable' })),
    });

    app.selfTest.testSample.set('Ada Lovelace');
    await app.selfTest.runSelfTest();
    expect(get(app.selfTest.selfTestResult)).toBe('Error: offscreen unavailable');

    const failing = await createModels({
      systemStatus: okStatus(),
      handle: detectReply(() => {
        throw new Error('pipeline crashed');
      }),
    });
    failing.selfTest.testSample.set('Ada Lovelace');
    await failing.selfTest.runSelfTest();
    expect(get(failing.selfTest.selfTestResult)).toBe('Error: pipeline crashed');
  });

  test('surfaces the reply-narrowing error when the reply has the wrong shape', async () => {
    const app = await createModels({
      systemStatus: okStatus(),
      handle: (message) =>
        message.type === 'DETECT_PII' ? { type: 'NER_STATUS', payload: {} } : undefined,
    });

    app.selfTest.testSample.set('Ada Lovelace');
    await app.selfTest.runSelfTest();

    expect(get(app.selfTest.selfTestResult)).toBe('Error: Unexpected reply to DETECT_PII');
  });

  test('reports a canceled detection reply instead of reading result fields', async () => {
    const app = await createModels({
      systemStatus: okStatus(),
      handle: detectReply((message) => ({
        type: 'DETECTION_CANCELED',
        payload: { requestId: message.payload.requestId },
      })),
    });

    app.selfTest.testSample.set('Ada Lovelace');
    await app.selfTest.runSelfTest();

    expect(get(app.selfTest.selfTestResult)).toBe('Error: Detection canceled');
  });

  test('treats an errored PII_RESULT as a failure, not an empty result', async () => {
    const app = await createModels({
      systemStatus: okStatus(),
      handle: detectReply((message) => ({
        type: 'PII_RESULT',
        payload: { requestId: message.payload.requestId, spans: [] },
        error: 'detector crashed',
      })),
    });

    app.selfTest.testSample.set('Ada Lovelace');
    await app.selfTest.runSelfTest();

    const output = get(app.selfTest.selfTestResult);
    expect(output).toBe('Error: detector crashed');
    expect(output).not.toContain('No obvious PII detected.');
  });

  test('ignores an empty self-test input', async () => {
    const app = await createModels({
      systemStatus: okStatus(),
      handle: detectReply(() => undefined),
    });
    app.selfTest.testSample.set('   ');
    const before = (chrome.runtime.sendMessage as jest.Mock).mock.calls.filter(
      ([m]) => m?.type === 'DETECT_PII',
    ).length;

    await app.selfTest.runSelfTest();

    const after = (chrome.runtime.sendMessage as jest.Mock).mock.calls.filter(
      ([m]) => m?.type === 'DETECT_PII',
    ).length;
    expect(after).toBe(before);
    expect(get(app.selfTest.isRunning)).toBe(false);
  });

  test('persists category toggles and restores the defaults', async () => {
    const app = await createModels({ systemStatus: okStatus() });
    const categoryId = get(app.categories.categories)[0].id;

    await app.categories.setCategoryEnabled(categoryId, false);
    expect(get(app.categories.categories).find((c) => c.id === categoryId)?.enabled).toBe(false);

    await app.categories.toggleCategory(categoryId);
    expect(get(app.categories.categories).find((c) => c.id === categoryId)?.enabled).toBe(true);

    await expect(app.categories.restoreDefaults()).resolves.toEqual({
      ok: true,
      value: undefined,
    });
  });

  test('persists protection and vault toggles', async () => {
    const app = await createModels({ systemStatus: okStatus() });

    await app.protection.setEnabled(false);
    expect(get(app.protection.enabled)).toBe(false);
    await app.protection.toggle();
    expect(get(app.protection.enabled)).toBe(true);

    await app.vault.setVaultEnabled(false);
    expect(get(app.vault.vaultEnabled)).toBe(false);
    await app.vault.setDefaultReplacementMode('synthetic');
    expect(get(app.vault.replacementMode)).toBe('synthetic');

    await app.vault.clearConversationRecords();
    expect(chrome.storage.local.remove).toHaveBeenCalled();
    await app.selfTest.clearFeedback();
    expect(chrome.storage.local.remove).toHaveBeenCalled();

    app.vault.openVaultOptions();
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'chrome-extension://test/options/options.html#vault-section',
    });
  });

  test('persists settings changes and switches the NER model choice', async () => {
    const app = await createModels({ systemStatus: okStatus() });

    await app.settings.setGlobalSensitivity(0.72);
    expect(get(app.settings.sensitivity)).toBe(0.72);
    await app.settings.setDebug(false);
    expect(get(app.settings.debug)).toBe(false);
    await app.settings.setClipboardInterceptEnabled(false);
    expect(get(app.settings.clipboardInterceptEnabled)).toBe(false);

    const choice = app.settings.nerModelChoices[0];
    await app.settings.setNerModelChoice(choice.value);
    expect(get(app.settings.nerModelChoice)).toBe(choice.value);

    app.settings.openOptions();
    expect(chrome.runtime.openOptionsPage).toHaveBeenCalled();
  });

  test('renders pushed NER status updates', async () => {
    const h = await setupHarness({ systemStatus: okStatus() });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;
    const detectionDocumentSender = {
      id: 'test-extension-id',
      url: 'chrome-extension://test/offscreen/offscreen.html',
    } as chrome.runtime.MessageSender;

    h.messageListeners.forEach((listener) =>
      listener(
        {
          type: 'NER_STATUS_CHANGED',
          payload: {
            mode: 'transformers',
            state: 'ready',
            model: 'bardsai',
            modelLabel: 'BardsAI EU multilingual',
            device: 'wasm',
          },
        },
        detectionDocumentSender,
      ),
    );

    expect(get(app.protection.nerStatus).label).toBe('Ready: BardsAI');
    expect(get(app.protection.cpuFallback)).toBe(true);

    h.messageListeners.forEach((listener) =>
      listener(
        { type: 'NER_STATUS_CHANGED', payload: { mode: 'transformers', state: 'failed' } },
        detectionDocumentSender,
      ),
    );
    expect(get(app.protection.nerStatus).label).toBe('Failed');
  });

  test('ignores a NER status push from anything but the detection document', async () => {
    const h = await setupHarness({ systemStatus: okStatus() });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;
    const before = get(app.protection.nerStatus).label;
    const rejectedSender = (sender: chrome.runtime.MessageSender): void =>
      h.messageListeners.forEach((listener) =>
        listener(
          { type: 'NER_STATUS_CHANGED', payload: { mode: 'transformers', state: 'failed' } },
          sender,
        ),
      );

    rejectedSender({
      id: 'test-extension-id',
      tab: { id: 7, url: 'https://chatgpt.com/c/1' },
      url: 'https://chatgpt.com/c/1',
    } as chrome.runtime.MessageSender);
    rejectedSender({
      id: 'test-extension-id',
      url: 'chrome-extension://test/popup/popup.html',
    } as chrome.runtime.MessageSender);

    expect(get(app.protection.nerStatus).label).toBe(before);
  });

  test('the header model label follows the settings until the runtime reports a model', async () => {
    // A warning tier does not auto-warm, so nothing reports a runtime label.
    const h = await setupHarness({ systemStatus: okStatus({ tier: 'warning' }) });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    expect(get(app.protection.modelLabel)).toBe('BardsAI EU multilingual');

    h.messageListeners.forEach((listener) =>
      listener(
        {
          type: 'NER_STATUS_CHANGED',
          payload: { mode: 'transformers', state: 'ready', modelLabel: 'AI4Privacy Mini' },
        },
        {
          id: 'test-extension-id',
          url: 'chrome-extension://test/offscreen/offscreen.html',
        } as chrome.runtime.MessageSender,
      ),
    );

    expect(get(app.protection.modelLabel)).toBe('AI4Privacy Mini');
  });

  test('reacts to settings and system-check storage updates', async () => {
    const h = await setupHarness({ systemStatus: okStatus() });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    h.storageChangedListeners.forEach((listener) =>
      listener(
        { [SETTINGS_KEY]: { newValue: { ...DEFAULT_SETTINGS, globalSensitivityPosition: 0.91 } } },
        'local',
      ),
    );
    expect(get(app.settings.sensitivity)).toBe(0.91);

    h.storageChangedListeners.forEach((listener) =>
      listener(
        {
          [SYSTEM_CHECK_KEY]: {
            newValue: okStatus({ browserMemoryGb: 4, tier: 'warning' }),
          },
        },
        'local',
      ),
    );
    expect(get(app.protection.systemCompatibility)?.tier).toBe('warning');

    h.storageChangedListeners.forEach((listener) => listener({}, 'sync'));
    expect(get(app.protection.systemCompatibility)?.tier).toBe('warning');
  });

  test('keeps a system-check record adopted while the status read was in flight', async () => {
    let resolveRead: (value: unknown) => void = () => undefined;
    let readStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      readStarted = resolve;
    });
    const reply = new Promise((resolve) => {
      resolveRead = resolve;
    });
    const h = await setupHarness({
      systemStatus: okStatus(),
      pageProtection: { composerMatch: 'adapter' },
      handle: (message) => {
        if (message?.type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
          readStarted();
          return reply;
        }
        return undefined;
      },
    });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );

    const app = createAppModels();
    await started;
    h.storageChangedListeners.forEach((listener) =>
      listener(
        { [SYSTEM_CHECK_KEY]: { newValue: okStatus({ localAiState: 'off-low-memory-auto' }) } },
        'local',
      ),
    );
    resolveRead({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: okStatus() });
    await app.ready;

    expect(get(app.protection.systemCompatibility)?.localAiState).toBe('off-low-memory-auto');
    // The stale reply only disqualifies the system status. The page in front of
    // the user is still asked, so the Protect tab does not open without its
    // composer note.
    expect(get(app.protection.composerMatch)).toBe('adapter');
    expect(get(app.protection.lastStatusError)).toBeNull();
  });

  test('normalizes malformed settings and system-check values pushed by storage', async () => {
    const h = await setupHarness({ systemStatus: okStatus() });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;

    h.storageChangedListeners.forEach((listener) =>
      listener(
        {
          [SETTINGS_KEY]: {
            newValue: { ...DEFAULT_SETTINGS, enabled: 'yes', globalSensitivityPosition: 3 },
          },
        },
        'local',
      ),
    );
    expect(get(app.protection.enabled)).toBe(DEFAULT_SETTINGS.enabled);
    expect(get(app.settings.sensitivity)).toBe(DEFAULT_SETTINGS.globalSensitivityPosition);

    h.storageChangedListeners.forEach((listener) =>
      listener({ [SYSTEM_CHECK_KEY]: { newValue: { tier: 'banana' } } }, 'local'),
    );
    expect(get(app.protection.systemCompatibility)).toBeNull();
  });
});

describe('createAppModels — initial load failure', () => {
  test('records the failure on loadError instead of rejecting unhandled', async () => {
    await setupHarness({ systemStatus: okStatus() });
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(new Error('storage unavailable'));
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );

    const app = createAppModels();
    await app.ready;

    expect(get(app.loadError)).toBe('storage unavailable');
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('createAppModels — initial storage race', () => {
  test('keeps a settings change adopted while the first read was in flight', async () => {
    const harness = await setupHarness({ systemStatus: okStatus() });
    let releaseSettings: (value: unknown) => void = () => undefined;
    const settingsRead = new Promise((resolve) => {
      releaseSettings = resolve;
    });
    (chrome.storage.local.get as jest.Mock).mockImplementation((key: string) =>
      key === SETTINGS_KEY ? settingsRead : Promise.resolve({}),
    );
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();

    harness.storageChangedListeners.forEach((listener) =>
      listener(
        { [SETTINGS_KEY]: { newValue: { ...DEFAULT_SETTINGS, globalSensitivityPosition: 0.9 } } },
        'local',
      ),
    );
    expect(get(app.settings.sensitivity)).toBe(0.9);

    releaseSettings({ [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, globalSensitivityPosition: 0.4 } });
    await app.ready;

    expect(get(app.settings.sensitivity)).toBe(0.9);
  });
});

describe('createAppModels — stats refresh failure', () => {
  test('a rejected counter read is logged instead of escaping the listener', async () => {
    const harness = await setupHarness({ systemStatus: okStatus() });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (chrome.storage.local.get as jest.Mock).mockRejectedValue(new Error('storage invalidated'));

    harness.storageChangedListeners.forEach((listener) =>
      listener({ [SETTINGS_KEY]: { newValue: { ...DEFAULT_SETTINGS } } }, 'local'),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(error).toHaveBeenCalledWith('[PG:popup] stats refresh failed:', expect.any(Error));
    error.mockRestore();
  });
});

describe('createAppModels — settings write failure', () => {
  test('surfaces a failed save and keeps the previously loaded value', async () => {
    await setupHarness({ systemStatus: okStatus() });
    const { createAppModels } = jest.requireActual<typeof import('../../src/popup/popup-model')>(
      '../../src/popup/popup-model.ts',
    );
    const app = createAppModels();
    await app.ready;
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (chrome.storage.local.set as jest.Mock).mockRejectedValueOnce(new Error('quota exceeded'));

    await app.settings.setGlobalSensitivity(0.8);

    expect(get(app.saveError)).toBe('quota exceeded');
    expect(get(app.settings.sensitivity)).toBe(DEFAULT_SETTINGS.globalSensitivityPosition);

    await app.settings.setGlobalSensitivity(0.8);

    expect(get(app.saveError)).toBeNull();
    expect(get(app.settings.sensitivity)).toBe(0.8);
    error.mockRestore();
  });
});
