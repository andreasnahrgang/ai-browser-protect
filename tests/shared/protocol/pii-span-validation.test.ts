import { describePiiSpanProblem } from '../../../src/shared/protocol/pii-span-validation';
import type { PiiSpan } from '../../../src/shared/protocol/message-types';

function validSpan(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    start: 0,
    end: 4,
    entity_type: 'EMAIL',
    score: 0.98,
    text: 'a@b',
    source: 'regex',
    ...overrides,
  };
}

describe('describePiiSpanProblem', () => {
  test('accepts a complete span', () => {
    expect(describePiiSpanProblem(validSpan())).toBeNull();
  });

  test('accepts the optional pipeline fields when they carry their declared types', () => {
    const span: PiiSpan = {
      ...validSpan(),
      inCodeBlock: true,
      nerRawLabel: 'PERSON',
      replacement: 'ANON_PROJECT_CODE_ABC_1234',
      display_label: 'Project code',
      severity: 'high',
    } as PiiSpan;
    expect(describePiiSpanProblem(span)).toBeNull();
  });

  test('rejects values that are not objects', () => {
    for (const value of [null, undefined, 'span', 7]) {
      expect(describePiiSpanProblem(value)).toBe('span is not an object');
    }
  });

  test('rejects a start that is not a non-negative integer', () => {
    expect(describePiiSpanProblem(validSpan({ start: -1 }))).toBe(
      'start is not a non-negative integer (-1)',
    );
    expect(describePiiSpanProblem(validSpan({ start: 1.5 }))).toBe(
      'start is not a non-negative integer (1.5)',
    );
  });

  test('rejects an end that is not a non-negative integer', () => {
    expect(describePiiSpanProblem(validSpan({ end: '4' }))).toBe(
      'end is not a non-negative integer ("4")',
    );
  });

  test('rejects offsets that are not ordered', () => {
    expect(describePiiSpanProblem(validSpan({ start: 4, end: 4 }))).toBe(
      'offsets are not ordered (start 4 >= end 4)',
    );
  });

  test('rejects an unknown entity type', () => {
    expect(describePiiSpanProblem(validSpan({ entity_type: 'SECRET' }))).toBe(
      'unknown entity_type ("SECRET")',
    );
  });

  test('rejects a score outside the unit interval', () => {
    for (const score of [-0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY, '0.5']) {
      expect(describePiiSpanProblem(validSpan({ score }))).toBe(
        `score is not a finite number in [0, 1] (${JSON.stringify(score)})`,
      );
    }
  });

  test('accepts the inclusive score bounds', () => {
    expect(describePiiSpanProblem(validSpan({ score: 0 }))).toBeNull();
    expect(describePiiSpanProblem(validSpan({ score: 1 }))).toBeNull();
  });

  test('rejects non-string text', () => {
    expect(describePiiSpanProblem(validSpan({ text: 5 }))).toBe('text is not a string');
  });

  test('rejects an unknown source', () => {
    expect(describePiiSpanProblem(validSpan({ source: 'heuristic' }))).toBe(
      'unknown source ("heuristic")',
    );
  });

  test('rejects optional fields that are present with the wrong type', () => {
    expect(describePiiSpanProblem(validSpan({ inCodeBlock: 'yes' }))).toBe(
      'inCodeBlock is present but not a boolean',
    );
    expect(describePiiSpanProblem(validSpan({ nerRawLabel: 9 }))).toBe(
      'nerRawLabel is present but not a string',
    );
    expect(describePiiSpanProblem(validSpan({ replacement: 9 }))).toBe(
      'replacement is present but not a string of at most 1000 characters',
    );
    expect(describePiiSpanProblem(validSpan({ replacement: 'x'.repeat(1001) }))).toBe(
      'replacement is present but not a string of at most 1000 characters',
    );
    expect(describePiiSpanProblem(validSpan({ display_label: 'x'.repeat(81) }))).toBe(
      'display_label is present but not a string of at most 80 characters',
    );
    expect(describePiiSpanProblem(validSpan({ severity: 'critical' }))).toBe(
      'severity is present but not high, medium, or low',
    );
  });
});
