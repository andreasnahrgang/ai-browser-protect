/**
 * Idle auto-lock for the identity vault.
 *
 * The data key lives in `chrome.storage.session`. The background owns one
 * one-shot alarm. Unlocking schedules it, activity resets it, and the alarm
 * clears the key. Content scripts, options, and the popup already listen to
 * session-storage changes, so the UI flips to locked without a reload.
 */

import { appendConfiguredAuditEvent } from '../shared/audit/background';
import { clearVaultDataKey, hasVaultDataKey } from '../shared/crypto/vault-key-store';
import { loadSettings } from '../shared/storage';

export const VAULT_AUTOLOCK_ALARM = 'pg-vault-autolock';

export async function clearVaultAutoLock(): Promise<void> {
  await chrome.alarms.clear(VAULT_AUTOLOCK_ALARM);
}

export async function scheduleVaultAutoLock(minutes: number): Promise<void> {
  await clearVaultAutoLock();
  if (minutes > 0) {
    await chrome.alarms.create(VAULT_AUTOLOCK_ALARM, { delayInMinutes: minutes });
  }
}

/** Reschedule from the effective settings, including managed policy. */
export async function scheduleVaultAutoLockFromSettings(): Promise<void> {
  const settings = await loadSettings();
  await scheduleVaultAutoLock(settings.vaultAutoLockMinutes);
}

/**
 * Reset the timer if a vault key is present. Call on unlock, save, export, and
 * explicit reveal. Doing nothing while locked keeps a stale alarm from being
 * created.
 */
export async function touchVaultAutoLock(): Promise<void> {
  if (!(await hasVaultDataKey())) return;
  await scheduleVaultAutoLockFromSettings();
}

/** Alarm handler: clear the session key and record a metadata-only event. */
export async function handleVaultAutoLockAlarm(): Promise<void> {
  await clearVaultDataKey();
  await clearVaultAutoLock();
  try {
    await appendConfiguredAuditEvent({
      type: 'vault.locked',
      severity: 'info',
      source: 'background',
      reasonCode: 'idle-timeout',
    });
  } catch {
    // Audit is best-effort; the lock itself must not depend on it.
  }
}
