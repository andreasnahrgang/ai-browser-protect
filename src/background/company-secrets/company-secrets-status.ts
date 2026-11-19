import {
  normalizeCompanySecretsStatus,
  type CompanySecretsStatus,
} from '../../shared/company-secrets/status';

/**
 * The worker-lifetime status record. Persistence lands with the popup/options
 * surface; until then the type and the transition seam live here so the sync
 * and the UI read one owner instead of inventing their own shape.
 *
 * `null` means "no sync has completed in this worker", which is deliberately
 * distinct from a status that says the host is missing.
 */
let current: CompanySecretsStatus | null = null;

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
  return true;
}

/** Forget the status, e.g. when the feature is disabled or the worker resets. */
export function resetCompanySecretsStatus(): void {
  current = null;
}
