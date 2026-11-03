import {
  SYSTEM_COMPATIBILITY_POLICY_VERSION,
  decideSystemCompatibility,
  isLocalAiProtectionState,
  isWebGpuAvailability,
  type PassiveSystemSignals,
} from '../protocol/system-compatibility-policy';
import {
  isLoadFailure,
  isSystemCheckCriticalModal,
  isSystemCheckRuntimeState,
  type LoadFailure,
  type SystemCheckResult,
} from '../protocol/system-check';
import { mutateKey } from './mutation-chain';

export const SYSTEM_CHECK_STORAGE_KEY = 'pg_system_check';
export const SYSTEM_CHECK_SCHEMA_VERSION = 1;

/**
 * Rebuild a result from fresh signals, carrying forward state from `previous`.
 * The clock is last so a caller that only wants to layer over a previous result
 * does not have to fabricate a timestamp.
 */
export function buildSystemCheckResult(
  signals: PassiveSystemSignals,
  previous?: SystemCheckResult | null,
  now = Date.now(),
): SystemCheckResult {
  const decision = decideSystemCompatibility(signals);
  return {
    schemaVersion: SYSTEM_CHECK_SCHEMA_VERSION,
    policyVersion: decision.policyVersion,
    checkedAt: now,
    browserMemoryGb: signals.browserMemoryGb,
    webGpu: signals.webGpu,
    tier: decision.tier,
    recommendation: decision.recommendation,
    notes: decision.notes,
    localAiState: previous?.localAiState ?? 'enabled',
    runtimeState: previous?.runtimeState ?? 'not-loaded',
    criticalModal: previous?.criticalModal ?? 'none',
    lowMemoryOverride: previous?.lowMemoryOverride ?? false,
    recommendationDeclinedAt: previous?.recommendationDeclinedAt,
    loadFailure: previous?.loadFailure,
  };
}

function isValidPolicyVersion(value: unknown): value is number {
  return typeof value === 'number' && value >= 1 && value <= SYSTEM_COMPATIBILITY_POLICY_VERSION;
}

function normalizeLoadFailure(value: unknown): LoadFailure | undefined {
  return isLoadFailure(value) ? { message: value.message, at: value.at } : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

export function normalizeSystemCheckResult(raw: unknown): SystemCheckResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<SystemCheckResult>;
  if (candidate.schemaVersion !== SYSTEM_CHECK_SCHEMA_VERSION) return null;
  if (!isValidPolicyVersion(candidate.policyVersion)) return null;
  if (!isWebGpuAvailability(candidate.webGpu)) return null;

  // The fields `buildSystemCheckResult` would carry over from a previous result
  // are all re-derived from `candidate` below, so passing one here would only
  // launder a partially validated object.
  const rebuilt = buildSystemCheckResult(
    {
      browserMemoryGb: optionalNumber(candidate.browserMemoryGb),
      webGpu: candidate.webGpu,
    },
    null,
    optionalNumber(candidate.checkedAt) ?? Date.now(),
  );

  return {
    ...rebuilt,
    localAiState: isLocalAiProtectionState(candidate.localAiState)
      ? candidate.localAiState
      : 'enabled',
    runtimeState: isSystemCheckRuntimeState(candidate.runtimeState)
      ? candidate.runtimeState
      : 'not-loaded',
    criticalModal: isSystemCheckCriticalModal(candidate.criticalModal)
      ? candidate.criticalModal
      : 'none',
    lowMemoryOverride: candidate.lowMemoryOverride === true,
    recommendationDeclinedAt: optionalNumber(candidate.recommendationDeclinedAt),
    loadFailure: normalizeLoadFailure(candidate.loadFailure),
  };
}

/**
 * Read the stored system-check record, or null when none has been written.
 *
 * Throws when the storage read rejects: the write path uses this as its merge
 * base, and an empty substitute would overwrite the stored record.
 */
export async function loadSystemCheckResult(): Promise<SystemCheckResult | null> {
  const result = await chrome.storage.local.get(SYSTEM_CHECK_STORAGE_KEY);
  return normalizeSystemCheckResult(result[SYSTEM_CHECK_STORAGE_KEY]);
}

/**
 * Unlocked write used inside a {@link mutateKey} section. Callers that are not
 * already inside one go through {@link saveSystemCheckResult}; nesting the
 * locked version inside the chain would queue behind the section and never run.
 */
async function writeSystemCheckResult(result: SystemCheckResult): Promise<void> {
  await chrome.storage.local.set({
    [SYSTEM_CHECK_STORAGE_KEY]: normalizeSystemCheckResult(result) ?? result,
  });
}

export function saveSystemCheckResult(result: SystemCheckResult): Promise<void> {
  return mutateKey(SYSTEM_CHECK_STORAGE_KEY, () => writeSystemCheckResult(result));
}

export function clearSystemCheckResult(): Promise<void> {
  return mutateKey(SYSTEM_CHECK_STORAGE_KEY, async () => {
    await chrome.storage.local.remove(SYSTEM_CHECK_STORAGE_KEY);
  });
}

/**
 * Read-modify-write the stored record on the shared per-key chain, so a
 * mutator never overwrites a write another module issued just before it.
 * Returning the current object unchanged skips the write.
 */
function mutateSystemCheckResult(
  mutate: (current: SystemCheckResult) => SystemCheckResult,
): Promise<SystemCheckResult | null> {
  return mutateKey(SYSTEM_CHECK_STORAGE_KEY, async () => {
    const current = await loadSystemCheckResult();
    if (!current) return null;
    const next = mutate(current);
    if (next !== current) await writeSystemCheckResult(next);
    return next;
  });
}

export function markCriticalModalDismissed(): Promise<SystemCheckResult | null> {
  return mutateSystemCheckResult((current) => ({ ...current, criticalModal: 'dismissed' }));
}

export function recordLowMemoryOverride(): Promise<SystemCheckResult | null> {
  return mutateSystemCheckResult((current) => ({
    ...current,
    localAiState: 'enabled-low-memory-override',
    lowMemoryOverride: true,
    loadFailure: undefined,
  }));
}

export function recordLocalAiEnabled(): Promise<SystemCheckResult | null> {
  return mutateSystemCheckResult((current) => ({
    ...current,
    localAiState: 'enabled',
    loadFailure: undefined,
  }));
}

export function recordRuntimeState(
  runtimeState: SystemCheckResult['runtimeState'],
): Promise<SystemCheckResult | null> {
  return mutateSystemCheckResult((current) =>
    current.runtimeState === runtimeState ? current : { ...current, runtimeState },
  );
}

export function recordLowMemoryAutoDisable(): Promise<SystemCheckResult | null> {
  return mutateSystemCheckResult((current) => ({
    ...current,
    localAiState: 'off-low-memory-auto',
    criticalModal: 'pending',
    lowMemoryOverride: false,
    recommendationDeclinedAt: undefined,
  }));
}

export function recordUserLocalAiOff(): Promise<SystemCheckResult | null> {
  return mutateSystemCheckResult((current) => ({ ...current, localAiState: 'off-user-choice' }));
}

export function recordRecommendationDeclined(now = Date.now()): Promise<SystemCheckResult | null> {
  return mutateSystemCheckResult((current) => ({ ...current, recommendationDeclinedAt: now }));
}

export function recordLoadFailure(
  message: string,
  now = Date.now(),
): Promise<SystemCheckResult | null> {
  return mutateSystemCheckResult((current) => ({
    ...current,
    localAiState: 'off-load-failure',
    runtimeState: 'failed',
    loadFailure: { message, at: now },
  }));
}
