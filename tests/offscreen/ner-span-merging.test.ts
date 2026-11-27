import { mergeOverlappingNerSpans, shiftSpanToOriginalText } from '../../src/offscreen/ner-provider';
import type { EntityType, PiiSpan } from '../../src/shared/message-types';

function span(
  start: number,
  end: number,
  entity_type: EntityType,
  score = 0.9
): PiiSpan {
  return { start, end, entity_type, score, text: `${start}-${end}`, source: 'ner' };
}

function shape(spans: PiiSpan[]): [number, number, EntityType, number][] {
  return spans.map((s) => [s.start, s.end, s.entity_type, s.score]);
}

describe('mergeOverlappingNerSpans — tie-breaks', () => {
  test.each<{
    name: string;
    first: PiiSpan;
    second: PiiSpan;
    expected: [number, number, EntityType, number];
  }>([
    {
      name: 'higher score wins',
      first: span(10, 20, 'PERSON', 0.5),
      second: span(10, 20, 'PERSON', 0.91),
      expected: [10, 20, 'PERSON', 0.91],
    },
    {
      name: 'longer span wins at equal score',
      first: span(10, 20, 'PERSON', 0.9),
      second: span(10, 25, 'PERSON', 0.9),
      expected: [10, 25, 'PERSON', 0.9],
    },
    {
      name: 'earlier start wins at equal score and length',
      first: span(10, 20, 'PERSON', 0.9),
      second: span(5, 15, 'PERSON', 0.9),
      expected: [5, 15, 'PERSON', 0.9],
    },
    {
      // Same start already implies different lengths, so the longer one wins.
      name: 'longer span wins when both start at the same offset',
      first: span(10, 20, 'PERSON', 0.9),
      second: span(10, 18, 'PERSON', 0.9),
      expected: [10, 20, 'PERSON', 0.9],
    },
    {
      name: 'identical spans collapse to the first',
      first: span(10, 20, 'PERSON', 0.9),
      second: span(10, 20, 'PERSON', 0.9),
      expected: [10, 20, 'PERSON', 0.9],
    },
  ])('$name', ({ first, second, expected }) => {
    expect(shape(mergeOverlappingNerSpans([first, second]))).toEqual([expected]);
  });

  test('keeps touching same-type spans, which do not overlap', () => {
    expect(shape(mergeOverlappingNerSpans([span(0, 5, 'PERSON'), span(5, 10, 'PERSON')]))).toEqual([
      [0, 5, 'PERSON', 0.9],
      [5, 10, 'PERSON', 0.9],
    ]);
  });

  test('keeps overlapping spans of different entity types', () => {
    expect(shape(mergeOverlappingNerSpans([span(0, 10, 'PERSON'), span(5, 15, 'EMAIL')]))).toEqual([
      [0, 10, 'PERSON', 0.9],
      [5, 15, 'EMAIL', 0.9],
    ]);
  });

  test('does not chain merge away a later span that clears the winner', () => {
    expect(
      shape(
        mergeOverlappingNerSpans([
          span(0, 10, 'PERSON'),
          span(5, 15, 'PERSON'),
          span(12, 20, 'PERSON'),
        ])
      )
    ).toEqual([
      [0, 10, 'PERSON', 0.9],
      [12, 20, 'PERSON', 0.9],
    ]);
  });

  test('returns the merged set sorted by start then end', () => {
    expect(
      shape(mergeOverlappingNerSpans([span(20, 30, 'EMAIL'), span(0, 10, 'PERSON')]))
    ).toEqual([
      [0, 10, 'PERSON', 0.9],
      [20, 30, 'EMAIL', 0.9],
    ]);
  });
});

describe('shiftSpanToOriginalText', () => {
  test('adds the chunk start byte to both offsets and leaves other fields alone', () => {
    const chunkSpan = span(2, 7, 'PERSON', 0.75);
    expect(shiftSpanToOriginalText(chunkSpan, { startByte: 100 })).toEqual({
      ...chunkSpan,
      start: 102,
      end: 107,
    });
  });
});
