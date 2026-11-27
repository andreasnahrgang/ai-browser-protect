import {
  BENCHMARK_LANGUAGES,
  type BenchmarkCorpusMetadata,
  type BenchmarkEntityType,
  type BenchmarkExample,
  type BenchmarkLanguage,
  type BenchmarkLengthBucket,
} from '../contracts';
import { OPENPII_SUPPORTED_ENTITY_TYPES } from './record';

const SUPPORTED_TYPE_SET = new Set<string>(OPENPII_SUPPORTED_ENTITY_TYPES);
const LENGTH_BUCKETS = [
  { id: 'short' as const, maxChars: 120 },
  { id: 'medium' as const, maxChars: 260 },
  { id: 'long' as const, maxChars: null },
];

export interface OpenPiiSamplingOptions {
  strategy?: 'coverage' | 'first';
  limit?: number;
  negativeTarget?: number;
  miscTarget?: number;
}

interface Placement {
  category: 'negative' | 'misc' | 'supported';
  key: string;
}

interface CoverageSampler {
  limit: number;
  targets: Record<Placement['category'], number>;
  selected: BenchmarkExample[];
  selectedIds: Set<string>;
  counts: Record<Placement['category'], Map<string, number>>;
  categoryCounts: Record<Placement['category'], number>;
  reserves: BenchmarkExample[];
}

export function sampleOpenPiiExamples(
  examples: readonly BenchmarkExample[],
  options: OpenPiiSamplingOptions = {}
): BenchmarkExample[] {
  return sampleExamples(examples, options);
}

export function summarizeOpenPiiExamples(
  examples: readonly BenchmarkExample[],
  options: OpenPiiSamplingOptions = {}
): NonNullable<BenchmarkCorpusMetadata['curation']> {
  const byLanguage: Partial<Record<BenchmarkLanguage, number>> = {};
  const byLengthBucket: Partial<Record<BenchmarkLengthBucket, number>> = {};
  const byEntityType: Partial<Record<BenchmarkEntityType, number>> = {};
  let negativeExamples = 0;
  let miscExamples = 0;

  for (const example of examples) {
    byLanguage[example.language] = (byLanguage[example.language] ?? 0) + 1;
    byLengthBucket[example.lengthBucket] = (byLengthBucket[example.lengthBucket] ?? 0) + 1;
    const spanTypes = uniqueSorted(example.goldSpans.map((span) => span.entity_type));
    if (spanTypes.length === 0) negativeExamples += 1;
    if (spanTypes.includes('MISC')) miscExamples += 1;
    for (const type of spanTypes) {
      byEntityType[type] = (byEntityType[type] ?? 0) + 1;
    }
  }

  return {
    strategy: options.strategy ?? 'coverage',
    targetExamples: options.limit ?? examples.length,
    negativeTarget: options.negativeTarget,
    miscTarget: options.miscTarget,
    lengthBuckets: LENGTH_BUCKETS,
    byLanguage,
    byLengthBucket,
    byEntityType,
    negativeExamples,
    miscExamples,
  };
}

function sampleExamples(
  examples: readonly BenchmarkExample[],
  options: OpenPiiSamplingOptions = {}
): BenchmarkExample[] {
  const strategy = options.strategy ?? 'coverage';
  const limit = options.limit ?? examples.length;
  if (!Number.isFinite(limit)) return [...examples].sort(compareExamplesForStableCorpus);
  if (strategy === 'first') return examples.slice(0, limit);

  const sampler = createCoverageSampler({
    limit,
    negativeTarget: options.negativeTarget ?? 25,
    miscTarget: options.miscTarget ?? 50,
  });
  for (const example of examples) addExampleToCoverageSampler(sampler, example);
  return finishCoverageSampler(sampler);
}

function createCoverageSampler(options: Required<Pick<OpenPiiSamplingOptions, 'limit' | 'negativeTarget' | 'miscTarget'>>): CoverageSampler {
  const limit = Math.max(0, options.limit);
  const negativeTarget = Math.min(options.negativeTarget, limit);
  const miscTarget = Math.min(options.miscTarget, limit - negativeTarget);
  const supportedTarget = Math.max(0, limit - negativeTarget - miscTarget);

  return {
    limit,
    targets: { negative: negativeTarget, misc: miscTarget, supported: supportedTarget },
    selected: [],
    selectedIds: new Set(),
    counts: { negative: new Map(), misc: new Map(), supported: new Map() },
    categoryCounts: { negative: 0, misc: 0, supported: 0 },
    reserves: [],
  };
}

function addExampleToCoverageSampler(sampler: CoverageSampler, example: BenchmarkExample): void {
  if (sampler.limit === 0) return;
  const placement = choosePlacement(example, sampler);
  if (placement) {
    addSelected(example, placement, sampler);
    return;
  }

  if (!sampler.selectedIds.has(example.id) && sampler.reserves.length < sampler.limit * 4) {
    sampler.reserves.push(example);
  }
}

function finishCoverageSampler(sampler: CoverageSampler): BenchmarkExample[] {
  for (const example of sampler.reserves) {
    if (sampler.selected.length >= sampler.limit) break;
    if (sampler.selectedIds.has(example.id)) continue;
    sampler.selected.push(example);
    sampler.selectedIds.add(example.id);
  }

  return sampler.selected.slice(0, sampler.limit).sort(compareExamplesForStableCorpus);
}

function choosePlacement(example: BenchmarkExample, sampler: CoverageSampler): Placement | null {
  const spanTypes = uniqueSorted(example.goldSpans.map((span) => span.entity_type));
  if (spanTypes.length === 0) {
    return chooseBucketPlacement('negative', `${example.language}:${example.lengthBucket}`, negativeBucketKeys(), sampler);
  }
  if (spanTypes.includes('MISC')) {
    return chooseBucketPlacement('misc', `${example.language}:${example.lengthBucket}`, miscBucketKeys(), sampler);
  }

  const placements = spanTypes
    .filter((type) => SUPPORTED_TYPE_SET.has(type))
    .map((type) => ({
      category: 'supported' as const,
      key: `${example.language}:${type}:${example.lengthBucket}`,
      keys: supportedBucketKeys(),
    }))
    .map((placement) => ({
      ...placement,
      bucketCount: sampler.counts.supported.get(placement.key) ?? 0,
      bucketLimit: bucketLimit(placement.key, sampler.targets.supported, placement.keys),
    }))
    .filter((placement) => placement.bucketCount < placement.bucketLimit);

  if (sampler.categoryCounts.supported >= sampler.targets.supported || placements.length === 0) return null;
  placements.sort(
    (left, right) =>
      left.bucketCount - right.bucketCount ||
      left.bucketLimit - right.bucketLimit ||
      left.key.localeCompare(right.key)
  );
  return { category: 'supported', key: placements[0].key };
}

function chooseBucketPlacement(
  category: Placement['category'],
  key: string,
  keys: string[],
  sampler: CoverageSampler
): Placement | null {
  if (sampler.categoryCounts[category] >= sampler.targets[category]) return null;
  const count = sampler.counts[category].get(key) ?? 0;
  if (count >= bucketLimit(key, sampler.targets[category], keys)) return null;
  return { category, key };
}

function addSelected(example: BenchmarkExample, placement: Placement, sampler: CoverageSampler): void {
  if (sampler.selectedIds.has(example.id)) return;
  sampler.selected.push(example);
  sampler.selectedIds.add(example.id);
  sampler.counts[placement.category].set(
    placement.key,
    (sampler.counts[placement.category].get(placement.key) ?? 0) + 1
  );
  sampler.categoryCounts[placement.category] += 1;
}

function supportedBucketKeys(): string[] {
  return BENCHMARK_LANGUAGES.flatMap((language) =>
    OPENPII_SUPPORTED_ENTITY_TYPES.flatMap((type) =>
      LENGTH_BUCKETS.map((bucket) => `${language}:${type}:${bucket.id}`)
    )
  );
}

function miscBucketKeys(): string[] {
  return BENCHMARK_LANGUAGES.flatMap((language) => LENGTH_BUCKETS.map((bucket) => `${language}:${bucket.id}`));
}

function negativeBucketKeys(): string[] {
  return miscBucketKeys();
}

function bucketLimit(key: string, target: number, keys: readonly string[]): number {
  if (target <= 0) return 0;
  if (target < keys.length) return keys.includes(key) ? 1 : 0;
  const base = Math.floor(target / keys.length);
  const remainder = target % keys.length;
  const index = keys.indexOf(key);
  if (index === -1) return 0;
  return base + (index < remainder ? 1 : 0);
}

function compareExamplesForStableCorpus(left: BenchmarkExample, right: BenchmarkExample): number {
  return (
    left.language.localeCompare(right.language) ||
    String(left.source.sourceFile ?? '').localeCompare(String(right.source.sourceFile ?? '')) ||
    left.source.sourceRow - right.source.sourceRow ||
    left.id.localeCompare(right.id)
  );
}

function uniqueSorted<T extends string>(values: readonly T[]): T[] {
  return [...new Set(values)].sort();
}
