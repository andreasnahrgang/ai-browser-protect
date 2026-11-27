import { buildRuleTestMatches } from '../../src/shared/rule-test-console';
import type { PiiSpan } from '../../src/shared/message-types';

function span(overrides: Partial<PiiSpan> = {}): PiiSpan {
  return {
    start: 0,
    end: 7,
    entity_type: 'PROJECT_CODE',
    score: 0.99,
    text: 'PRJ-ABC',
    source: 'regex',
    ...overrides,
  };
}

describe('rule test console', () => {
  test('builds display rows with labels and placeholders', () => {
    const text = 'PRJ-ABC and EMP-123456';
    const matches = buildRuleTestMatches([
      span({ start: 0, end: 7 }),
      span({
        start: 12,
        end: 22,
        entity_type: 'CUSTOM_SECRET',
        custom_entity_type: 'EMPLOYEE_ID',
        rule_id: '550e8400-e29b-41d4-a716-446655440000',
      }),
    ], text);

    expect(matches).toEqual([
      expect.objectContaining({
        entityType: 'PROJECT_CODE',
        label: 'PROJECT_CODE',
        placeholder: '[PROJECT_CODE_1]',
        matchedText: 'PRJ-ABC',
        ruleId: null,
      }),
      expect.objectContaining({
        entityType: 'CUSTOM_SECRET',
        label: 'EMPLOYEE_ID',
        placeholder: '[EMPLOYEE_ID_1]',
        matchedText: 'EMP-123456',
        ruleId: '550e8400-e29b-41d4-a716-446655440000',
      }),
    ]);
  });

  test('counts placeholders per label and caps the result', () => {
    const text = 'aaaaaaaaaa';
    const spans = [span({ start: 0, end: 1 }), span({ start: 1, end: 2 }), span({ start: 2, end: 3 })];
    expect(buildRuleTestMatches(spans, text).map((m) => m.placeholder)).toEqual([
      '[PROJECT_CODE_1]',
      '[PROJECT_CODE_2]',
      '[PROJECT_CODE_3]',
    ]);
    expect(buildRuleTestMatches(spans, text, 2)).toHaveLength(2);
  });
});
