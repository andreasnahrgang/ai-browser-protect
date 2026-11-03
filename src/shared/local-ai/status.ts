import type {
  NerRunFailure,
  NerStatus,
  SystemCompatibilityStatus,
} from '../protocol/message-types';
import type { Settings } from '../protocol/settings-types';

/**
 * Degraded Local AI states, named once so the two surfaces that display
 * them — the page status chip and the popup's resource summary — cannot
 * drift into disagreeing about what holds.
 *
 * The chip and the popup intentionally differ in two ways that stay local
 * to each surface:
 * - priority order after the shared prefix (load failure, low-memory
 *   protection, override, pattern-only): the popup reports a CPU fallback
 *   before the memory-tier wording, because the fallback is the actionable
 *   fact; the chip reports the tier first and the CPU fallback last, so a
 *   user is warned about compatibility before the slower-detection note;
 * - copy (the chip is terse; the popup interpolates the measured memory).
 *
 * What they must share is the classification itself: the predicate for
 * each state below is written once, in `degradedStateFlags`, and each
 * consumer picks from the resulting flag set in its own order.
 */
export type DegradedState =
  | 'model-failed'
  | 'low-memory-protection'
  | 'enabled-despite-low-memory'
  | 'pattern-only'
  | 'running-on-cpu'
  | 'low-memory-warning'
  | 'unknown-memory';

export type DegradedStateFlags = Record<DegradedState, boolean>;

/**
 * Evaluate every degraded-state predicate for the given inputs. Returns all
 * states that hold; consumers select the one to display in their own
 * priority order.
 *
 * `settings` is optional: the chip classifies from runtime status alone.
 * When it is supplied, an off NER provider counts as `pattern-only` as
 * well, matching the popup's off-state check.
 */
export function degradedStateFlags(
  settings: Settings | null | undefined,
  status: SystemCompatibilityStatus | null | undefined,
  nerStatus: NerStatus | null | undefined,
): DegradedStateFlags {
  const localAiState = status?.localAiState;
  return {
    'model-failed': localAiState === 'off-load-failure',

    // Raw condition for the auto-disabled state. The chip additionally
    // requires a critical tier and suppresses the reason while the one-time
    // critical modal is pending (both checked at pick time); the popup
    // surfaces it unconditionally.
    'low-memory-protection': localAiState === 'off-low-memory-auto',

    'enabled-despite-low-memory': localAiState === 'enabled-low-memory-override',

    'pattern-only': settings
      ? settings.nerProvider === 'off' || localAiState === 'off-user-choice'
      : localAiState === 'off-user-choice',

    'running-on-cpu':
      nerStatus?.device === 'wasm' &&
      nerStatus.state === 'ready' &&
      // Restricted to a plainly enabled state: an overridden or off state
      // must not show this. The popup reaches its CPU branch only after
      // those return first, so this restriction is a no-op for it.
      localAiState === 'enabled',

    'low-memory-warning': status?.tier === 'warning',
    'unknown-memory': status?.tier === 'unknown',
  };
}

/** "4 GB" / "unavailable" — shared by both surfaces' memory-related copy. */
export function memoryWording(status: SystemCompatibilityStatus | null | undefined): string {
  return typeof status?.browserMemoryGb === 'number'
    ? `${status.browserMemoryGb} GB`
    : 'unavailable';
}

/**
 * One-line notice for a detection run where Local AI did not contribute.
 * Shared so the paste indicator and the review overlay name the same failure.
 */
export function nerFailureNote(failure: NerRunFailure): string {
  return failure.state === 'unavailable'
    ? 'Local AI unavailable — pattern detection only'
    : 'Local AI failed — pattern detection only';
}
