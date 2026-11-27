import type { Settings } from '../shared/message-types';
import { buildSystemCheckResult, type SystemCheckResult } from '../shared/system-check-storage';

export type DebugSystemCheckScenario =
  | 'ok-enabled'
  | 'warning-enabled'
  | 'unknown-enabled'
  | 'critical-auto-disabled'
  | 'critical-override'
  | 'cpu-fallback'
  | 'load-failure'
  | 'user-off';

export function buildDebugSystemCheckResult(
  scenario: DebugSystemCheckScenario,
  previous: SystemCheckResult | null,
): SystemCheckResult {
  const now = Date.now();
  switch (scenario) {
    case 'ok-enabled':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, now, previous),
        localAiState: 'enabled',
        runtimeState: previous?.runtimeState ?? 'not-loaded',
        criticalModal: 'none',
        lowMemoryOverride: false,
        recommendationDeclinedAt: undefined,
        loadFailure: undefined,
      };
    case 'warning-enabled':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 4, webGpu: 'available' }, now, previous),
        localAiState: 'enabled',
        criticalModal: 'none',
        lowMemoryOverride: false,
        recommendationDeclinedAt: undefined,
        loadFailure: undefined,
      };
    case 'unknown-enabled':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: undefined, webGpu: 'unknown' }, now, previous),
        localAiState: 'enabled',
        criticalModal: 'none',
        lowMemoryOverride: false,
        recommendationDeclinedAt: undefined,
        loadFailure: undefined,
      };
    case 'critical-auto-disabled':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, now, previous),
        localAiState: 'off-low-memory-auto',
        criticalModal: 'pending',
        lowMemoryOverride: false,
        loadFailure: undefined,
      };
    case 'critical-override':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, now, previous),
        localAiState: 'enabled-low-memory-override',
        criticalModal: 'dismissed',
        lowMemoryOverride: true,
        loadFailure: undefined,
      };
    case 'cpu-fallback':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'unavailable' }, now, previous),
        localAiState: 'enabled',
        criticalModal: 'none',
        lowMemoryOverride: false,
        loadFailure: undefined,
      };
    case 'load-failure':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, now, previous),
        localAiState: 'off-load-failure',
        runtimeState: 'failed',
        criticalModal: 'none',
        lowMemoryOverride: false,
        loadFailure: { message: 'Debug-injected load failure', at: now },
      };
    case 'user-off':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, now, previous),
        localAiState: 'off-user-choice',
        criticalModal: 'none',
        lowMemoryOverride: false,
        loadFailure: undefined,
      };
  }
}

export function debugScenarioSettingsPatch(scenario: DebugSystemCheckScenario): Partial<Settings> | null {
  switch (scenario) {
    case 'critical-auto-disabled':
    case 'load-failure':
    case 'user-off':
      return { nerProvider: 'off' };
    case 'ok-enabled':
    case 'warning-enabled':
    case 'unknown-enabled':
    case 'critical-override':
    case 'cpu-fallback':
      return { nerProvider: 'transformers' };
    default:
      return null;
  }
}
