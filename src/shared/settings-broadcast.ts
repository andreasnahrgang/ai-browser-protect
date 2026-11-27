import type { Settings, SettingsUpdatedMessage } from './message-types';
import { loadSettings, saveSettings } from './storage';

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

/**
 * Persist a partial settings update, re-read the authoritative settings from
 * storage, hand them to the caller's UI-state applier, and broadcast the new
 * snapshot. Returns the updated settings for any follow-up work.
 */
export async function saveSettingsAndBroadcast(
  partial: Partial<Settings>,
  applySettings: (settings: Settings) => void,
): Promise<Settings> {
  await saveSettings(partial);
  const updated = await loadSettings();
  applySettings(updated);
  await broadcastSettings(updated);
  return updated;
}
