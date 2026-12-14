/**
 * Per-entity minimum scores for NER spans, derived from the OpenPII threshold
 * sweep (docs/status/gateway-ner-quality.md): raising the global score helps
 * negative examples but DATE collapses above 0.5, while LOCATION precision
 * keeps improving up to 0.8. Only LOCATION is therefore raised; everything
 * else keeps the engine's own confidence filter.
 */
import type { PiiSpan } from '../../src/shared/message-types';

export const NER_ENTITY_MIN_SCORE: Readonly<Record<string, number>> = { LOCATION: 0.8 };

/** Drops NER spans below their per-entity threshold. Regex spans always pass. */
export function applyNerEntityThresholds(
  spans: PiiSpan[],
  thresholds: Readonly<Record<string, number>> = NER_ENTITY_MIN_SCORE
): PiiSpan[] {
  return spans.filter(
    (span) => span.source !== 'ner' || span.score >= (thresholds[span.entity_type] ?? 0)
  );
}
