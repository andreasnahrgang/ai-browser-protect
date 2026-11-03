import type { CancelDecision } from '../../shared/protocol/settings-types';

/** Ports the post-overlay cancel outcome needs from the paste slot owner. */
export interface ExplicitCancelOutcomeDeps {
  insertText(text: string): void;
  /** Release the paste slot held by the dropped review. */
  discardPendingPaste(): void;
}

export type ExplicitCancelOutcome = 'pasted-original' | 'discarded';

/**
 * Apply what the user chose when cancelling the review overlay: paste the
 * original, or drop it and free the slot so later pastes are not blocked
 * behind a finished review.
 *
 * Both entry points — the scanning-indicator cancel and the review overlay —
 * call this, so changing what a cancel means happens in one place.
 */
export function applyExplicitCancelOutcome(
  decision: CancelDecision,
  originalText: string,
  deps: ExplicitCancelOutcomeDeps,
): ExplicitCancelOutcome {
  if (decision === 'paste-original') {
    deps.insertText(originalText);
    return 'pasted-original';
  }

  deps.discardPendingPaste();
  return 'discarded';
}
