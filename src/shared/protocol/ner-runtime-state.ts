/**
 * Privacy Guardrail — NER runtime state vocabulary
 *
 * Leaf module: no imports. The persisted system-check record needs the state
 * union without pulling in `message-types.ts` (which imports the record back
 * through its type surface), so the vocabulary lives here and consumers import
 * it from this module.
 */

export const NER_RUNTIME_STATES = ['idle', 'unavailable', 'loading', 'ready', 'failed'] as const;
export type NerRuntimeState = (typeof NER_RUNTIME_STATES)[number];

/**
 * The runtime states that mean Local AI did not contribute to a run, as
 * opposed to the transitional states (`idle`, `loading`) or `ready`.
 *
 * Kept beside the full vocabulary so the run-failure payload and every status
 * comparison agree on what counts as a failure.
 */
export const NER_FAILURE_STATES = [
  'failed',
  'unavailable',
] as const satisfies readonly NerRuntimeState[];
export type NerFailureState = (typeof NER_FAILURE_STATES)[number];

export function isNerFailureState(state: unknown): state is NerFailureState {
  return typeof state === 'string' && (NER_FAILURE_STATES as readonly string[]).includes(state);
}
