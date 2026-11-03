import {
  DEBUG_SCENARIOS,
  buildDebugSystemCheckResult,
  debugScenarioSettingsPatch,
  type DebugSystemCheckScenario,
} from '../../src/options/debug-scenarios';
import type { SystemCheckResult } from '../../src/shared/protocol/system-check';

const SCENARIOS = Object.keys(DEBUG_SCENARIOS) as DebugSystemCheckScenario[];
const NOW = 1_700_000_000_000;

function previousWithRuntimeState(
  runtimeState: SystemCheckResult['runtimeState'],
): SystemCheckResult {
  return { ...buildDebugSystemCheckResult('ok-enabled', null, NOW - 1), runtimeState };
}

describe('debug system-check scenarios', () => {
  test('covers exactly the eight documented scenarios', () => {
    expect(SCENARIOS.sort()).toEqual(
      [
        'ok-enabled',
        'warning-enabled',
        'unknown-enabled',
        'critical-auto-disabled',
        'critical-override',
        'cpu-fallback',
        'load-failure',
        'user-off',
      ].sort(),
    );
  });

  test.each([
    ['ok-enabled', { localAiState: 'enabled', nerProvider: 'transformers', criticalModal: 'none' }],
    [
      'warning-enabled',
      { localAiState: 'enabled', nerProvider: 'transformers', criticalModal: 'none' },
    ],
    [
      'unknown-enabled',
      { localAiState: 'enabled', nerProvider: 'transformers', criticalModal: 'none' },
    ],
    [
      'critical-auto-disabled',
      { localAiState: 'off-low-memory-auto', nerProvider: 'off', criticalModal: 'pending' },
    ],
    [
      'critical-override',
      {
        localAiState: 'enabled-low-memory-override',
        nerProvider: 'transformers',
        criticalModal: 'dismissed',
      },
    ],
    [
      'cpu-fallback',
      { localAiState: 'enabled', nerProvider: 'transformers', criticalModal: 'none' },
    ],
    [
      'load-failure',
      { localAiState: 'off-load-failure', nerProvider: 'off', criticalModal: 'none' },
    ],
    ['user-off', { localAiState: 'off-user-choice', nerProvider: 'off', criticalModal: 'none' }],
  ] as const)('%s keeps the check result and provider toggle in sync', (scenario, expected) => {
    const result = buildDebugSystemCheckResult(scenario, null, NOW);

    expect(result.localAiState).toBe(expected.localAiState);
    expect(result.criticalModal).toBe(expected.criticalModal);
    expect(result.checkedAt).toBe(NOW);
    expect(debugScenarioSettingsPatch(scenario)).toEqual({ nerProvider: expected.nerProvider });
  });

  test('uses the scenario hardware signals for the compatibility decision', () => {
    const ok = buildDebugSystemCheckResult('ok-enabled', null, NOW);
    const critical = buildDebugSystemCheckResult('critical-auto-disabled', null, NOW);
    const cpuOnly = buildDebugSystemCheckResult('cpu-fallback', null, NOW);
    const unknown = buildDebugSystemCheckResult('unknown-enabled', null, NOW);

    expect(ok.browserMemoryGb).toBe(32);
    expect(ok.webGpu).toBe('available');
    expect(critical.browserMemoryGb).toBe(2);
    expect(cpuOnly.webGpu).toBe('unavailable');
    expect(unknown.webGpu).toBe('unknown');
    expect(unknown.browserMemoryGb).toBeUndefined();
  });

  test('only the override scenario records a low-memory override', () => {
    for (const scenario of SCENARIOS) {
      expect(buildDebugSystemCheckResult(scenario, null, NOW).lowMemoryOverride).toBe(
        scenario === 'critical-override',
      );
    }
  });

  test('only the load-failure scenario carries a failure stamped at the check time', () => {
    const failure = buildDebugSystemCheckResult('load-failure', null, NOW);

    expect(failure.runtimeState).toBe('failed');
    expect(failure.loadFailure).toEqual({ message: 'Debug-injected load failure', at: NOW });
    for (const scenario of SCENARIOS.filter((id) => id !== 'load-failure')) {
      const result = buildDebugSystemCheckResult(scenario, previousWithRuntimeState('ready'), NOW);
      expect(result.loadFailure).toBeUndefined();
      expect(result.runtimeState).toBe('ready');
    }
  });
});
