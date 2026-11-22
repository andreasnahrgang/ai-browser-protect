import {
  normalizeCompanySecretsStatus,
  type CompanySecretsStatus,
} from '../../shared/company-secrets/status';
import { COMPANY_SECRET_STORAGE_KEYS } from '../../shared/protocol/company-secrets';
import { createLogger } from '../../shared/logging';

const logger = createLogger('PG:background');

/**
 * The local Company Secrets status.
 *
 * The record is content-free (pack identity, counts, rejection reasons), so
 * persisting it keeps the popup and options page useful after the worker is
 * suspended. Memory is the authority while the worker runs; the storage copy
 * is restored on worker start and rewritten on every accepted update.
 *
 * `null` means "no sync has completed", which is deliberately distinct from a
 * status that says the host is missing.
 */
let current: CompanySecretsStatus | null = null;

function storageAvailable(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

/** Best-effort persistence; a failed write only costs the next worker start. */
function persist(status: CompanySecretsStatus | null): void {
  if (!storageAvailable()) return;
  const work =
    status === null
      ? chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.STATUS)
      : chrome.storage.local.set({ [COMPANY_SECRET_STORAGE_KEYS.STATUS]: status });
  void work.catch((error) => logger.warn('Persisting company secrets status failed:', error));
}

/** The last accepted status, or null before the first sync. */
export function getCompanySecretsStatus(): CompanySecretsStatus | null {
  return current;
}

/**
 * Replace the status only when it is complete. A malformed record is ignored
 * so a bad read cannot replace a known-good status with a partial one.
 */
export function setCompanySecretsStatus(value: unknown): boolean {
  const normalized = normalizeCompanySecretsStatus(value);
  if (!normalized) return false;
  current = normalized;
  persist(normalized);
  return true;
}

/** Forget the status, e.g. when the feature is disabled or the worker resets. */
export function resetCompanySecretsStatus(): void {
  current = null;
  persist(null);
}

/**
 * Restore the persisted status into memory. A malformed stored record is
 * discarded rather than surfaced; the next sync will write a fresh one.
 */
export async function restoreCompanySecretsStatus(): Promise<CompanySecretsStatus | null> {
  if (current) return current;
  if (!storageAvailable()) return null;
  try {
    const result = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.STATUS);
    const normalized = normalizeCompanySecretsStatus(result[COMPANY_SECRET_STORAGE_KEYS.STATUS]);
    if (normalized) current = normalized;
    return current;
  } catch (error) {
    logger.warn('Reading company secrets status failed:', error);
    return current;
  }
}

/** The in-memory status, or the persisted one when the worker just woke. */
export async function readCompanySecretsStatus(): Promise<CompanySecretsStatus | null> {
  return current ?? (await restoreCompanySecretsStatus());
}
