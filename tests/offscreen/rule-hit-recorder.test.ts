import {
  getRuleHits,
  recordHitsFromSpans,
  resetRuleHitRecorderForTests,
} from '../../src/offscreen/rule-hit-recorder';
import { RULE_HITS_STORAGE_KEY } from '../../src/shared/rule-diagnostics';
import type { PiiSpan } from '../../src/shared/message-types';

function span(ruleId?: string): PiiSpan {
  return {
    start: 0,
    end: 3,
    entity_type: 'PROJECT_CODE',
    score: 0.99,
    text: 'PRJ',
    source: 'regex',
    ...(ruleId ? { rule_id: ruleId } : {}),
  };
}

describe('offscreen rule hit recorder', () => {
  beforeEach(() => {
    resetRuleHitRecorderForTests();
    jest.clearAllMocks();
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({});
    (chrome.storage.local.set as jest.Mock).mockResolvedValue(undefined);
  });

  test('counts spans by rule ID and persists metadata only', async () => {
    await recordHitsFromSpans([span('a'), span('a'), span('b'), span()]);

    const hits = await getRuleHits();
    expect(hits.counts).toEqual({ a: 2, b: 1 });
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      [RULE_HITS_STORAGE_KEY]: expect.objectContaining({ counts: { a: 2, b: 1 } }),
    });
    expect(JSON.stringify(hits)).not.toContain('PRJ');
  });

  test('continues from stored counters after an offscreen restart', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({
      [RULE_HITS_STORAGE_KEY]: { counts: { a: 5 }, updatedAt: 1 },
    });

    await recordHitsFromSpans([span('a')]);

    expect((await getRuleHits()).counts).toEqual({ a: 6 });
  });

  test('ignores spans without a rule ID and storage failures', async () => {
    (chrome.storage.local.set as jest.Mock).mockRejectedValue(new Error('full'));
    await recordHitsFromSpans([span()]);
    expect((await getRuleHits()).counts).toEqual({});
  });
});
