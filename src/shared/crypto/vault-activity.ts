/**
 * Best-effort activity signal for the vault idle auto-lock.
 *
 * A saved replacement, an export, or an explicit reveal is vault activity.
 * Sends are throttled so rapid UI actions do not flood the service worker.
 */

const MIN_INTERVAL_MS = 15_000;
let lastSentAt = 0;

export async function touchVaultActivity(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
  const now = Date.now();
  if (now - lastSentAt < MIN_INTERVAL_MS) return;
  lastSentAt = now;
  try {
    await chrome.runtime.sendMessage({ type: 'VAULT_ACTIVITY' });
  } catch {
    // A sleeping service worker or a reloaded extension must not affect the
    // vault operation that triggered the touch.
    lastSentAt = 0;
  }
}

/** Test-only reset for the module-level throttle. */
export function resetVaultActivityThrottleForTests(): void {
  lastSentAt = 0;
}
