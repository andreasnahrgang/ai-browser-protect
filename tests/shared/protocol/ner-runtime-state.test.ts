import { NER_RUNTIME_STATES } from '../../../src/shared/protocol/ner-runtime-state';
import {
  SYSTEM_CHECK_RUNTIME_STATES,
  isSystemCheckRuntimeState,
} from '../../../src/shared/protocol/system-check';

describe('NER runtime state vocabulary', () => {
  test('pins the states a Local AI runtime can persist', () => {
    expect(NER_RUNTIME_STATES).toEqual(['idle', 'unavailable', 'loading', 'ready', 'failed']);
  });

  test('every state is distinct so inclusion checks cannot alias two states', () => {
    expect(new Set(NER_RUNTIME_STATES).size).toBe(NER_RUNTIME_STATES.length);
  });

  test('system-check states extend the NER vocabulary by exactly the two extras', () => {
    expect(SYSTEM_CHECK_RUNTIME_STATES).toEqual([...NER_RUNTIME_STATES, 'unknown', 'not-loaded']);
    for (const state of NER_RUNTIME_STATES) {
      expect(isSystemCheckRuntimeState(state)).toBe(true);
    }
    expect(isSystemCheckRuntimeState('bogus')).toBe(false);
  });
});
