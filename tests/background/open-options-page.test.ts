// Phase R2.4: OPEN_OPTIONS_PAGE must only ever open the extension's own
// options page. The request travels over chrome.runtime, which every context
// shares — a compromised or buggy sender must not be able to make the
// extension open an arbitrary URL (phishing page, javascript: URL) in a new
// tab. The service worker resolves the allowed origin from chrome.runtime at
// check time and rejects everything else with a BackgroundOperationError.

import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { SETTINGS_KEY } from '../../src/shared/storage';

let store: Record<string, unknown>;
let messageListener:
  ((message: unknown, sender: unknown, sendResponse: (r: unknown) => void) => boolean) | undefined;
let tabsCreate: jest.Mock;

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
    messageListener?.({ type: 'OPEN_OPTIONS_PAGE', payload: { url } }, {}, resolve);
  });
}

const RUNTIME_OPTIONS_URL = 'chrome-extension://abcdefgh/options/options.html';
const RUNTIME_OPTIONS_URL_WITH_QUERY = `${RUNTIME_OPTIONS_URL}?allowlist=ACME%20PRJ`;
const RUNTIME_OPTIONS_URL_WITH_HASH = `${RUNTIME_OPTIONS_URL}#vault-section`;

describe('OPEN_OPTIONS_PAGE URL allowlist (Phase R2.4)', () => {
  beforeEach(importWorker);

  test('opens the options page when the URL matches the extension origin', async () => {
    await requestOpenOptionsPage(RUNTIME_OPTIONS_URL);
    expect(tabsCreate).toHaveBeenCalledTimes(1);
    expect(tabsCreate).toHaveBeenCalledWith({ url: RUNTIME_OPTIONS_URL });
  });

  test('openable with the query form the content script sends', async () => {
    await expect(requestOpenOptionsPage(RUNTIME_OPTIONS_URL_WITH_QUERY)).resolves.toEqual({
      ok: true,
    });
    expect(tabsCreate).toHaveBeenCalledWith({ url: RUNTIME_OPTIONS_URL_WITH_QUERY });
  });

  test('openable with the hash form the popup vault link sends', async () => {
    await expect(requestOpenOptionsPage(RUNTIME_OPTIONS_URL_WITH_HASH)).resolves.toEqual({
      ok: true,
    });
    expect(tabsCreate).toHaveBeenCalledWith({ url: RUNTIME_OPTIONS_URL_WITH_HASH });
  });

  test.each([
    'https://evil.example.com/options/options.html',
    'chrome-extension://otherextension/options/options.html',
    'javascript:alert(document.domain)',
    'chrome://settings',
    '/options/options.html',
  ])('rejects and does not open: %s', async (url) => {
    await expect(requestOpenOptionsPage(url)).resolves.toEqual(
      expect.objectContaining({ error: expect.stringContaining('not the options page') }),
    );
    expect(tabsCreate).not.toHaveBeenCalled();
  });

  test('rejects non-string and empty URL payloads', async () => {
    await expect(requestOpenOptionsPage(undefined as unknown as string)).resolves.toEqual(
      expect.objectContaining({ error: expect.any(String) }),
    );
    await expect(requestOpenOptionsPage('')).resolves.toEqual(
      expect.objectContaining({ error: expect.any(String) }),
    );
    expect(tabsCreate).not.toHaveBeenCalled();
  });
});
