import type { EntityType } from '../protocol/entity-types';
import { loadFeedbackLog } from '../persistence/storage';

/** Bounds the combined threshold may reach after a feedback adjustment. */
const MIN_THRESHOLD = 0.1;
const MAX_THRESHOLD = 0.99;

/**
 * Feedback-driven confidence adjustments, keyed by the taxonomy.
 *
 * Partial because only entity types the user has corrected get an entry; a
 * mistyped key is a compile error rather than an adjustment that silently
 * never applies.
 */
export type AdaptiveThresholdAdjustments = Partial<Record<EntityType, number>>;

/**
 * Per-entity confidence adjustments learned from the feedback log.
 *
 * When users frequently dismiss a particular entity type (false positives),
 * the threshold for that type rises; when users frequently add missed
 * entities, it falls. This is a correction on top of the sensitivity
 * resolver's threshold, not a threshold of its own — see
 * {@link applyAdaptiveAdjustment}. Values are in [-0.2, 0.2].
 */
export async function computeAdaptiveThresholdAdjustments(): Promise<AdaptiveThresholdAdjustments> {
  const log = await loadFeedbackLog();
  const adjustments: AdaptiveThresholdAdjustments = {};

  // Count corrections per entity type
  const dismissals = new Map<EntityType, number>();
  const total = new Map<EntityType, number>();

  const count = (counts: Map<EntityType, number>, type: EntityType): void => {
    counts.set(type, (counts.get(type) ?? 0) + 1);
  };

  for (const entry of log) {
    if (entry.detectedType && entry.correctedType === 'NOT_PII') {
      // False positive dismissed by user
      count(dismissals, entry.detectedType);
      count(total, entry.detectedType);
    } else if (!entry.detectedType && entry.correctedType !== 'NOT_PII') {
      // Missed entity added by user
      count(total, entry.correctedType);
    }
  }

  // More dismissals → higher threshold (stricter); more additions → lower.
  for (const [type, correctionCount] of total) {
    const dismissRate = (dismissals.get(type) ?? 0) / correctionCount;
    // Shift the threshold up to 0.2 in either direction based on feedback
    adjustments[type] = (dismissRate - 0.5) * 0.4;
  }

  return adjustments;
}

/**
 * Apply one feedback adjustment to the sensitivity resolver's threshold for
 * that entity type. The resolver owns the slider → threshold mapping; feedback
 * only nudges its result, so the two never disagree about what the slider means.
 */
export function applyAdaptiveAdjustment(base: number, adjustment: number | undefined): number {
  return Math.max(MIN_THRESHOLD, Math.min(MAX_THRESHOLD, base + (adjustment ?? 0)));
}
