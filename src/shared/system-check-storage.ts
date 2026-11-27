import {
  normalizeSystemCheckResult,
  type SystemCheckResult,
} from './system-check-result';

export const SYSTEM_CHECK_STORAGE_KEY = 'pg_system_check';

export async function loadSystemCheckResult(): Promise<SystemCheckResult | null> {
  const result = await chrome.storage.local.get(SYSTEM_CHECK_STORAGE_KEY);
  return normalizeSystemCheckResult(result[SYSTEM_CHECK_STORAGE_KEY]);
}

export async function saveSystemCheckResult(result: SystemCheckResult): Promise<void> {
  await chrome.storage.local.set({ [SYSTEM_CHECK_STORAGE_KEY]: normalizeSystemCheckResult(result) ?? result });
}

export async function markCriticalModalDismissed(): Promise<SystemCheckResult | null> {
  const current = await loadSystemCheckResult();
  if (!current) return null;
  const next: SystemCheckResult = { ...current, criticalModal: 'dismissed' };
  await saveSystemCheckResult(next);
  return next;
}

export async function recordLowMemoryOverride(): Promise<SystemCheckResult | null> {
  const current = await loadSystemCheckResult();
  if (!current) return null;
  const next: SystemCheckResult = {
    ...current,
    localAiState: 'enabled-low-memory-override',
    lowMemoryOverride: true,
    loadFailure: undefined,
  };
  await saveSystemCheckResult(next);
  return next;
}

export async function recordLocalAiEnabled(): Promise<SystemCheckResult | null> {
  const current = await loadSystemCheckResult();
  if (!current) return null;
  const next: SystemCheckResult = {
    ...current,
    localAiState: 'enabled',
    loadFailure: undefined,
  };
  await saveSystemCheckResult(next);
  return next;
}

export async function recordRuntimeState(
  runtimeState: SystemCheckResult['runtimeState'],
): Promise<SystemCheckResult | null> {
  const current = await loadSystemCheckResult();
  if (!current) return null;
  if (current.runtimeState === runtimeState) return current;
  const next: SystemCheckResult = { ...current, runtimeState };
  await saveSystemCheckResult(next);
  return next;
}

export async function recordLowMemoryAutoDisable(result: SystemCheckResult): Promise<SystemCheckResult> {
  const next: SystemCheckResult = {
    ...result,
    localAiState: 'off-low-memory-auto',
    criticalModal: 'pending',
    lowMemoryOverride: false,
    recommendationDeclinedAt: undefined,
  };
  await saveSystemCheckResult(next);
  return next;
}

export async function recordUserLocalAiOff(result: SystemCheckResult): Promise<SystemCheckResult> {
  const next: SystemCheckResult = {
    ...result,
    localAiState: 'off-user-choice',
  };
  await saveSystemCheckResult(next);
  return next;
}

export async function recordRecommendationDeclined(now = Date.now()): Promise<SystemCheckResult | null> {
  const current = await loadSystemCheckResult();
  if (!current) return null;
  const next: SystemCheckResult = { ...current, recommendationDeclinedAt: now };
  await saveSystemCheckResult(next);
  return next;
}

export async function recordLoadFailure(message: string, now = Date.now()): Promise<SystemCheckResult | null> {
  const current = await loadSystemCheckResult();
  if (!current) return null;
  const next: SystemCheckResult = {
    ...current,
    localAiState: 'off-load-failure',
    runtimeState: 'failed',
    loadFailure: { message, at: now },
  };
  await saveSystemCheckResult(next);
  return next;
}

export * from './system-check-result';
