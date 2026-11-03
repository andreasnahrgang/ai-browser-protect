import { get } from 'svelte/store';
import { PopupModelStore } from '../../src/popup/popup-model';
import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';

const SETTINGS_KEY = 'pg_settings';
const DETECTION_DOCUMENT_URL = 'chrome-extension://test/offscreen/offscreen.html';

type RuntimeListener = (message: unknown, sender?: chrome.runtime.MessageSender) => unknown;

function installChrome(options: {
  settings?: Record<string, unknown>;
  reply?: (message: { type?: string }) => unknown;
}): { storage: Record<string, unknown> } {
  const storage: Record<string, unknown> = {
    [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...options.settings },
  };

  const get = chrome.storage.local.get as jest.Mock;
  get.mockImplementation(async (key: string) => (key in storage ? { [key]: storage[key] } : {}));
  const set = chrome.storage.local.set as jest.Mock;
  set.mockImplementation(async (value: Record<string, unknown>) => {
    Object.assign(storage, value);
  });

  const sendMessage = chrome.runtime.sendMessage as jest.Mock;
  sendMessage.mockImplementation(async (message: { type?: string }) => {
    // Answer the status pill before the per-test reply so a reply handler that
    // only models the action it exercises does not make it read as an error.
    if (message?.type === 'GET_WASM_STATUS') {
      return { type: 'WASM_STATUS', payload: { loaded: true } };
    }
    return options.reply ? options.reply(message) : {};
  });

  return { storage };
}

function runtimeListener(): RuntimeListener {
  const addListener = chrome.runtime.onMessage.addListener as jest.Mock;
  const listeners = addListener.mock.calls.map(([listener]) => listener as RuntimeListener);
  return listeners[listeners.length - 1];
}

describe('PopupModelStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (chrome.runtime.getManifest as jest.Mock).mockReturnValue({ version: '9.9.9' });
    (chrome.tabs.query as jest.Mock).mockResolvedValue([]);
  });

  test('applies persisted settings to the exposed stores once ready', async () => {
    installChrome({
      settings: {
        enabled: false,
        debug: true,
        globalSensitivityPosition: 0.7,
        defaultReplacementMode: 'synthetic',
      },
    });
    const store = new PopupModelStore();
    await store.ready;

    expect(get(store.enabled)).toBe(false);
    expect(get(store.debug)).toBe(true);
    expect(get(store.sensitivity)).toBe(0.7);
    expect(get(store.replacementMode)).toBe('synthetic');
    expect(get(store.version)).toBe('9.9.9');
    expect(get(store.categoryRows).length).toBeGreaterThan(0);
  });

  test('a rejected write surfaces in saveError and leaves the applied value alone', async () => {
    installChrome({ settings: { debug: true } });
    const store = new PopupModelStore();
    await store.ready;
    (chrome.storage.local.set as jest.Mock).mockRejectedValueOnce(new Error('quota exceeded'));

    await store.setDebug(false);

    expect(get(store.saveError)).toMatch(/quota exceeded/);
    expect(get(store.debug)).toBe(true);
  });

  test('a failed WASM status read keeps the transport error in the pill', async () => {
    installChrome({});
    (chrome.runtime.sendMessage as jest.Mock).mockImplementation(
      async (message: { type?: string }) => {
        if (message?.type === 'GET_WASM_STATUS') throw new Error('background unavailable');
        return {};
      },
    );
    const store = new PopupModelStore();
    await store.ready;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(get(store.wasmStatus)).toEqual({
      label: 'Not loaded',
      tone: 'danger',
      title: 'background unavailable',
    });
  });

  test('a successful write persists and re-applies the stored settings', async () => {
    const { storage } = installChrome({});
    const store = new PopupModelStore();
    await store.ready;

    await store.toggle();

    expect(get(store.enabled)).toBe(false);
    expect(storage[SETTINGS_KEY]).toEqual(expect.objectContaining({ enabled: false }));
    expect(get(store.saveError)).toBeNull();
  });

  test('a pushed NER status from the detection document updates the pill and CPU fallback', async () => {
    installChrome({});
    const store = new PopupModelStore();
    await store.ready;

    runtimeListener()(
      {
        type: 'NER_STATUS_CHANGED',
        payload: {
          mode: 'transformers',
          state: 'ready',
          device: 'wasm',
          modelLabel: 'Xenova/bert-base-NER',
        },
      },
      { id: chrome.runtime.id ?? 'test-extension-id', url: DETECTION_DOCUMENT_URL },
    );

    expect(get(store.cpuFallback)).toBe(true);
    expect(get(store.modelLabel)).toBe('Xenova/bert-base-NER');
    expect(get(store.nerStatus).label).toMatch(/ready/i);
  });

  test('a content script cannot push the Local AI status pill', async () => {
    installChrome({});
    const store = new PopupModelStore();
    await store.ready;
    const before = get(store.nerStatus);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    runtimeListener()(
      {
        type: 'NER_STATUS_CHANGED',
        payload: { mode: 'transformers', state: 'failed', device: 'wasm' },
      },
      { id: chrome.runtime.id ?? 'test-extension-id', tab: {} as chrome.tabs.Tab },
    );

    expect(get(store.nerStatus)).toEqual(before);
    expect(get(store.cpuFallback)).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      '[PG:popup] Rejected message from unauthorized caller',
      expect.objectContaining({ type: 'NER_STATUS_CHANGED' }),
    );
    warn.mockRestore();
  });

  test('runSelfTest reports a background failure instead of an empty result', async () => {
    installChrome({
      reply: (message) =>
        message.type === 'DETECT_PII' ? { ok: false, error: 'engine unavailable' } : {},
    });
    const store = new PopupModelStore();
    await store.ready;

    await store.runSelfTest();

    expect(get(store.selfTestResult)).toBe('Error: engine unavailable');
    expect(get(store.isRunning)).toBe(false);
  });
});
