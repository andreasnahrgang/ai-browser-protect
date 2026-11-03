/**
 * Dataset-agnostic coverage sampler for benchmark corpora.
 *
 * Selects examples so every language × supported-type × length bucket gets a
 * share of the target, keeps a slot count for negative and MISC examples, and
 * falls back to a reserve pool when buckets fill early. Nothing here knows
 * which dataset the examples came from: the caller supplies the entity types
 * that deserve their own buckets.
 */

import { BENCHMARK_LANGUAGES, BENCHMARK_LENGTH_BUCKETS, type BenchmarkExample } from './contracts';

const DEFAULT_NEGATIVE_TARGET = 25;
const DEFAULT_MISC_TARGET = 50;
// Enough spare examples to fill the limit when bucket caps reject a lot of
// input, without holding an unbounded slice of a streamed million-row export.
const RESERVE_MULTIPLIER = 4;

type Category = 'negative' | 'misc' | 'supported';

interface Placement {
  category: Category;
  key: string;
}

export interface CoverageSamplingOptions {
  limit: number;
  negativeTarget?: number;
  miscTarget?: number;
  /** Entity types that get their own language × type × length buckets. */
  supportedTypes: readonly string[];
}

export interface CoverageSampler {
  /** Feed one example; placement and reserve selection happen incrementally. */
  add(example: BenchmarkExample): void;
  /** Finalize and return the selected examples in stable corpus order. */
  finish(): BenchmarkExample[];
}

interface CoverageSamplerState {
  limit: number;
  supportedTypes: readonly string[];
  targets: Record<Category, number>;
  selected: BenchmarkExample[];
  selectedIds: Set<string>;
  counts: Record<Category, Map<string, number>>;
  categoryCounts: Record<Category, number>;
  reserves: BenchmarkExample[];
}

export function createCoverageSampler(options: CoverageSamplingOptions): CoverageSampler {
  const state = createSamplerState(options);
  return {
    add: (example) => addExample(state, example),
    finish: () => finishSampler(state),
  };
}

function createSamplerState(options: CoverageSamplingOptions): CoverageSamplerState {
  const limit = Math.max(0, options.limit);
  const negativeTarget = Math.min(options.negativeTarget ?? DEFAULT_NEGATIVE_TARGET, limit);
  const miscTarget = Math.min(options.miscTarget ?? DEFAULT_MISC_TARGET, limit - negativeTarget);
  const supportedTarget = Math.max(0, limit - negativeTarget - miscTarget);

  return {
    limit,
    supportedTypes: options.supportedTypes,
    targets: { negative: negativeTarget, misc: miscTarget, supported: supportedTarget },
    selected: [],
    selectedIds: new Set(),
    counts: { negative: new Map(), misc: new Map(), supported: new Map() },
    categoryCounts: { negative: 0, misc: 0, supported: 0 },
    reserves: [],
  };
}

function addExample(state: CoverageSamplerState, example: BenchmarkExample): void {
  if (state.limit === 0) return;
  const placement = choosePlacement(example, state);
  if (placement) {
    addSelected(example, placement, state);
    return;
  }

  if (
    !state.selectedIds.has(example.id) &&
    state.reserves.length < state.limit * RESERVE_MULTIPLIER
  ) {
    state.reserves.push(example);
  }
}

function finishSampler(state: CoverageSamplerState): BenchmarkExample[] {
  for (const example of state.reserves) {
    if (state.selected.length >= state.limit) break;
    if (state.selectedIds.has(example.id)) continue;
    state.selected.push(example);
    state.selectedIds.add(example.id);
  }

  return state.selected.slice(0, state.limit).sort(compareExamplesForStableCorpus);
}

function choosePlacement(example: BenchmarkExample, state: CoverageSamplerState): Placement | null {
  const spanTypes = uniqueSorted(example.goldSpans.map((span) => span.entity_type));
  if (spanTypes.length === 0) {
    return chooseBucketPlacement(
      'negative',
      `${example.language}:${example.lengthBucket}`,
      negativeBucketKeys(),
      state,
    );
  }
  if (spanTypes.includes('MISC')) {
    return chooseBucketPlacement(
      'misc',
      `${example.language}:${example.lengthBucket}`,
      miscBucketKeys(),
      state,
    );
  }

  const supportedKeys = supportedBucketKeys(state.supportedTypes);
  const placements = spanTypes
    .filter((type) => state.supportedTypes.includes(type))
    .map((type) => {
      const key = `${example.language}:${type}:${example.lengthBucket}`;
      return {
        category: 'supported' as const,
        key,
        bucketCount: state.counts.supported.get(key) ?? 0,
        bucketLimit: bucketLimit(key, state.targets.supported, supportedKeys),
      };
    })
    .filter((placement) => placement.bucketCount < placement.bucketLimit);

  if (state.categoryCounts.supported >= state.targets.supported || placements.length === 0) {
    return null;
  }
  placements.sort(
    (left, right) =>
      left.bucketCount - right.bucketCount ||
      left.bucketLimit - right.bucketLimit ||
      left.key.localeCompare(right.key),
  );
  return { category: 'supported', key: placements[0].key };
}

function chooseBucketPlacement(
  category: Category,
  key: string,
  keys: string[],
  state: CoverageSamplerState,
): Placement | null {
  if (state.categoryCounts[category] >= state.targets[category]) return null;
  const count = state.counts[category].get(key) ?? 0;
  if (count >= bucketLimit(key, state.targets[category], keys)) return null;
  return { category, key };
}

function addSelected(
  example: BenchmarkExample,
  placement: Placement,
  state: CoverageSamplerState,
): void {
  if (state.selectedIds.has(example.id)) return;
  state.selected.push(example);
  state.selectedIds.add(example.id);
  state.counts[placement.category].set(
    placement.key,
    (state.counts[placement.category].get(placement.key) ?? 0) + 1,
  );
  state.categoryCounts[placement.category] += 1;
}

function supportedBucketKeys(supportedTypes: readonly string[]): string[] {
  return BENCHMARK_LANGUAGES.flatMap((language) =>
    supportedTypes.flatMap((type) =>
      BENCHMARK_LENGTH_BUCKETS.map((bucket) => `${language}:${type}:${bucket}`),
    ),
  );
}

function miscBucketKeys(): string[] {
  return BENCHMARK_LANGUAGES.flatMap((language) =>
    BENCHMARK_LENGTH_BUCKETS.map((bucket) => `${language}:${bucket}`),
  );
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

export function compareExamplesForStableCorpus(
  left: BenchmarkExample,
  right: BenchmarkExample,
): number {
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
