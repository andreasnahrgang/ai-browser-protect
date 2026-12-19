import {
  applyAllowlist,
  applyAllowlistToText,
  applyBlocklist,
  computeAdaptiveThresholds,
} from '../../src/shared/feedback';
import type {
  AllowlistEntry,
  BlocklistEntry,
  FeedbackEntry,
  PiiSpan,
} from '../../src/shared/message-types';

function span(
  text: string,
  start: number,
  end: number,
  entity_type: PiiSpan['entity_type'] = 'PERSON',
  score = 0.9,
): PiiSpan {
  return { start, end, entity_type, score, text, source: 'ner' };
}

function spanOf(
  text: string,
  needle: string,
  occurrence = 0,
  entity_type: PiiSpan['entity_type'] = 'PERSON',
): PiiSpan {
  let index = -1;
  for (let i = 0; i <= occurrence; i += 1) {
    index = text.indexOf(needle, index + 1);
  }
  const start = Buffer.byteLength(text.slice(0, index), 'utf8');
  const end = start + Buffer.byteLength(needle, 'utf8');
  return span(needle, start, end, entity_type);
}

function allowEntry(pattern: string): AllowlistEntry {
  return { pattern, scope: 'any', addedAt: 0, source: 'manual' };
}

function blockEntry(pattern: string, scope: BlocklistEntry['scope'] = 'any'): BlocklistEntry {
  return { pattern, scope, addedAt: 0, source: 'manual' };
}

function feedback(overrides: Partial<FeedbackEntry>): FeedbackEntry {
  return {
    text: 'sample',
    detectedType: null,
    correctedType: 'NOT_PII',
    context: '',
    timestamp: 0,
    ...overrides,
  };
}

function mockFeedbackLog(entries: FeedbackEntry[]): void {
  (chrome.storage.local.get as jest.Mock).mockResolvedValue({ pg_feedback: entries });
}

beforeEach(() => {
  jest.clearAllMocks();
  (chrome.storage.local.get as jest.Mock).mockResolvedValue({});
});

describe('computeAdaptiveThresholds', () => {
  // Characterizes the adaptive formula: (dismissRate - 0.5) * 0.4, clamped to 0.1..0.99.
  test('returns an empty map for an empty feedback log', async () => {
    await expect(computeAdaptiveThresholds(0.5)).resolves.toEqual({});
  });

  test('raises threshold for dismissals and lowers it for additions', async () => {
    mockFeedbackLog([
      feedback({ detectedType: 'PERSON', correctedType: 'NOT_PII' }),
      feedback({ detectedType: 'EMAIL', correctedType: 'EMAIL' }), // ignored: neither dismissal nor addition
      feedback({ detectedType: null, correctedType: 'EMAIL' }),
    ]);

    const thresholds = await computeAdaptiveThresholds(0.5);

    expect(Object.keys(thresholds).sort()).toEqual(['EMAIL', 'PERSON']);
    expect(thresholds.PERSON).toBeCloseTo(0.7, 12);
    expect(thresholds.EMAIL).toBeCloseTo(0.3, 12);
  });

  test('uses dismissRate over total corrections for the same type', async () => {
    mockFeedbackLog([
      feedback({ detectedType: 'PERSON', correctedType: 'NOT_PII' }),
      feedback({ detectedType: 'PERSON', correctedType: 'NOT_PII' }),
      feedback({ detectedType: 'PERSON', correctedType: 'NOT_PII' }),
      feedback({ detectedType: null, correctedType: 'PERSON' }),
    ]);

    const thresholds = await computeAdaptiveThresholds(0.5);

    // dismissRate = 3/4 → adjustment = 0.25 * 0.4 = 0.1
    expect(thresholds.PERSON).toBeCloseTo(0.6, 12);
  });

  test('leaves threshold unchanged at a 50/50 dismissal/addition split', async () => {
    mockFeedbackLog([
      feedback({ detectedType: 'SSN', correctedType: 'NOT_PII' }),
      feedback({ detectedType: null, correctedType: 'SSN' }),
    ]);

    await expect(computeAdaptiveThresholds(0.5)).resolves.toEqual({ SSN: 0.5 });
  });

  test('ignores entries that are neither dismissals nor additions', async () => {
    mockFeedbackLog([
      feedback({ detectedType: null, correctedType: 'NOT_PII' }),
      feedback({ detectedType: 'PERSON', correctedType: 'EMAIL' }),
    ]);

    await expect(computeAdaptiveThresholds(0.5)).resolves.toEqual({});
  });

  test('clamps thresholds to the 0.1..0.99 range', async () => {
    mockFeedbackLog([
      feedback({ detectedType: 'PERSON', correctedType: 'NOT_PII' }),
      feedback({ detectedType: null, correctedType: 'PHONE' }),
    ]);

    const high = await computeAdaptiveThresholds(0.95);
    expect(high.PERSON).toBe(0.99);
    expect(high.PHONE).toBeCloseTo(0.75, 12);

    const low = await computeAdaptiveThresholds(0.05);
    expect(low.PERSON).toBeCloseTo(0.25, 12);
    expect(low.PHONE).toBe(0.1);
  });
});

describe('applyAllowlist', () => {
  test('returns the input span array unchanged when the allowlist is empty', () => {
    const input = [span('Alice', 0, 5)];
    expect(applyAllowlist(input, [])).toBe(input);
  });

  test('filters only spans matched in full (case-insensitive), never partial matches', () => {
    const input = [
      span('Project Bluebird', 0, 16),
      span('Project Bluebird Extra', 17, 39),
      span('ACME-1', 40, 46),
      span('Other', 47, 52),
    ];

    const output = applyAllowlist(input, [allowEntry('project bluebird')]);

    expect(output.map((s) => s.text)).toEqual(['Project Bluebird Extra', 'ACME-1', 'Other']);
  });

  test('supports * wildcards in allowlist patterns', () => {
    const input = [span('ACME-1', 0, 6), span('acme-2025', 7, 16), span('ACME', 17, 21)];

    const output = applyAllowlist(input, [allowEntry('acme-*')]);

    expect(output.map((s) => s.text)).toEqual(['ACME']);
  });

  test('keeps all spans when no allowlist entry matches the span text', () => {
    const input = [span('Alice', 0, 5), span('Bob', 6, 9)];

    expect(applyAllowlist(input, [allowEntry('Carol')])).toEqual(input);
  });
});

describe('applyAllowlistToText', () => {
  test('returns the input spans unchanged when allowlist or spans are empty', () => {
    const input = [span('John', 0, 4)];

    expect(applyAllowlistToText('John Doe', input, [])).toBe(input);
    expect(applyAllowlistToText('John Doe', [], [allowEntry('John')])).toEqual([]);
  });

  test('removes spans covered by an allowlisted phrase in the text', () => {
    const text = 'John Doe wrote about Jane Roe';
    const input = [
      spanOf(text, 'John'),
      spanOf(text, 'Doe'),
      spanOf(text, 'Jane'),
      spanOf(text, 'Roe'),
    ];

    const output = applyAllowlistToText(text, input, [allowEntry('John Doe')]);

    expect(output.map((s) => s.text)).toEqual(['Jane', 'Roe']);
  });

  test('flattens multiple allowlist entries into allowed ranges', () => {
    const text = 'John Doe wrote about Jane Roe';
    const input = [
      spanOf(text, 'John'),
      spanOf(text, 'Doe'),
      spanOf(text, 'Jane'),
      spanOf(text, 'Roe'),
    ];

    const output = applyAllowlistToText(text, input, [
      allowEntry('John Doe'),
      allowEntry('Jane Roe'),
    ]);

    expect(output).toEqual([]);
  });

  test('converts string match indices to UTF-8 byte offsets before comparing spans', () => {
    const text = 'Müller GmbH ist hier';
    const initial = [
      spanOf(text, 'Müller'),
      spanOf(text, 'GmbH'),
      spanOf(text, 'hier'),
    ];

    const output = applyAllowlistToText(text, initial, [allowEntry('Müller GmbH')]);

    expect(output.map((s) => s.text)).toEqual(['hier']);
    expect(output[0].start).toBe(Buffer.byteLength('Müller GmbH ist ', 'utf8'));
  });

  test('keeps spans that only partially overlap an allowlisted range', () => {
    const text = 'Say John Doe now';
    const input = [
      spanOf(text, 'Say John'),
      spanOf(text, 'Doe now'),
    ];

    const output = applyAllowlistToText(text, input, [allowEntry('John Doe')]);

    expect(output.map((s) => s.text)).toEqual(['Say John', 'Doe now']);
  });

  test('falls back to span-text allowlist matching when the pattern is absent from the text', () => {
    const text = 'Hello';
    const outside = [span('Other', 0, 5)];
    const matchingSpanText = [span('John', 0, 4)];

    expect(applyAllowlistToText(text, outside, [allowEntry('John')])).toEqual(outside);
    expect(applyAllowlistToText(text, matchingSpanText, [allowEntry('John')])).toEqual([]);
  });
});

describe('applyBlocklist (characterization of remaining edges)', () => {
  test('returns the input span array unchanged when the blocklist is empty', () => {
    const input = [span('Hello', 0, 5)];
    expect(applyBlocklist('Hello', input, [])).toBe(input);
  });

  test('injects every occurrence of a blocklist pattern with byte offsets', () => {
    const text = 'acme acme';
    const result = applyBlocklist(text, [], [blockEntry('acme', 'ORGANIZATION')]);

    expect(result).toHaveLength(2);
    expect(result.map((s) => s.text)).toEqual(['acme', 'acme']);
    expect(result.map((s) => [s.start, s.end])).toEqual([
      [0, 4],
      [5, 9],
    ]);
    expect(result.every((s) => s.entity_type === 'ORGANIZATION')).toBe(true);
    expect(result.every((s) => s.source === 'manual' && s.score === 1.0)).toBe(true);
  });

  test('deduplicates repeated blocklist entries matching the same range', () => {
    const result = applyBlocklist('Alpha', [], [blockEntry('Alpha'), blockEntry('Alpha')]);

    expect(result).toHaveLength(1);
    expect(result[0].text).toBe('Alpha');
  });

  test('does not mutate the input span array when appending injected spans', () => {
    const input = [span('Hello', 0, 5)];
    const result = applyBlocklist('Hello acme', input, [blockEntry('acme')]);

    expect(input).toHaveLength(1);
    expect(result).toHaveLength(2);
    expect(result[0]).toBe(input[0]);
  });

  test('returns no spans when neither detectors nor blocklist match', () => {
    expect(applyBlocklist('Hello', [], [blockEntry('acme')])).toEqual([]);
  });
});
