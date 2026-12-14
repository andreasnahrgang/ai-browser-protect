import type { SettingsUpdatedMessage } from "../shared/message-types";
import { DEFAULT_SETTINGS } from "../shared/constants";
import { loadSettings, loadSettingsWithManaged } from "../shared/storage";
import { appendConfiguredAuditEvent } from "../shared/audit/background";
import { VAULT_SESSION_KEY } from "../shared/crypto/vault-key-store";
import { SIGNED_POLICY_STORAGE_KEY } from "../shared/signed-policy";
import { COMPANY_SECRET_STORAGE_KEYS } from "../shared/company-secrets";
import {
  clearVaultAutoLock,
  scheduleVaultAutoLockFromSettings,
  touchVaultAutoLock,
} from "./vault-autolock";
import { initializeCompanySecrets } from "./company-secrets-lifecycle";
import { syncCustomSites } from "./custom-sites";
import { updateActiveTabIcon } from "./icon-manager";
import {
  closeOffscreenBestEffort,
  scheduleOffscreenIdleUnload,
} from "./offscreen-lifecycle";

const SETTINGS_KEY = "pg_settings";

async function broadcastSettingsToTabs(
  settings: Awaited<ReturnType<typeof loadSettings>>,
): Promise<void> {
  const message: SettingsUpdatedMessage = { type: "SETTINGS_UPDATED", payload: settings };
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map((tab) =>
      typeof tab.id === "number"
        ? chrome.tabs.sendMessage(tab.id, message).catch(() => undefined)
        : undefined
    )
  );
}

/**
 * Enterprise policy changed underneath us. Reload the merged settings,
 * propagate them to open pages, and re-evaluate the runtime the same way a
 * local settings write would.
 */
async function handleManagedPolicyChange(): Promise<void> {
  const { settings, managed } = await loadSettingsWithManaged();
  if (managed.active) {
    // Audit must not delay the settings broadcast or the kill switch.
    void appendConfiguredAuditEvent({
      type: "policy.changed",
      severity: settings.killSwitch ? "critical" : "info",
      source: "background",
      policyKeys: [...managed.locked].sort(),
      reasonCode: settings.killSwitch ? "kill-switch" : "policy-updated",
    }).catch(() => undefined);
  }
  await broadcastSettingsToTabs(settings);
  await updateActiveTabIcon();

  if (settings.nerProvider === "off" || settings.enabled === false) {
    void closeOffscreenBestEffort();
  } else {
    void scheduleOffscreenIdleUnload();
  }

  void initializeCompanySecrets();
}

/**
 * React to managed policy, signed policy, session-key and local settings
 * changes. Registered once from the service worker.
 */
export function registerSettingsReaction(): void {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "managed") {
      void handleManagedPolicyChange();
      void syncCustomSites();
      return;
    }
    if (areaName === "sync" && changes[COMPANY_SECRET_STORAGE_KEYS.CONFIG]) {
      // The options page stores the baseline here; re-apply from cache so the
      // selection takes effect without waiting for the next sync alarm.
      void initializeCompanySecrets();
      return;
    }
    if (areaName === "session") {
      if (VAULT_SESSION_KEY in changes) {
        if (changes[VAULT_SESSION_KEY].newValue) {
          void scheduleVaultAutoLockFromSettings();
        } else {
          void clearVaultAutoLock();
        }
      }
      return;
    }
    if (areaName === "local" && changes[SIGNED_POLICY_STORAGE_KEY]) {
      void handleManagedPolicyChange();
      return;
    }
    if (areaName === "local" && changes[SETTINGS_KEY]) {
      const previousSettings = changes[SETTINGS_KEY].oldValue;
      const nextSettings = changes[SETTINGS_KEY].newValue;
      // Normalize against the default so the one-time migration that stamps the
      // dtype onto previously-stored settings does not tear down the runtime.
      const previousWebGpuDtype = previousSettings?.nerWebGpuDtype ?? DEFAULT_SETTINGS.nerWebGpuDtype;
      const nextWebGpuDtype = nextSettings?.nerWebGpuDtype ?? DEFAULT_SETTINGS.nerWebGpuDtype;
      if (nextSettings?.nerProvider === "off") {
        void closeOffscreenBestEffort();
      } else if (previousSettings?.enabled !== false && nextSettings?.enabled === false) {
        // The global toggle stops all detection, so keeping the NER model in
        // memory only burns RAM. Tear it down on the off-transition; leaving it
        // alone on other writes while disabled avoids needless churn.
        void closeOffscreenBestEffort();
      } else if (previousWebGpuDtype !== nextWebGpuDtype) {
        // A loaded pipeline pins its ONNX artifact (and its GPU/wasm memory).
        // Closing the offscreen document frees it; the next detection recreates
        // the document and loads the newly selected artifact.
        void closeOffscreenBestEffort();
      } else {
        void scheduleOffscreenIdleUnload();
      }
      if (previousSettings?.vaultAutoLockMinutes !== nextSettings?.vaultAutoLockMinutes) {
        void touchVaultAutoLock();
      }
      void updateActiveTabIcon();
    }
  });
}
