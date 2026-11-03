// OPEN_OPTIONS_PAGE must only ever open the extension's own
// options page. The request travels over chrome.runtime, which every context
// shares — a compromised or buggy sender must not be able to make the
// extension open an arbitrary URL (phishing page, javascript: URL) in a new
// tab. The service worker resolves the allowed origin from chrome.runtime at
// check time and rejects everything else with a BackgroundOperationError.

import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import { SETTINGS_KEY } from '../../src/shared/persistence/storage';

const RUNTIME_ID = 'abcdefgh';

let store: Record<string, unknown>;
let messageListener:
  ((message: unknown, sender: unknown, sendResponse: (r: unknown) => void) => boolean) | undefined;
let tabsCreate: jest.Mock;

/** OPEN_OPTIONS_PAGE is a content-script request; the sender shape says so. */
const CONTENT_SENDER = {
  id: RUNTIME_ID,
  tab: { id: 3, url: 'https://chatgpt.com/' },
};

async function importWorker(): Promise<void> {
  jest.resetModules();
  store = { [SETTINGS_KEY]: { ...DEFAULT_SETTINGS } };
  messageListener = undefined;
  tabsCreate = jest.fn().mockResolvedValue(undefined);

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
      create: tabsCreate,
      onActivated: { addListener: jest.fn() },
      onUpdated: { addListener: jest.fn() },
    },
    action: { setIcon: jest.fn(), setBadgeText: jest.fn() },
    alarms: { create: jest.fn(), onAlarm: { addListener: jest.fn() } },
  };

  await import('../../src/background/service-worker');
}

function requestOpenOptionsPage(url: string): Promise<unknown> {
  return new Promise<unknown>((resolve) => {
    messageListener?.({ type: 'OPEN_OPTIONS_PAGE', payload: { url } }, CONTENT_SENDER, resolve);
  });
}

const RUNTIME_OPTIONS_URL = 'chrome-extension://abcdefgh/options/options.html';
const RUNTIME_OPTIONS_URL_WITH_QUERY = `${RUNTIME_OPTIONS_URL}?allowlist=ACME%20PRJ`;

describe('OPEN_OPTIONS_PAGE handler', () => {
  beforeEach(importWorker);

  test('opens the allowed options page in a new tab', async () => {
    await expect(requestOpenOptionsPage(RUNTIME_OPTIONS_URL_WITH_QUERY)).resolves.toEqual({
      ok: true,
    });
    expect(tabsCreate).toHaveBeenCalledTimes(1);
    expect(tabsCreate).toHaveBeenCalledWith({ url: RUNTIME_OPTIONS_URL_WITH_QUERY });
  });

  test('rejects a non-extension URL without opening a tab', async () => {
    await expect(
      requestOpenOptionsPage('https://evil.example.com/options/options.html'),
    ).resolves.toEqual(
      expect.objectContaining({ error: expect.stringContaining('not the options page') }),
    );
    expect(tabsCreate).not.toHaveBeenCalled();
  });

  test('drops a non-string URL payload before the handler runs', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const respond = jest.fn();
      const keepChannelOpen = messageListener?.(
        { type: 'OPEN_OPTIONS_PAGE', payload: { url: undefined } },
        CONTENT_SENDER,
        respond,
      );

      expect(keepChannelOpen).toBe(false);
      expect(respond).not.toHaveBeenCalled();
      expect(tabsCreate).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('payload.url must be a string'));
    } finally {
      warnSpy.mockRestore();
    }
  });

  test('rejects an empty URL payload', async () => {
    await expect(requestOpenOptionsPage('')).resolves.toEqual(
      expect.objectContaining({ error: expect.any(String) }),
    );
    expect(tabsCreate).not.toHaveBeenCalled();
  });
});
