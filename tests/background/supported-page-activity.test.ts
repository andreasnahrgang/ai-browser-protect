import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import {
  clearSupportedPageActivity,
  isLastSupportedPageTab,
  isSupportedPageUrl,
  noteSupportedPageActivity,
  recentForegroundSupportedPageActivityAt,
  resetSupportedPageActivity,
} from '../../src/background/supported-page-activity';

describe('supported page activity', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    curatedUrls: ['https://chatgpt.com', 'https://claude.ai'],
  };

  beforeEach(() => {
    resetSupportedPageActivity();
    jest.clearAllMocks();
    (chrome.tabs.query as jest.Mock).mockResolvedValue([
      { id: 7, url: 'https://chatgpt.com/c/1' },
    ]);
  });

  test('matches only exact curated origins', () => {
    expect(isSupportedPageUrl('https://chatgpt.com/c/1', settings)).toBe(true);
    expect(isSupportedPageUrl('https://evil-chatgpt.com/c/1', settings)).toBe(false);
    expect(isSupportedPageUrl('https://sub.chatgpt.com/c/1', settings)).toBe(false);
    expect(isSupportedPageUrl('http://chatgpt.com/c/1', settings)).toBe(false);
  });

  test('tracks and clears the last supported page tab', () => {
    noteSupportedPageActivity(7);
    expect(isLastSupportedPageTab(7)).toBe(true);
    expect(isLastSupportedPageTab(8)).toBe(false);

    clearSupportedPageActivity(8);
    expect(isLastSupportedPageTab(7)).toBe(true);

    clearSupportedPageActivity(7);
    expect(isLastSupportedPageTab(7)).toBe(false);
  });

  test('returns the activity timestamp only while the active tab still keeps Local AI loaded', async () => {
    noteSupportedPageActivity(7);
    await expect(recentForegroundSupportedPageActivityAt(settings)).resolves.toEqual(expect.any(Number));

    (chrome.tabs.query as jest.Mock).mockResolvedValue([
      { id: 7, url: 'https://evil-chatgpt.com/c/1' },
    ]);
    await expect(recentForegroundSupportedPageActivityAt(settings)).resolves.toBeNull();
  });
});
