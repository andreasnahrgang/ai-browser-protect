import type { NerProviderMode, Settings } from '../shared/protocol/settings-types';

import type {
  LocalAiProtectionState,
  PassiveSystemSignals,
} from '../shared/protocol/system-compatibility-policy';
import { buildSystemCheckResult } from '../shared/persistence/system-check-storage';
import type { LoadFailure, SystemCheckResult } from '../shared/protocol/system-check';

export type DebugSystemCheckScenario =
  | 'ok-enabled'
  | 'warning-enabled'
  | 'unknown-enabled'
  | 'critical-auto-disabled'
  | 'critical-override'
  | 'cpu-fallback'
  | 'load-failure'
  | 'user-off';

export interface DebugScenarioSpec {
  signals: PassiveSystemSignals;
  localAiState: LocalAiProtectionState;
  /** Settings the scenario implies, so the UI's provider toggle matches the fake result. */
  nerProvider: NerProviderMode;
  criticalModal?: SystemCheckResult['criticalModal'];
  lowMemoryOverride?: boolean;
  runtimeState?: SystemCheckResult['runtimeState'];
  loadFailureMessage?: string;
}

/**
 * Single source for the debug fixtures: `buildSystemCheckResult` and
 * `debugScenarioSettingsPatch` both read this table, so a scenario cannot
 * describe one state in the hardware banner and another in the provider toggle.
 */
export const DEBUG_SCENARIOS: Record<DebugSystemCheckScenario, DebugScenarioSpec> = {
  'ok-enabled': {
    signals: { browserMemoryGb: 32, webGpu: 'available' },
    localAiState: 'enabled',
    nerProvider: 'transformers',
  },
  'warning-enabled': {
    signals: { browserMemoryGb: 4, webGpu: 'available' },
    localAiState: 'enabled',
    nerProvider: 'transformers',
  },
  'unknown-enabled': {
    signals: { webGpu: 'unknown' },
    localAiState: 'enabled',
    nerProvider: 'transformers',
  },
  'critical-auto-disabled': {
    signals: { browserMemoryGb: 2, webGpu: 'available' },
    localAiState: 'off-low-memory-auto',
    nerProvider: 'off',
    criticalModal: 'pending',
  },
  'critical-override': {
    signals: { browserMemoryGb: 2, webGpu: 'available' },
    localAiState: 'enabled-low-memory-override',
    nerProvider: 'transformers',
    criticalModal: 'dismissed',
    lowMemoryOverride: true,
  },
  'cpu-fallback': {
    signals: { browserMemoryGb: 32, webGpu: 'unavailable' },
    localAiState: 'enabled',
    nerProvider: 'transformers',
  },
  'load-failure': {
    signals: { browserMemoryGb: 32, webGpu: 'available' },
    localAiState: 'off-load-failure',
    nerProvider: 'off',
    runtimeState: 'failed',
    loadFailureMessage: 'Debug-injected load failure',
  },
  'user-off': {
    signals: { browserMemoryGb: 32, webGpu: 'available' },
    localAiState: 'off-user-choice',
    nerProvider: 'off',
  },
};

/**
 * Build the fixture for one scenario, layered over a fresh decision for its
 * signals so tier/recommendation/notes stay consistent with the real policy.
 */
export function buildDebugSystemCheckResult(
  scenario: DebugSystemCheckScenario,
  previous: SystemCheckResult | null,
  now = Date.now(),
): SystemCheckResult {
  const spec = DEBUG_SCENARIOS[scenario];
  const loadFailure: LoadFailure | undefined = spec.loadFailureMessage
    ? { message: spec.loadFailureMessage, at: now }
    : undefined;
  return {
    ...buildSystemCheckResult(spec.signals, previous, now),
    localAiState: spec.localAiState,
    criticalModal: spec.criticalModal ?? 'none',
    lowMemoryOverride: spec.lowMemoryOverride ?? false,
    recommendationDeclinedAt: undefined,
    runtimeState: spec.runtimeState ?? previous?.runtimeState ?? 'not-loaded',
    loadFailure,
  };
}

export function debugScenarioSettingsPatch(scenario: DebugSystemCheckScenario): Partial<Settings> {
  return { nerProvider: DEBUG_SCENARIOS[scenario].nerProvider };
}
