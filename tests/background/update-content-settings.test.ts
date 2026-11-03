// UPDATE_CONTENT_SETTINGS is the one settings write a content script may make.
// The handler must patch only the two keys it owns, so the request cannot
// become a general settings writer, and the caller policy must keep every
// other context out.

import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import { SETTINGS_KEY } from '../../src/shared/persistence/storage';
import type { AllowlistEntry } from '../../src/shared/protocol/settings-types';

const RUNTIME_ID = 'abcdefgh';

let store: Record<string, unknown>;
let messageListener:
  ((message: unknown, sender: unknown, sendResponse: (r: unknown) => void) => boolean) | undefined;
let localSet: jest.Mock;

const CONTENT_SENDER = {
  id: RUNTIME_ID,
  tab: { id: 3, url: 'https://chatgpt.com/' },
};

const EXTENSION_SENDER = {
  id: RUNTIME_ID,
  url: `chrome-extension://${RUNTIME_ID}/options/options.html`,
};

async function importWorker(): Promise<void> {
  jest.resetModules();
  store = { [SETTINGS_KEY]: { ...DEFAULT_SETTINGS } };
  messageListener = undefined;
  localSet = jest.fn(async (value: Record<string, unknown>) => {
    Object.assign(store, value);
  });

  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
        set: localSet,
        remove: jest.fn(async (key: string) => {
          delete store[key];
        }),
      },
      onChanged: { addListener: jest.fn() },
    },
    runtime: {
      id: RUNTIME_ID,
      sendMessage: jest.fn().mockResolvedValue({}),
      onMessage: {
        addListener: jest.fn((l: unknown) => {
          messageListener = l as typeof messageListener;
        }),
      },
      onInstalled: { addListener: jest.fn() },
      onStartup: { addListener: jest.fn() },
      getURL: jest.fn((path: string) => `chrome-extension://abcdefgh/${path}`),
    },
    offscreen: {
      hasDocument: jest.fn().mockResolvedValue(false),
      createDocument: jest.fn(),
      closeDocument: jest.fn(),
    },
    tabs: {
      query: jest.fn().mockResolvedValue([]),
      get: jest.fn(),
      create: jest.fn(),
      onActivated: { addListener: jest.fn() },
      onUpdated: { addListener: jest.fn() },
    },
    action: { setIcon: jest.fn(), setBadgeText: jest.fn() },
    alarms: { create: jest.fn(), onAlarm: { addListener: jest.fn() } },
  };

  await import('../../src/background/service-worker');
}

function send(message: unknown, sender: unknown): Promise<unknown> {
  return new Promise<unknown>((resolve) => {
    messageListener?.(message, sender, resolve);
  });
}

const allowlist: AllowlistEntry[] = [
  { pattern: 'ACME', scope: 'any', addedAt: 123, source: 'detection' },
];

describe('UPDATE_CONTENT_SETTINGS', () => {
  beforeEach(importWorker);

  test('a content script patches only the keys it owns', async () => {
    store[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, enabled: false };

    await expect(
      send(
        {
          type: 'UPDATE_CONTENT_SETTINGS',
          payload: { allowlist, cancelDetectionBehavior: 'drop' },
        },
        CONTENT_SENDER,
      ),
    ).resolves.toEqual({ ok: true });

    expect(store[SETTINGS_KEY]).toEqual(
      expect.objectContaining({
        allowlist,
        cancelDetectionBehavior: 'drop',
        enabled: false,
      }),
    );
  });

  test('rejects an extension page and writes nothing', async () => {
    await expect(
      send(
        { type: 'UPDATE_CONTENT_SETTINGS', payload: { cancelDetectionBehavior: 'drop' } },
        EXTENSION_SENDER,
      ),
    ).resolves.toEqual({ ok: false, error: 'Unauthorized sender' });

    expect(localSet).not.toHaveBeenCalled();
  });

  test('drops a payload that names no owned key before the handler runs', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const respond = jest.fn();
      const keepChannelOpen = messageListener?.(
        { type: 'UPDATE_CONTENT_SETTINGS', payload: {} },
        CONTENT_SENDER,
        respond,
      );

      expect(keepChannelOpen).toBe(false);
      expect(respond).not.toHaveBeenCalled();
      expect(localSet).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('payload must name allowlist or cancelDetectionBehavior'),
      );
    } finally {
      warnSpy.mockRestore();
    }
  });
});
