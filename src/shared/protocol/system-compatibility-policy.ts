/** Browser-reported memory tier (see `classifyBrowserMemory`). */
export const BROWSER_MEMORY_TIERS = ['critical', 'warning', 'ok', 'unknown'] as const;
export type BrowserMemoryTier = (typeof BROWSER_MEMORY_TIERS)[number];

/** Passive WebGPU probe result. */
export const WEB_GPU_AVAILABILITIES = ['available', 'unavailable', 'unknown'] as const;
export type WebGpuAvailability = (typeof WEB_GPU_AVAILABILITIES)[number];

/** Why Local AI is currently on or off. */
export const LOCAL_AI_PROTECTION_STATES = [
  'enabled',
  'off-user-choice',
  'off-low-memory-auto',
  'off-load-failure',
  'enabled-low-memory-override',
] as const;
export type LocalAiProtectionState = (typeof LOCAL_AI_PROTECTION_STATES)[number];

/** What the system check advises when it finds a resource concern. */
export const LOCAL_AI_RECOMMENDATIONS = ['auto-disable-local-ai', 'warn', 'none'] as const;
export type LocalAiRecommendation = (typeof LOCAL_AI_RECOMMENDATIONS)[number];

export function isBrowserMemoryTier(value: unknown): value is BrowserMemoryTier {
  return (BROWSER_MEMORY_TIERS as readonly unknown[]).includes(value);
}

export function isWebGpuAvailability(value: unknown): value is WebGpuAvailability {
  return (WEB_GPU_AVAILABILITIES as readonly unknown[]).includes(value);
}

export function isLocalAiProtectionState(value: unknown): value is LocalAiProtectionState {
  return (LOCAL_AI_PROTECTION_STATES as readonly unknown[]).includes(value);
}

/**
 * Whether Local AI is allowed to run in this state.
 *
 * Stated as the enabled states rather than the `off-*` reasons, so a new off
 * reason defaults to "not runnable" here instead of silently opting in.
 */
export function isLocalAiEnabled(state: LocalAiProtectionState | undefined): boolean {
  return state === 'enabled' || state === 'enabled-low-memory-override';
}

export function isLocalAiRecommendation(value: unknown): value is LocalAiRecommendation {
  return (LOCAL_AI_RECOMMENDATIONS as readonly unknown[]).includes(value);
}

export const SYSTEM_COMPATIBILITY_POLICY_VERSION = 2;
export const CRITICAL_BROWSER_MEMORY_GB = 2;
export const WARNING_BROWSER_MEMORY_GB = 4;

export interface PassiveSystemSignals {
  /** Approximate browser-reported memory in GB (navigator.deviceMemory). */
  browserMemoryGb?: number;
  webGpu: WebGpuAvailability;
}

export interface SystemCompatibilityDecision {
  policyVersion: number;
  tier: BrowserMemoryTier;
  recommendation: LocalAiRecommendation;
  notes: string[];
}

export function classifyBrowserMemory(browserMemoryGb?: number): BrowserMemoryTier {
  if (
    typeof browserMemoryGb !== 'number' ||
    !Number.isFinite(browserMemoryGb) ||
    browserMemoryGb <= 0
  ) {
    return 'unknown';
  }
  if (browserMemoryGb <= CRITICAL_BROWSER_MEMORY_GB) return 'critical';
  if (browserMemoryGb <= WARNING_BROWSER_MEMORY_GB) return 'warning';
  return 'ok';
}

export function decideSystemCompatibility(
  signals: PassiveSystemSignals,
): SystemCompatibilityDecision {
  const tier = classifyBrowserMemory(signals.browserMemoryGb);
  const notes: string[] = [];

  if (tier === 'critical') {
    notes.push(
      'Browser-reported memory is 2 GB or less. Local AI detection may exhaust resources on this system.',
    );
  } else if (tier === 'warning') {
    notes.push(
      'Browser-reported memory is greater than 2 GB and up to 4 GB. Local AI detection may be resource-intensive.',
    );
  } else if (tier === 'unknown') {
    notes.push(
      'Browser-reported memory is unavailable, so compatibility could not be fully assessed.',
    );
  } else {
    notes.push('Browser-reported memory is above 4 GB. No resource concern is known.');
  }

  if (signals.webGpu === 'unavailable') {
    notes.push(
      'Passive WebGPU availability was not detected; Local AI may use slower CPU/WASM execution if loaded.',
    );
  } else if (signals.webGpu === 'unknown') {
    notes.push('Passive WebGPU availability could not be determined.');
  }

  return {
    policyVersion: SYSTEM_COMPATIBILITY_POLICY_VERSION,
    tier,
    recommendation: tier === 'critical' ? 'auto-disable-local-ai' : tier === 'ok' ? 'none' : 'warn',
    notes,
  };
}
