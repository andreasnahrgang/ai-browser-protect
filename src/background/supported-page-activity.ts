import type { Settings } from "../shared/message-types";
import { LOCAL_AI_ACTIVITY_WINDOW_MS } from "../shared/constants";
import { isUrlOnCuratedSite } from "../shared/url-matching";

let lastSupportedPageActivityAt = 0;
let lastSupportedPageActivityTabId: number | null = null;

/** Exact-origin check: never treat `evil-chatgpt.com` as a supported site. */
export function isSupportedPageUrl(url: string | undefined, settings: Settings): boolean {
  return isUrlOnCuratedSite(url, settings.curatedUrls);
}

/** Record the tab that most recently showed a supported page in the foreground. */
export function noteSupportedPageActivity(tabId: number): void {
  lastSupportedPageActivityAt = Date.now();
  lastSupportedPageActivityTabId = tabId;
}

export function clearSupportedPageActivity(tabId: number): void {
  if (lastSupportedPageActivityTabId === tabId) {
    lastSupportedPageActivityTabId = null;
  }
}

/** Untracked tab switched to the foreground: forget the previous supported tab. */
export function resetSupportedPageActivity(): void {
  lastSupportedPageActivityTabId = null;
}

export function isLastSupportedPageTab(tabId: number): boolean {
  return lastSupportedPageActivityTabId === tabId;
}

/**
 * Timestamp of the most recent foreground supported-page activity, or null
 * when no supported page is currently keeping Local AI loaded.
 */
export async function recentForegroundSupportedPageActivityAt(
  settings: Settings,
): Promise<number | null> {
  if (!settings.keepLocalAiLoadedWhileActive) return null;
  if (!lastSupportedPageActivityTabId) return null;
  if (Date.now() - lastSupportedPageActivityAt > LOCAL_AI_ACTIVITY_WINDOW_MS) return null;

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const keepsRuntime = Boolean(
    activeTab?.id === lastSupportedPageActivityTabId
    && isSupportedPageUrl(activeTab.url, settings),
  );
  return keepsRuntime ? lastSupportedPageActivityAt : null;
}
