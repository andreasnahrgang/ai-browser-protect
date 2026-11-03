jest.mock('../../src/background/supported-page', () => ({
  isSupportedPageUrl: jest.fn(() => true),
}));

import * as supportedPage from '../../src/background/supported-page';
import { LOCAL_AI_ACTIVITY_WINDOW_MS } from '../../src/shared/local-ai/activity-window';
import type { Settings } from '../../src/shared/protocol/settings-types';
import {
  clearSupportedPageVisibility,
  ensureSupportedPageVisibilityLoaded,
  hasRecentForegroundSupportedPageVisibility,
  noteSupportedPageVisibility,
} from '../../src/background/supported-page-activity';

const mockIsSupportedPageUrl = supportedPage.isSupportedPageUrl as jest.Mock;

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function activitySettings(overrides: Partial<Settings> = {}): Settings {
  return {
    curatedUrls: ['https://chatgpt.com'],
    keepLocalAiLoadedWhileActive: true,
    ...overrides,
  } as Settings;
}

let sessionSet: jest.Mock;
let sessionRemove: jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  sessionSet = jest.fn().mockResolvedValue(undefined);
  sessionRemove = jest.fn().mockResolvedValue(undefined);
  (globalThis as { chrome?: unknown }).chrome = {
    storage: {
      session: { get: jest.fn().mockResolvedValue({}), set: sessionSet, remove: sessionRemove },
    },
    tabs: { query: jest.fn().mockResolvedValue([{ id: 3, url: 'https://chatgpt.com/c/1' }]) },
  };
  clearSupportedPageVisibility();
  mockIsSupportedPageUrl.mockReturnValue(true);
});

describe('supported-page activity record', () => {
  test('records the tab the user is working on', async () => {
    noteSupportedPageVisibility(7);

    const visibility = await ensureSupportedPageVisibilityLoaded();
    expect(visibility.tabId).toBe(7);
    expect(visibility.at).toBeGreaterThan(0);
  });

  test('a mismatched clear leaves the tracked tab alone', async () => {
    noteSupportedPageVisibility(7);

    clearSupportedPageVisibility(8);

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBe(7);
  });

  test('clearing without a tab forgets whatever was tracked', async () => {
    noteSupportedPageVisibility(7);

    clearSupportedPageVisibility();

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBeNull();
  });

  test('no tracked activity never keeps the runtime loaded', async () => {
    const visibility = await ensureSupportedPageVisibilityLoaded();
    expect(await hasRecentForegroundSupportedPageVisibility(activitySettings(), visibility)).toBe(
      false,
    );
  });

  test('the setting turns recorded activity into a keep-alive', async () => {
    noteSupportedPageVisibility(7);
    const visibility = await ensureSupportedPageVisibilityLoaded();

    expect(
      await hasRecentForegroundSupportedPageVisibility(
        activitySettings({ keepLocalAiLoadedWhileActive: false }),
        visibility,
      ),
    ).toBe(false);
  });

  test('activity outside the window no longer counts', async () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(1_000_000);
      noteSupportedPageVisibility(7);
      const visibility = await ensureSupportedPageVisibilityLoaded();
      jest.setSystemTime(1_000_000 + LOCAL_AI_ACTIVITY_WINDOW_MS + 1);

      expect(await hasRecentForegroundSupportedPageVisibility(activitySettings(), visibility)).toBe(
        false,
      );
    } finally {
      jest.useRealTimers();
    }
  });

  test('counts only while the tracked supported page is the foreground tab', async () => {
    noteSupportedPageVisibility(7);
    const visibility = await ensureSupportedPageVisibilityLoaded();
    const query = chrome.tabs.query as jest.Mock;

    query.mockResolvedValue([{ id: 7, url: 'https://chatgpt.com/c/1' }]);
    expect(await hasRecentForegroundSupportedPageVisibility(activitySettings(), visibility)).toBe(
      true,
    );

    query.mockResolvedValue([{ id: 9, url: 'https://chatgpt.com/c/1' }]);
    expect(await hasRecentForegroundSupportedPageVisibility(activitySettings(), visibility)).toBe(
      false,
    );

    query.mockResolvedValue([{ id: 7, url: 'https://example.com/' }]);
    mockIsSupportedPageUrl.mockReturnValue(false);
    expect(await hasRecentForegroundSupportedPageVisibility(activitySettings(), visibility)).toBe(
      false,
    );
  });

  test('mirrors the activity record into session storage', async () => {
    noteSupportedPageVisibility(7);
    await flush();

    expect(sessionSet).toHaveBeenCalledWith({
      pg_supported_page_activity: { tabId: 7, at: expect.any(Number) },
    });
  });

  test('removes the stored record when the activity is cleared', async () => {
    noteSupportedPageVisibility(7);
    await flush();

    clearSupportedPageVisibility();
    await flush();

    expect(sessionRemove).toHaveBeenCalledWith('pg_supported_page_activity');
  });

  test('a rejected session read leaves the record empty instead of failing the wake', async () => {
    jest.resetModules();
    (globalThis as { chrome?: unknown }).chrome = {
      storage: {
        session: {
          get: jest.fn().mockRejectedValue(new Error('session storage denied')),
          set: jest.fn(),
          remove: jest.fn(),
        },
      },
      tabs: { query: jest.fn() },
    };

    const fresh = await import('../../src/background/supported-page-activity');

    expect(await fresh.ensureSupportedPageVisibilityLoaded()).toEqual({ tabId: null, at: 0 });
  });

  test('a missing session area keeps the record in memory and skips persistence', async () => {
    jest.resetModules();
    (globalThis as { chrome?: unknown }).chrome = { tabs: { query: jest.fn() } };

    const fresh = await import('../../src/background/supported-page-activity');
    fresh.noteSupportedPageVisibility(9);
    await flush();

    const visibility = await fresh.ensureSupportedPageVisibilityLoaded();
    expect(visibility.tabId).toBe(9);
    expect(visibility.at).toBeGreaterThan(0);
  });

  test('a rejected persistence write does not wedge the queue', async () => {
    jest.resetModules();
    const set = jest.fn().mockRejectedValue(new Error('session storage quota'));
    const remove = jest.fn().mockRejectedValue(new Error('session storage quota'));
    (globalThis as { chrome?: unknown }).chrome = {
      storage: {
        session: { get: jest.fn().mockResolvedValue({}), set, remove },
      },
      tabs: { query: jest.fn() },
    };

    const fresh = await import('../../src/background/supported-page-activity');
    fresh.noteSupportedPageVisibility(7);
    await flush();
    fresh.clearSupportedPageVisibility();
    await flush();

    // The failed set must not stop the clear that follows it from being written.
    expect(set).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(1);
    expect((await fresh.ensureSupportedPageVisibilityLoaded()).tabId).toBeNull();
  });

  test('restores the record a suspended worker left behind', async () => {
    jest.resetModules();
    const get = jest.fn().mockResolvedValue({
      pg_supported_page_activity: { tabId: 7, at: Date.now() },
    });
    mockIsSupportedPageUrl.mockReturnValue(true);
    (globalThis as { chrome?: unknown }).chrome = {
      storage: { session: { get, set: jest.fn(), remove: jest.fn() } },
      tabs: {
        query: jest.fn().mockResolvedValue([{ id: 7, url: 'https://chatgpt.com/c/1' }]),
      },
    };

    const restored = await import('../../src/background/supported-page-activity');
    const visibility = await restored.ensureSupportedPageVisibilityLoaded();

    expect(get).toHaveBeenCalledWith('pg_supported_page_activity');
    expect(visibility.tabId).toBe(7);
    expect(visibility.at).toBeGreaterThan(0);
    expect(
      await restored.hasRecentForegroundSupportedPageVisibility(activitySettings(), visibility),
    ).toBe(true);
  });

  test('a restored record outside the activity window does not keep the runtime loaded', async () => {
    jest.resetModules();
    jest.useFakeTimers();
    try {
      jest.setSystemTime(5_000_000);
      (globalThis as { chrome?: unknown }).chrome = {
        storage: {
          session: {
            get: jest.fn().mockResolvedValue({
              pg_supported_page_activity: {
                tabId: 7,
                at: 5_000_000 - LOCAL_AI_ACTIVITY_WINDOW_MS - 1,
              },
            }),
            set: jest.fn(),
            remove: jest.fn(),
          },
        },
        tabs: {
          query: jest.fn().mockResolvedValue([{ id: 7, url: 'https://chatgpt.com/c/1' }]),
        },
      };

      const restored = await import('../../src/background/supported-page-activity');
      const visibility = await restored.ensureSupportedPageVisibilityLoaded();

      expect(visibility.tabId).toBe(7);
      expect(
        await restored.hasRecentForegroundSupportedPageVisibility(activitySettings(), visibility),
      ).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  test('activity recorded after the wake wins over a slower restore', async () => {
    jest.resetModules();
    let releaseRestore: (value: unknown) => void = () => undefined;
    const get = jest.fn(
      () =>
        new Promise((resolve) => {
          releaseRestore = resolve;
        }),
    );
    (globalThis as { chrome?: unknown }).chrome = {
      storage: { session: { get, set: jest.fn(), remove: jest.fn() } },
      tabs: { query: jest.fn() },
    };

    const fresh = await import('../../src/background/supported-page-activity');
    const hydration = fresh.ensureSupportedPageVisibilityLoaded();
    fresh.noteSupportedPageVisibility(9);
    releaseRestore({ pg_supported_page_activity: { tabId: 7, at: Date.now() } });
    const visibility = await hydration;

    expect(visibility.tabId).toBe(9);
  });
});
