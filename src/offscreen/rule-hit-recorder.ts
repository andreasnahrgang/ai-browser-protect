/**
 * Offscreen rule-hit recorder.
 *
 * Counts are keyed by rule ID and persisted under `pg_rule_hits`. They contain
 * no matched text, patterns, prompts, or user identifiers.
 */

import type { PiiSpan } from '../shared/message-types';
import {
  RULE_HITS_STORAGE_KEY,
  parseRuleHits,
  recordRuleHits,
  type RuleHitCounters,
} from '../shared/rule-diagnostics';

let counters: RuleHitCounters = { counts: {}, updatedAt: 0 };
let loadPromise: Promise<void> | null = null;

async function ensureLoaded(): Promise<void> {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const stored = await chrome.storage.local.get(RULE_HITS_STORAGE_KEY);
        counters = parseRuleHits(stored[RULE_HITS_STORAGE_KEY]);
      } catch {
        counters = { counts: {}, updatedAt: 0 };
      }
    })();
  }
  await loadPromise;
}

export async function recordHitsFromSpans(spans: PiiSpan[]): Promise<void> {
  const ruleIds = spans
    .map((span) => span.rule_id)
    .filter((id): id is string => typeof id === 'string');
  if (ruleIds.length === 0) return;

  await ensureLoaded();
  counters = recordRuleHits(counters, ruleIds);
  try {
    await chrome.storage.local.set({ [RULE_HITS_STORAGE_KEY]: counters });
  } catch {
    // Diagnostics must never break detection.
  }
}

export async function getRuleHits(): Promise<RuleHitCounters> {
  await ensureLoaded();
  return counters;
}

export function resetRuleHitRecorderForTests(): void {
  counters = { counts: {}, updatedAt: 0 };
  loadPromise = null;
}
