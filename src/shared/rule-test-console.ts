/**
 * Local rule test-console result builder.
 *
 * The sample text and matches stay in the extension. The builder only turns
 * detection spans into display rows; it never persists or transmits them.
 */

import type { PiiSpan } from './message-types';
import { effectiveEntityLabel } from './custom-entity-types';
import { placeholder } from './constants';
import { byteOffsetToStringIndex } from './text-offsets';

export const RULE_TEST_MAX_MATCHES = 200;

export interface RuleTestMatch {
  start: number;
  end: number;
  entityType: string;
  label: string;
  ruleId: string | null;
  score: number;
  placeholder: string;
  matchedText: string;
}

export function buildRuleTestMatches(
  spans: readonly PiiSpan[],
  text: string,
  maxMatches = RULE_TEST_MAX_MATCHES,
): RuleTestMatch[] {
  const counters: Record<string, number> = {};
  const matches: RuleTestMatch[] = [];

  for (const span of spans) {
    if (matches.length >= maxMatches) break;
    const label = effectiveEntityLabel(span);
    counters[label] = (counters[label] ?? 0) + 1;
    const start = byteOffsetToStringIndex(text, span.start);
    const end = byteOffsetToStringIndex(text, span.end);
    matches.push({
      start: span.start,
      end: span.end,
      entityType: span.entity_type,
      label,
      ruleId: span.rule_id ?? null,
      score: span.score,
      placeholder: placeholder(label, counters[label]),
      matchedText: text.slice(start, end),
    });
  }
  return matches;
}
