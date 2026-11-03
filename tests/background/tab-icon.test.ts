import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';

const mockLoadSettings = jest.fn();
const mockIsSupportedPageUrl = jest.fn();

jest.mock('../../src/shared/persistence/storage', () => ({
  loadSettings: (...args: unknown[]) => mockLoadSettings(...args),
}));

jest.mock('../../src/background/supported-page', () => ({
  isSupportedPageUrl: (...args: unknown[]) => mockIsSupportedPageUrl(...args),
}));

import { updateActiveTabIcon, updateIcon } from '../../src/background/tab-icon';

const ACTIVE_PATHS = {
  16: '/assets/icons/active-16.png',
  32: '/assets/icons/active-32.png',
  48: '/assets/icons/active-48.png',
  128: '/assets/icons/active-128.png',
};
const INACTIVE_PATHS = {
  16: '/assets/icons/inactive-16.png',
  32: '/assets/icons/inactive-32.png',
  48: '/assets/icons/inactive-48.png',
  128: '/assets/icons/inactive-128.png',
};

describe('tab icon', () => {
  const setIcon = jest.fn();
  const setBadgeText = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (globalThis as any).chrome.action = { setIcon, setBadgeText };
    mockLoadSettings.mockResolvedValue(DEFAULT_SETTINGS);
    mockIsSupportedPageUrl.mockReturnValue(true);
  });

  test('ignores tabs without a numeric id', async () => {
    await updateIcon({ url: 'https://chatgpt.com/c/1' } as chrome.tabs.Tab);

    expect(mockLoadSettings).not.toHaveBeenCalled();
    expect(setIcon).not.toHaveBeenCalled();
  });

  test('marks a monitored page active while protection is on', async () => {
    await updateIcon({ id: 7, url: 'https://chatgpt.com/c/1' } as chrome.tabs.Tab);

    expect(mockIsSupportedPageUrl).toHaveBeenCalledWith(
      'https://chatgpt.com/c/1',
      DEFAULT_SETTINGS,
    );
    expect(setIcon).toHaveBeenCalledWith({ path: ACTIVE_PATHS, tabId: 7 });
    expect(setBadgeText).toHaveBeenCalledWith({ text: '', tabId: 7 });
  });

  test('marks the icon inactive when protection is disabled', async () => {
    mockLoadSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, enabled: false });

    await updateIcon({ id: 7, url: 'https://chatgpt.com/c/1' } as chrome.tabs.Tab);

    expect(setIcon).toHaveBeenCalledWith({ path: INACTIVE_PATHS, tabId: 7 });
  });

  test('marks the icon inactive when the page is not monitored', async () => {
    mockIsSupportedPageUrl.mockReturnValue(false);

    await updateIcon({ id: 9, url: 'https://example.com' } as chrome.tabs.Tab);

    expect(setIcon).toHaveBeenCalledWith({ path: INACTIVE_PATHS, tabId: 9 });
  });

  test('refreshes the active tab of the focused window', async () => {
    (chrome.tabs.query as jest.Mock).mockResolvedValue([
      { id: 11, url: 'https://claude.ai' } as chrome.tabs.Tab,
    ]);

    await updateActiveTabIcon();

    expect(chrome.tabs.query).toHaveBeenCalledWith({ active: true, currentWindow: true });
    expect(setIcon).toHaveBeenCalledWith({ path: ACTIVE_PATHS, tabId: 11 });
  });

  test('does nothing when no tab is active', async () => {
    (chrome.tabs.query as jest.Mock).mockResolvedValue([]);

    await updateActiveTabIcon();

    expect(setIcon).not.toHaveBeenCalled();
  });
});
