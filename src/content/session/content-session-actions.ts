/**
 * Privacy Guardrail — Content Session Actions
 *
 * The review overlay's side actions, kept free of page and chrome wiring the
 * same way `content-session-decisions.ts` keeps the confirm path: the
 * allowlist add with rollback, and feedback logging plus adaptive-threshold
 * recompute. What an explicit cancel does with the paste slot belongs to the
 * paste-slot owner — `interception/explicit-cancel-outcome.ts`.
 */

import {
  allowlistConflictMessage,
  appendAllowlistEntry,
} from '../../shared/detection/list-conflicts';
import type { AdaptiveThresholdAdjustments } from '../../shared/detection/feedback';
import type { FeedbackEntry, Settings } from '../../shared/protocol/settings-types';
import type { StatusRead } from '../../shared/protocol/status-read';
import { errorMessage } from '../../shared/protocol/error-message';
import { ACTION_INDICATOR_MS } from '../constants';

import { createDebugLogger, createLogger, fireAndForget } from '../../shared/logging';

const logger = createLogger('PG:content');

// --- Allowlist ---

/** Ports the allowlist action needs from the live session. */
export interface AllowlistActionDeps {
  getSettings(): Settings;
  applySettings(next: Settings): void;
  persistAllowlist(allowlist: Settings['allowlist']): Promise<StatusRead<void>>;
  showIndicator(text: string, durationMs: number): void;
}

/**
 * Undo an optimistic allowlist entry once its write fails.
 *
 * Settings are re-read rather than reused: the failed save may have taken
 * long enough for a storage event to apply an unrelated change.
 */
function rollbackAllowlist(
  deps: AllowlistActionDeps,
  previousAllowlist: Settings['allowlist'],
  reason: string,
): void {
  deps.applySettings({ ...deps.getSettings(), allowlist: previousAllowlist });
  deps.showIndicator(`\u26A0 Could not save allowlist entry: ${reason}`, ACTION_INDICATOR_MS);
}

/**
 * Add one reviewed value to the allowlist.
 *
 * The settings record is applied optimistically so the next paste on this
 * page already honours the entry, then rolled back if the background rejects
 * the write — the options page and every other context only ever see the
 * persisted copy.
 */
export function addTextToAllowlist(text: string, deps: AllowlistActionDeps): void {
  const settings = deps.getSettings();
  const result = appendAllowlistEntry(settings, text, 'detection');
  if (result.status === 'conflict') {
    deps.showIndicator(`\u26A0 ${allowlistConflictMessage(result.conflict)}`, ACTION_INDICATOR_MS);
    return;
  }
  if (result.status === 'empty') return;

  const previousAllowlist = settings.allowlist;
  deps.applySettings({ ...settings, allowlist: result.allowlist });
  void fireAndForget(
    deps.persistAllowlist(result.allowlist).then(
      (saved) => {
        if (!saved.ok) rollbackAllowlist(deps, previousAllowlist, saved.error);
      },
      (error) => {
        rollbackAllowlist(deps, previousAllowlist, errorMessage(error));
        throw error;
      },
    ),
    'allowlist persistence',
    logger,
  );
}

// --- Feedback ---

/** Ports the feedback action needs from the live session. */
export interface FeedbackActionDeps {
  getSettings(): Pick<Settings, 'debug'>;
  logFeedback(entry: FeedbackEntry): Promise<void>;
  computeAdaptiveThresholdAdjustments(): Promise<AdaptiveThresholdAdjustments>;
  setAdaptiveAdjustments(adjustments: AdaptiveThresholdAdjustments): void;
}

/**
 * File one review's feedback and recompute the adaptive adjustments from the
 * updated log. Neither write blocks the overlay, and neither failure should
 * surface to the user.
 */
export function recordReviewFeedback(entry: FeedbackEntry, deps: FeedbackActionDeps): void {
  const logged = deps.logFeedback(entry);
  void fireAndForget(logged, 'feedback logging', logger);
  void fireAndForget(
    logged
      // The log failure is already reported above; recomputing from the
      // unchanged log is still correct and must not double-report it.
      .catch(() => undefined)
      .then(() => deps.computeAdaptiveThresholdAdjustments())
      .then((adjustments) => {
        deps.setAdaptiveAdjustments(adjustments);
      }),
    'adaptive threshold recompute',
    logger,
  );

  // Never log the feedback text itself: it is the original PII the user just
  // confirmed. The type and length are enough to correlate a debug session
  // with the stored record.
  createDebugLogger('PG:content', () => deps.getSettings().debug).debug(
    'Feedback logged:',
    entry.correctedType,
    `${entry.text.length} chars`,
  );
}
