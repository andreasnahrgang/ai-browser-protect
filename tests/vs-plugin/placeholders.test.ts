import type { PiiSpan } from '../../src/shared/message-types';
import { placeholderAt } from '../../vs-plugin/src/placeholders';

function span(text: string, entityType: PiiSpan['entity_type'], start: number): PiiSpan {
  return {
    start,
    end: start + text.length,
    entity_type: entityType,
    score: 0.9,
    text,
    source: 'regex',
  };
}

const SPANS: PiiSpan[] = [
  span('max.mustermann@example.com', 'EMAIL', 8),
  span('DE89 3704 0044 0532 0130 00', 'IBAN', 40),
  span('max.mustermann@example.com', 'EMAIL', 90),
  span('erika@example.com', 'EMAIL', 130),
];

describe('quick-fix placeholders', () => {
  test('numbers findings per type in document order', () => {
    expect(placeholderAt(SPANS, 0)).toBe('[EMAIL_1]');
    expect(placeholderAt(SPANS, 1)).toBe('[IBAN_1]');
    expect(placeholderAt(SPANS, 3)).toBe('[EMAIL_2]');
  });

  test('the same value always yields the same placeholder', () => {
    expect(placeholderAt(SPANS, 2)).toBe(placeholderAt(SPANS, 0));
  });

  test('the result is deterministic across repeated calls', () => {
    for (let run = 0; run < 3; run++) {
      expect(SPANS.map((_span, index) => placeholderAt(SPANS, index))).toEqual([
        '[EMAIL_1]',
        '[IBAN_1]',
        '[EMAIL_1]',
        '[EMAIL_2]',
      ]);
    }
  });

  test('an unknown index yields no placeholder', () => {
    expect(placeholderAt(SPANS, 4)).toBeUndefined();
    expect(placeholderAt([], 0)).toBeUndefined();
  });
});
