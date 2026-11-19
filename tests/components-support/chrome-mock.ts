import { jest } from '@jest/globals';

export interface ChromeMockOptions {
  /** Pre-seeded chrome.storage.local contents. */
  settings?: Record<string, unknown>;
  /** Make every storage read reject, which exercises the load-error branches. */
  failStorageRead?: boolean;
  /** Make every storage write reject, which exercises the save-error branches. */
  failStorageWrite?: boolean;
}

export interface ChromeMock {
  store: Record<string, unknown>;
  sendMessage: ReturnType<typeof jest.fn>;
  openOptionsPage: ReturnType<typeof jest.fn>;
  setStorageReadFailure: (fail: boolean) => void;
  setStorageWriteFailure: (fail: boolean) => void;
}

/**
 * Installs the subset of the Chrome extension APIs the popup and options models
 * touch while they boot. Messaging returns an empty reply, which the typed
 * senders narrow to a failure, so the pages render their degraded state —
 * exactly what an extension page sees before the background is ready.
 */
export function installChromeMock(options: ChromeMockOptions = {}): ChromeMock {
  const store: Record<string, unknown> = { ...(options.settings ?? {}) };
  let failRead = options.failStorageRead ?? false;
  let failWrite = options.failStorageWrite ?? false;

  const get = jest.fn(async (keys?: unknown) => {
    if (failRead) throw new Error('storage unavailable');
    if (typeof keys === 'string') return { [keys]: store[keys] };
    if (Array.isArray(keys)) {
      return Object.fromEntries(keys.map((key) => [key, store[key]]));
    }
    return { ...store };
  });

  const set = jest.fn(async (value: Record<string, unknown>) => {
    if (failWrite) throw new Error('storage write failed');
    Object.assign(store, value);
  });

  const remove = jest.fn(async (keys?: unknown) => {
    for (const key of typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : []) {
      delete store[key];
    }
  });

  const sendMessage = jest.fn(async () => ({}));
  const openOptionsPage = jest.fn();

  (globalThis as unknown as { chrome: unknown }).chrome = {
    storage: {
      local: {
        get,
        set,
        remove,
        clear: jest.fn(async () => {
          for (const key of Object.keys(store)) delete store[key];
        }),
        getBytesInUse: jest.fn(async () => {
          throw new Error('not mocked');
        }),
      },
      session: {
        get: jest.fn(async () => ({})),
        set: jest.fn(async () => undefined),
        remove: jest.fn(async () => undefined),
        setAccessLevel: jest.fn(async () => undefined),
      },
      managed: { get: jest.fn(async () => ({})) },
      sync: {
        get: jest.fn(async () => ({})),
        set: jest.fn(async () => undefined),
        remove: jest.fn(async () => undefined),
        clear: jest.fn(async () => undefined),
      },
      onChanged: { addListener: jest.fn() },
    },
    runtime: {
      id: 'test-extension-id',
      getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
      getManifest: jest.fn(() => ({ version: '0.0.0-test' })),
      sendMessage,
      onMessage: { addListener: jest.fn() },
      openOptionsPage,
      sendNativeMessage: jest.fn(async () => {
        throw new Error('no native host');
      }),
    },
    tabs: {
      query: jest.fn(async () => []),
      create: jest.fn(),
      sendMessage: jest.fn(async () => {
        throw new Error('Receiving end does not exist.');
      }),
    },
    alarms: {
      create: jest.fn(),
      clear: jest.fn(async () => undefined),
      onAlarm: { addListener: jest.fn() },
    },
  };

  return {
    store,
    sendMessage,
    openOptionsPage,
    setStorageReadFailure: (fail) => {
      failRead = fail;
    },
    setStorageWriteFailure: (fail) => {
      failWrite = fail;
    },
  };
}
