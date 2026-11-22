/**
 * The local, content-free status of the Company Secrets layer.
 *
 * This is the shape the popup and options page render and the background
 * persists. It carries identities and counts only: pack metadata, rule
 * counts, rejection reasons, and sync timing. It never carries pasted text,
 * prompts, responses, matched values, or user identifiers.
 */

import type { CompanySecretsSignatureState } from '../protocol/company-secrets';

export type { CompanySecretsSignatureState };

export type CompanySecretsHostState = 'reachable' | 'not-installed' | 'error';
export type CompanySecretsSource = 'native' | 'cache' | 'none';

export interface CompanySecretsRejectedRule {
  /** Zero-based index in the submitted rule array. */
  index: number;
  pattern: string;
  reason: string;
}

export interface CompanySecretsStatus {
  hostState: CompanySecretsHostState;
  source: CompanySecretsSource;
  packId: string | null;
  packVersion: string | null;
  signatureState: CompanySecretsSignatureState;
  activeRuleCount: number;
  rejectedRules: CompanySecretsRejectedRule[];
  lastSyncAt: number | null;
  lastError: string | null;
  /** Structured host code (e.g. `PACK_SIGNATURE_INVALID`), when one was reported. */
  lastErrorCode: string | null;
  cacheAgeHours: number | null;
}

const HOST_STATES: readonly CompanySecretsHostState[] = ['reachable', 'not-installed', 'error'];
const SOURCES: readonly CompanySecretsSource[] = ['native', 'cache', 'none'];
const SIGNATURE_STATES: readonly CompanySecretsSignatureState[] = [
  'verified',
  'unsigned-legacy',
  'invalid',
  'unknown',
];

const MAX_REJECTED_RULES = 1000;
const MAX_ERROR_LENGTH = 500;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown, maxLength: number): value is string | null {
  return value === null || (typeof value === 'string' && value.length <= maxLength);
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function normalizeRejectedRule(value: unknown): CompanySecretsRejectedRule | null {
  if (!isRecord(value)) return null;
  const { index, pattern, reason } = value;
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return null;
  if (typeof pattern !== 'string' || pattern.length > 512) return null;
  if (typeof reason !== 'string' || reason.length > 200) return null;
  return { index, pattern, reason };
}

/**
 * Validate a persisted or received status. `null` means "not a status"; the
 * caller keeps its previous record rather than rendering a partial one.
 */
export function normalizeCompanySecretsStatus(value: unknown): CompanySecretsStatus | null {
  if (!isRecord(value)) return null;
  const {
    hostState,
    source,
    packId,
    packVersion,
    signatureState,
    activeRuleCount,
    rejectedRules,
    lastSyncAt,
    lastError,
    lastErrorCode,
    cacheAgeHours,
  } = value;

  if (!HOST_STATES.includes(hostState as CompanySecretsHostState)) return null;
  if (!SOURCES.includes(source as CompanySecretsSource)) return null;
  if (!SIGNATURE_STATES.includes(signatureState as CompanySecretsSignatureState)) return null;
  if (!isNullableString(packId, 200)) return null;
  if (!isNullableString(packVersion, 64)) return null;
  if (
    typeof activeRuleCount !== 'number' ||
    !Number.isInteger(activeRuleCount) ||
    activeRuleCount < 0 ||
    activeRuleCount > MAX_REJECTED_RULES
  ) {
    return null;
  }
  if (!Array.isArray(rejectedRules) || rejectedRules.length > MAX_REJECTED_RULES) return null;
  const normalizedRejected: CompanySecretsRejectedRule[] = [];
  for (const entry of rejectedRules) {
    const normalized = normalizeRejectedRule(entry);
    if (!normalized) return null;
    normalizedRejected.push(normalized);
  }
  let normalizedLastSync: number | null = null;
  if (lastSyncAt !== null) {
    if (!isNonNegativeNumber(lastSyncAt)) return null;
    normalizedLastSync = lastSyncAt;
  }
  if (!isNullableString(lastError, MAX_ERROR_LENGTH)) return null;
  if (!isNullableString(lastErrorCode, 64)) return null;
  let normalizedCacheAge: number | null = null;
  if (cacheAgeHours !== null) {
    if (!isNonNegativeNumber(cacheAgeHours)) return null;
    normalizedCacheAge = cacheAgeHours;
  }

  return {
    hostState: hostState as CompanySecretsHostState,
    source: source as CompanySecretsSource,
    packId,
    packVersion,
    signatureState: signatureState as CompanySecretsSignatureState,
    activeRuleCount,
    rejectedRules: normalizedRejected,
    lastSyncAt: normalizedLastSync,
    lastError,
    lastErrorCode,
    cacheAgeHours: normalizedCacheAge,
  };
}

/** Whether `value` is a complete, renderable status. */
export function isCompanySecretsStatus(value: unknown): value is CompanySecretsStatus {
  return normalizeCompanySecretsStatus(value) !== null;
}
