import { DEFAULT_SETTINGS } from '../../src/shared/constants';

jest.mock('../../src/background/company-secrets-sync', () => ({
  reapplyCachedCompanyRules: jest.fn(async () => 0),
}));

const SETTINGS_KEY = 'pg_settings';

function setupHarness(settings: Record<string, unknown> = {}): {
  store: Record<string, unknown>;
  closeDocument: jest.Mock;
  hasDocument: jest.Mock;
} {
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...settings },
  };
  const closeDocument = jest.fn().mockResolvedValue(undefined);
  const hasDocument = jest.fn().mockResolvedValue(true);

  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
        set: jest.fn(async (value: Record<string, unknown>) => { Object.assign(store, value); }),
        remove: jest.fn(async (key: string) => { delete store[key]; }),
      },
    },
    runtime: { sendMessage: jest.fn().mockResolvedValue({}) },
    tabs: { query: jest.fn().mockResolvedValue([]) },
    offscreen: { hasDocument, createDocument: jest.fn(), closeDocument },
  };

  return { store, closeDocument, hasDocument };
}

describe('offscreen lifecycle — supported page activity', () => {
  test('recognizes only curated page URLs', async () => {
    const { isSupportedPageUrl } = await import('../../src/background/offscreen-lifecycle');
    const settings = { ...DEFAULT_SETTINGS };

    expect(isSupportedPageUrl('https://chatgpt.com/c/1', settings)).toBe(true);
    expect(isSupportedPageUrl('https://example.com', settings)).toBe(false);
    expect(isSupportedPageUrl(undefined, settings)).toBe(false);
  });

  test('tracks the last supported page tab and forgets it on request', async () => {
    const {
      noteSupportedPageActivity,
      isLastSupportedPageTab,
      clearSupportedPageActivity,
      resetSupportedPageActivity,
    } = await import('../../src/background/offscreen-lifecycle');

    noteSupportedPageActivity(7);
    expect(isLastSupportedPageTab(7)).toBe(true);
    expect(isLastSupportedPageTab(8)).toBe(false);

    clearSupportedPageActivity(8);
    expect(isLastSupportedPageTab(7)).toBe(true);

    clearSupportedPageActivity(7);
    expect(isLastSupportedPageTab(7)).toBe(false);

    noteSupportedPageActivity(9);
    resetSupportedPageActivity();
    expect(isLastSupportedPageTab(9)).toBe(false);
  });

  test('unloads an idle document once the unload timeout has elapsed', async () => {
    const { closeDocument } = setupHarness({ localAiUnloadTimeoutMs: 0 });
    const { scheduleOffscreenIdleUnload } = await import('../../src/background/offscreen-lifecycle');

    await scheduleOffscreenIdleUnload();

    expect(closeDocument).toHaveBeenCalledTimes(1);
  });

  test('re-applies cached company rules after the offscreen document is recreated', async () => {
    jest.resetModules();
    const { hasDocument } = setupHarness();
    hasDocument.mockResolvedValueOnce(false);
    (chrome.offscreen.createDocument as jest.Mock).mockResolvedValue(undefined);
    (chrome.runtime.sendMessage as jest.Mock).mockResolvedValue({ type: 'OFFSCREEN_PONG' });

    const { ensureOffscreen } = await import('../../src/background/offscreen-lifecycle');
    await ensureOffscreen();

    expect(
      jest.requireMock('../../src/background/company-secrets-sync').reapplyCachedCompanyRules
    ).toHaveBeenCalledTimes(1);
  });

  test('recent foreground supported activity keeps the document alive', async () => {
    jest.useFakeTimers();
    try {
      const { closeDocument } = setupHarness({
        localAiUnloadTimeoutMs: 60_000,
        keepLocalAiLoadedWhileActive: true,
      });
      (chrome.tabs.query as jest.Mock).mockResolvedValue([
        { id: 7, url: 'https://chatgpt.com/c/1' },
      ]);
      const {
        noteSupportedPageActivity,
        scheduleOffscreenIdleUnload,
      } = await import('../../src/background/offscreen-lifecycle');

      noteSupportedPageActivity(7);
      await scheduleOffscreenIdleUnload();

      expect(closeDocument).not.toHaveBeenCalled();
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('activity on a different tab does not keep the document alive', async () => {
    jest.useFakeTimers();
    try {
      const { closeDocument } = setupHarness({
        localAiUnloadTimeoutMs: 60_000,
        keepLocalAiLoadedWhileActive: true,
      });
      (chrome.tabs.query as jest.Mock).mockResolvedValue([
        { id: 8, url: 'https://chatgpt.com/c/1' },
      ]);
      const {
        noteSupportedPageActivity,
        scheduleOffscreenIdleUnload,
      } = await import('../../src/background/offscreen-lifecycle');

      noteSupportedPageActivity(7);
      await scheduleOffscreenIdleUnload();

      expect(closeDocument).toHaveBeenCalledTimes(1);
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });
});
