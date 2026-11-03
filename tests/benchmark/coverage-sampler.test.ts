import {
  createCoverageSampler,
  type CoverageSamplingOptions,
} from '../../scripts/benchmark/lib/coverage-sampler';
import type { BenchmarkExample, BenchmarkGoldSpan } from '../../scripts/benchmark/lib/contracts';

function example(
  id: string,
  options: {
    language?: BenchmarkExample['language'];
    bucket?: BenchmarkExample['lengthBucket'];
    types?: BenchmarkExample['goldSpans'][number]['entity_type'][];
    sourceRow?: number;
    sourceFile?: string;
  } = {},
): BenchmarkExample {
  const goldSpans: BenchmarkGoldSpan[] = (options.types ?? []).map((entityType) => ({
    start: 0,
    end: 1,
    entity_type: entityType,
    text: 'x',
  }));
  return {
    recordType: 'example',
    id,
    language: options.language ?? 'en',
    lengthBucket: options.bucket ?? 'short',
    text: 'x',
    goldSpans,
    source: {
      dataset: 'test',
      recordId: id,
      split: 'test',
      sourceFile: options.sourceFile ?? 'file.jsonl',
      sourceRow: options.sourceRow ?? 0,
    },
  };
}

function sample(examples: readonly BenchmarkExample[], options: CoverageSamplingOptions) {
  const sampler = createCoverageSampler(options);
  for (const item of examples) sampler.add(item);
  return sampler.finish();
}

const supportedTypes = ['PERSON', 'EMAIL'] as const;

describe('createCoverageSampler', () => {
  test('returns nothing for a zero limit', () => {
    expect(sample([example('a', { types: ['PERSON'] })], { limit: 0, supportedTypes })).toEqual([]);
  });

  test('fills negative, misc, and supported targets in stable corpus order', () => {
    const examples = [
      example('en-negative', { types: [], sourceRow: 1 }),
      example('en-misc', { types: ['MISC'], sourceRow: 2 }),
      example('en-supported', { types: ['PERSON'], sourceRow: 3 }),
      example('de-supported', {
        language: 'de',
        types: ['EMAIL'],
        sourceRow: 1,
        sourceFile: 'de.jsonl',
      }),
    ];

    const selected = sample(examples, {
      limit: 3,
      negativeTarget: 1,
      miscTarget: 1,
      supportedTypes,
    });

    expect(selected.map((item) => item.id)).toEqual(['en-negative', 'en-misc', 'en-supported']);
  });

  test('only buckets entity types the caller lists as supported', () => {
    // USERNAME is not in supportedTypes, so this example has no supported
    // bucket and falls through to the reserve pool.
    const examples = [
      example('username', { types: ['USERNAME'], sourceRow: 1 }),
      example('person', { types: ['PERSON'], sourceRow: 2 }),
    ];

    const selected = sample(examples, {
      limit: 1,
      negativeTarget: 0,
      miscTarget: 0,
      supportedTypes,
    });

    expect(selected.map((item) => item.id)).toEqual(['person']);
  });

  test('ignores duplicate ids within the reserves', () => {
    const duplicate = example('same', { types: [], sourceRow: 1 });

    const selected = sample([duplicate, duplicate], { limit: 2, supportedTypes });

    expect(selected.map((item) => item.id)).toEqual(['same']);
  });

  test('fills remaining capacity from the reserve pool when buckets are capped', () => {
    // Both examples are supported PERSON/short/en hits, but a limit of 2 with
    // a misc target leaves one supported slot; the second goes to the reserve
    // pool with the rest of the budget.
    const examples = [
      example('first', { types: ['PERSON'], sourceRow: 1 }),
      example('second', { types: ['PERSON'], sourceRow: 2 }),
    ];

    const selected = sample(examples, {
      limit: 2,
      negativeTarget: 0,
      miscTarget: 1,
      supportedTypes: ['PERSON'],
    });

    expect(selected.map((item) => item.id)).toEqual(['first', 'second']);
  });

  test('orders by language, source file, row, then id', () => {
    const examples = [
      example('b', { language: 'de', sourceRow: 1, types: [] }),
      example('a', { language: 'en', sourceRow: 2, types: [] }),
      example('c', { language: 'en', sourceRow: 1, types: [] }),
    ];

    const selected = sample(examples, {
      limit: 3,
      negativeTarget: 3,
      miscTarget: 0,
      supportedTypes,
    });

    expect(selected.map((item) => item.id)).toEqual(['b', 'c', 'a']);
  });
});
