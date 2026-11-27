import { loadSettings } from "../shared/storage";

const ACTIVE_ICON_PATHS = {
  16: "/assets/icons/active-16.png",
  32: "/assets/icons/active-32.png",
  48: "/assets/icons/active-48.png",
  128: "/assets/icons/active-128.png",
};
const INACTIVE_ICON_PATHS = {
  16: "/assets/icons/inactive-16.png",
  32: "/assets/icons/inactive-32.png",
  48: "/assets/icons/inactive-48.png",
  128: "/assets/icons/inactive-128.png",
};

export async function updateActiveTabIcon(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    await updateIcon(tab);
  }
}

/** Update icon based on active tab URL. */
export async function updateIcon(tab: chrome.tabs.Tab): Promise<void> {
  if (typeof tab.id !== "number") return;

  const settings = await loadSettings();
  const isMonitored = Boolean(
    tab.url && settings.curatedUrls.some((url) => tab.url!.startsWith(url)),
  );
  const iconPath = settings.enabled && isMonitored ? ACTIVE_ICON_PATHS : INACTIVE_ICON_PATHS;

  await chrome.action.setIcon({ path: iconPath, tabId: tab.id });
  await chrome.action.setBadgeText({ text: "", tabId: tab.id });
}
