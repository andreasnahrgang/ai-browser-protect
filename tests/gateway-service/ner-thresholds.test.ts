import type { PiiSpan } from '../../src/shared/message-types';
import {
  NER_ENTITY_MIN_SCORE,
  applyNerEntityThresholds,
} from '../../gateway-service/src/ner-thresholds';

function span(overrides: Partial<PiiSpan>): PiiSpan {
  return {
    entity_type: 'LOCATION',
    start: 0,
    end: 1,
    text: 'x',
    score: 1,
    source: 'ner',
    ...overrides,
  };
}

describe('applyNerEntityThresholds', () => {
  test('drops low-confidence LOCATION but keeps high-confidence LOCATION', () => {
    const spans = [
      span({ entity_type: 'LOCATION', score: 0.79 }),
      span({ entity_type: 'LOCATION', score: 0.8 }),
    ];
    expect(applyNerEntityThresholds(spans)).toHaveLength(1);
    expect(applyNerEntityThresholds(spans)[0].score).toBe(0.8);
  });

  test('leaves other NER types untouched', () => {
    const spans = [
      span({ entity_type: 'DATE', score: 0.5 }),
      span({ entity_type: 'PERSON', score: 0.51 }),
    ];
    expect(applyNerEntityThresholds(spans)).toEqual(spans);
  });

  test('never drops regex spans, whatever their score', () => {
    const spans = [span({ entity_type: 'LOCATION', score: 0.1, source: 'regex' })];
    expect(applyNerEntityThresholds(spans)).toEqual(spans);
  });

  test('accepts a custom threshold map', () => {
    const spans = [span({ entity_type: 'PERSON', score: 0.6 })];
    expect(applyNerEntityThresholds(spans, { PERSON: 0.7 })).toHaveLength(0);
    expect(applyNerEntityThresholds(spans, NER_ENTITY_MIN_SCORE)).toHaveLength(1);
  });
});
