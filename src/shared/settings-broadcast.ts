import type { Settings, SettingsUpdatedMessage } from './message-types';

/**
 * Push the current settings snapshot to every open tab so content scripts,
 * the overlay and any page-facing UI apply the change without a reload.
 */
export async function broadcastSettings(settings: Settings): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.query) return;
  const message: SettingsUpdatedMessage = { type: 'SETTINGS_UPDATED', payload: settings };
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map((tab) => (tab.id ? chrome.tabs.sendMessage(tab.id, message).catch(() => undefined) : undefined)),
  );
}

