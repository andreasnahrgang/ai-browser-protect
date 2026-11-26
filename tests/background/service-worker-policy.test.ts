import { DEFAULT_SETTINGS } from '../../src/shared/constants';

const SETTINGS_KEY = 'pg_settings';

describe('background managed policy handling', () => {
  let store: Record<string, unknown>;
  let storageChangedListener:
    | ((changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void)
    | undefined;
  let tabsSendMessage: jest.Mock;

  async function importWorker(managed: Record<string, unknown>): Promise<void> {
    jest.resetModules();
    store = { [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, nerProvider: 'transformers', enabled: true } };
    storageChangedListener = undefined;
    tabsSendMessage = jest.fn().mockResolvedValue(undefined);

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
        managed: {
          // Company secrets are irrelevant here; disabling them prevents the
          // offscreen handshake and its async logs from outliving the test.
          get: jest.fn(async () => ({ companySecrets: { enabled: false }, ...managed })),
        },
        sync: {
          get: jest.fn(async () => ({})),
        },
        onChanged: {
          addListener: jest.fn((listener) => {
            storageChangedListener = listener;
          }),
        },
      },
      runtime: {
        sendMessage: jest.fn().mockResolvedValue({}),
        sendNativeMessage: jest.fn().mockResolvedValue({ success: true, rules: [] }),
        onMessage: { addListener: jest.fn() },
        onInstalled: { addListener: jest.fn() },
        onStartup: { addListener: jest.fn() },
        getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
      },
      offscreen: {
        hasDocument: jest.fn().mockResolvedValue(false),
        createDocument: jest.fn().mockResolvedValue(undefined),
        closeDocument: jest.fn().mockResolvedValue(undefined),
      },
      tabs: {
        query: jest.fn().mockResolvedValue([{ id: 7 }]),
        get: jest.fn().mockResolvedValue({ id: 7, url: 'https://chatgpt.com/c/1' }),
        create: jest.fn(),
        sendMessage: tabsSendMessage,
        onActivated: { addListener: jest.fn() },
        onUpdated: { addListener: jest.fn() },
      },
      action: {
        setIcon: jest.fn(),
        setBadgeText: jest.fn(),
      },
      alarms: {
        create: jest.fn(),
        clear: jest.fn().mockResolvedValue(true),
        onAlarm: { addListener: jest.fn() },
      },
    };

    await import('../../src/background/service-worker');
  }

  async function flushAsyncWork(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  test('broadcasts merged settings when the managed policy changes', async () => {
    await importWorker({ nerProvider: 'off', enabled: false });

    storageChangedListener?.({}, 'managed');
    await flushAsyncWork();

    expect(tabsSendMessage).toHaveBeenCalledWith(
      7,
      expect.objectContaining({
        type: 'SETTINGS_UPDATED',
        payload: expect.objectContaining({ nerProvider: 'off', enabled: false }),
      })
    );
  });

  test('ignores local storage changes in the managed handler', async () => {
    await importWorker({ nerProvider: 'off' });

    storageChangedListener?.({ [SETTINGS_KEY]: { newValue: { ...DEFAULT_SETTINGS } } }, 'local');
    await flushAsyncWork();

    // The local handler updates the icon, but the managed branch must not be
    // the one broadcasting settings.
    expect(tabsSendMessage).not.toHaveBeenCalled();
  });
});
