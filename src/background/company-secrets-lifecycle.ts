import { loadSettings } from "../shared/storage";
import {
  applyCompanyRules,
  CompanySecretsSync,
  COMPANY_SECRETS_SYNC_ALARM,
} from "./company-secrets-sync";
import { publishFleetStatus } from "./fleet-status";
import { exportAuditBatchToSiemHost } from "./siem-export";
import { ensureOffscreen } from "./offscreen-lifecycle";

let companySecretsSync: CompanySecretsSync | null = null;

async function disableCompanyRules(): Promise<void> {
  await chrome.alarms.clear(COMPANY_SECRETS_SYNC_ALARM);
  companySecretsSync = null;
  if (await (chrome.offscreen as any).hasDocument()) {
    await applyCompanyRules([]);
  }
}

export async function initializeCompanySecrets(): Promise<void> {
  try {
    const settings = await loadSettings();
    if (!settings.enabled || settings.killSwitch === true || !settings.companySecrets?.enabled) {
      await disableCompanyRules();
      return;
    }

    // Ensure the offscreen document exists before the first sync. A recreated
    // document re-applies cached rules inside ensureOffscreen().
    await ensureOffscreen();
    companySecretsSync = new CompanySecretsSync();
    await companySecretsSync.initialize();
  } catch (e) {
    console.warn('[PG:background] Company secrets initialization failed:', e);
  }
}

/**
 * Run one sync from the alarm. After a service-worker restart the instance is
 * null, so initialize lazily instead of silently doing nothing.
 */
export async function runCompanySecretsSync(): Promise<void> {
  try {
    const settings = await loadSettings();
    if (!settings.enabled || settings.killSwitch === true || !settings.companySecrets?.enabled) {
      await disableCompanyRules();
      void publishFleetStatus();
      // SIEM forwarding stops with the kill switch. With company rules off
      // the alarm is gone, so this only covers the transition cycle.
      if (settings.enabled && settings.killSwitch !== true && settings.siem?.enabled) {
        void exportAuditBatchToSiemHost(settings);
      }
      return;
    }

    void exportAuditBatchToSiemHost(settings);

    await ensureOffscreen();
    if (!companySecretsSync) {
      companySecretsSync = new CompanySecretsSync();
      await companySecretsSync.initialize();
      void publishFleetStatus();
      return;
    }

    await companySecretsSync.sync();
    void publishFleetStatus();
  } catch (e) {
    console.warn('[PG:background] Company secrets sync failed:', e);
  }
}
