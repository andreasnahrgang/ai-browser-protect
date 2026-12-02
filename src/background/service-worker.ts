import { loadSettings, saveSettings } from "../shared/storage";
import {
  VAULT_AUTOLOCK_ALARM,
  handleVaultAutoLockAlarm,
} from "./vault-autolock";
import { updateActiveTabIcon, updateIcon } from "./icon-manager";
import {
  clearSupportedPageActivity,
  isLastSupportedPageTab,
  isSupportedPageUrl,
  resetSupportedPageActivity,
} from "./supported-page-activity";
import { scheduleOffscreenIdleUnload } from "./offscreen-lifecycle";
import { ensureSystemCheckResult } from "./system-check-orchestrator";
import {
  initializeCompanySecrets,
  runCompanySecretsSync,
} from "./company-secrets-lifecycle";
import { COMPANY_SECRETS_SYNC_ALARM } from "./company-secrets-sync";
import { registerSettingsReaction } from "./settings-reaction";
import { registerBackgroundMessageRouter } from "./message-router";
import { publishFleetStatus } from "./fleet-status";
import { syncCustomSites } from "./custom-sites";
import {
  SIGNED_POLICY_SYNC_ALARM,
  syncSignedPolicy,
} from "./signed-policy-sync";

/**
 * Let content scripts reach `chrome.storage.session`.
 *
 * Session storage is where conversation records go for a profile with
 * cross-session memory switched off: the pairs are the only copy of those
 * originals, and a setting named for not remembering across sessions must not
 * leave them in durable storage. Content scripts are untrusted contexts and
 * cannot read that area until this is set, and the access level does not
 * survive a service-worker restart, so it is set from module scope rather
 * than from an install hook.
 *
 * Nothing depends on this succeeding — a profile where it fails keeps
 * restoration for the life of the page and loses it on reload.
 */
function allowContentScriptSessionStorage(): void {
  const session = chrome.storage?.session as
    | (chrome.storage.StorageArea & {
        setAccessLevel?: (options: { accessLevel: string }) => Promise<void>;
      })
    | undefined;
  if (!session?.setAccessLevel) return;
  void session
    .setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" })
    .catch(() => undefined);
}

allowContentScriptSessionStorage();

registerBackgroundMessageRouter();
registerSettingsReaction();

/** Initialize default settings on install. */
chrome.runtime.onInstalled.addListener(async () => {
  const settings = await loadSettings();
  await saveSettings(settings);
  await ensureSystemCheckResult();
  await initializeCompanySecrets();
  await initializeSignedPolicy();
  void syncCustomSites();
  void publishFleetStatus();

  await updateActiveTabIcon();
});

chrome.runtime.onStartup.addListener(async () => {
  await initializeCompanySecrets();
  await initializeSignedPolicy();
  void syncCustomSites();
  void publishFleetStatus();
  void updateActiveTabIcon();
});

// Alarm listener for periodic company secrets sync
chrome.alarms.onAlarm.addListener((alarm: chrome.alarms.Alarm) => {
  if (alarm.name === COMPANY_SECRETS_SYNC_ALARM) {
    void runCompanySecretsSync();
  }
  if (alarm.name === VAULT_AUTOLOCK_ALARM) {
    void handleVaultAutoLockAlarm();
  }
  if (alarm.name === SIGNED_POLICY_SYNC_ALARM) {
    void syncSignedPolicy().catch((error) => {
      console.warn('[PG:policy] Signed policy sync failed:', error);
    });
  }
});

async function initializeSignedPolicy(): Promise<void> {
  // The interval is a setting so managed policy can shorten the kill-switch
  // propagation window. The alarm is recreated at each browser start, so a
  // changed value applies on the next start.
  const settings = await loadSettings();
  chrome.alarms.create(SIGNED_POLICY_SYNC_ALARM, {
    periodInMinutes: settings.policySyncIntervalMinutes,
  });
  try {
    await syncSignedPolicy();
  } catch (error) {
    console.warn('[PG:policy] Signed policy sync failed:', error);
  }
}

/** Update icon based on active tab URL. */
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    if (!isLastSupportedPageTab(activeInfo.tabId)) {
      resetSupportedPageActivity();
      void scheduleOffscreenIdleUnload();
    }
    const tab = await chrome.tabs.get(activeInfo.tabId);
    await updateIcon(tab);
  } catch {
    // Tab may not exist.
  }
});

chrome.tabs.onUpdated.addListener(async (_tabId, _changeInfo, tab) => {
  if (typeof tab.id === "number" && isLastSupportedPageTab(tab.id)) {
    const settings = await loadSettings();
    if (!isSupportedPageUrl(tab.url, settings)) {
      clearSupportedPageActivity(tab.id);
      void scheduleOffscreenIdleUnload();
    }
  }
  await updateIcon(tab);
});
