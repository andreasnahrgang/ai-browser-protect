const SUPPORTED_ENTITY_TYPES = [
  'ADDRESS',
  'CREDIT_CARD',
  'DATE',
  'EMAIL',
  'LOCATION',
  'PERSON',
  'PHONE',
  'SSN',
];
const LANGUAGES = ['en', 'de'];
const LENGTH_BUCKETS = [
  { id: 'short', maxChars: 120 },
  { id: 'medium', maxChars: 260 },
  { id: 'long', maxChars: Infinity },
];

function selectCoverageSample(examples, options) {
  const sampler = createCoverageSampler(options);
  for (const example of examples) {
    addExampleToCoverageSampler(sampler, example);
  }
  return finishCoverageSampler(sampler);
}

function createCoverageSampler(options) {
  const limit = Math.max(0, options.limit);
  const negativeTarget = Math.min(options.negativeTarget, limit);
  const miscTarget = Math.min(options.miscTarget, limit - negativeTarget);
  const supportedTarget = Math.max(0, limit - negativeTarget - miscTarget);
  const targets = {
    negative: negativeTarget,
    misc: miscTarget,
    supported: supportedTarget,
  };

  const selected = [];
  const selectedIds = new Set();
  const counts = {
    negative: new Map(),
    misc: new Map(),
    supported: new Map(),
  };
  const categoryCounts = {
    negative: 0,
    misc: 0,
    supported: 0,
  };

  return {
    limit,
    targets,
    selected,
    selectedIds,
    counts,
    categoryCounts,
    reserves: [],
  };
}

function addExampleToCoverageSampler(sampler, example) {
  if (sampler.limit === 0) return;
  const placement = choosePlacement(example, sampler.counts, sampler.categoryCounts, sampler.targets);
  if (placement) {
    addSelected(example, placement, sampler.selected, sampler.selectedIds, sampler.counts, sampler.categoryCounts);
    return;
  }

  if (!sampler.selectedIds.has(example.id) && sampler.reserves.length < sampler.limit * 4) {
    sampler.reserves.push(example);
  }
}

function finishCoverageSampler(sampler) {
  for (const example of sampler.reserves) {
    if (sampler.selected.length >= sampler.limit) break;
    if (sampler.selectedIds.has(example.id)) continue;
    sampler.selected.push(example);
    sampler.selectedIds.add(example.id);
  }

  return sampler.selected.slice(0, sampler.limit).sort(compareExamplesForStableCorpus);
}

function choosePlacement(example, counts, categoryCounts, targets) {
  const lengthBucket = lengthBucketFor(example.text);
  const spanTypes = [...new Set(example.goldSpans.map((span) => span.entity_type))].sort();

  if (spanTypes.length === 0) {
    return chooseBucketPlacement(
      'negative',
      `${example.language}:${lengthBucket}`,
      negativeBucketKeys(),
      counts,
      categoryCounts,
      targets
    );
  }

  if (spanTypes.includes('MISC')) {
    return chooseBucketPlacement(
      'misc',
      `${example.language}:${lengthBucket}`,
      miscBucketKeys(),
      counts,
      categoryCounts,
      targets
    );
  }

  const eligibleSupportedTypes = spanTypes.filter((type) => SUPPORTED_ENTITY_TYPES.includes(type));
  const placements = eligibleSupportedTypes
    .map((type) => ({
      category: 'supported',
      key: `${example.language}:${type}:${lengthBucket}`,
      keys: supportedBucketKeys(),
    }))
    .map((placement) => ({
      ...placement,
      bucketCount: counts.supported.get(placement.key) ?? 0,
      bucketLimit: bucketLimit(placement.key, targets.supported, placement.keys),
    }))
    .filter((placement) => placement.bucketCount < placement.bucketLimit);

  if (categoryCounts.supported >= targets.supported || placements.length === 0) return null;
  placements.sort(
    (a, b) =>
      a.bucketCount - b.bucketCount ||
      a.bucketLimit - b.bucketLimit ||
      a.key.localeCompare(b.key)
  );
  return { category: 'supported', key: placements[0].key };
}

function chooseBucketPlacement(category, key, keys, counts, categoryCounts, targets) {
  if (categoryCounts[category] >= targets[category]) return null;
  const count = counts[category].get(key) ?? 0;
  if (count >= bucketLimit(key, targets[category], keys)) return null;
  return { category, key };
}

function addSelected(example, placement, selected, selectedIds, counts, categoryCounts) {
  if (selectedIds.has(example.id)) return;
  selected.push(example);
  selectedIds.add(example.id);
  counts[placement.category].set(
    placement.key,
    (counts[placement.category].get(placement.key) ?? 0) + 1
  );
  categoryCounts[placement.category] += 1;
}

function bucketLimit(key, target, keys) {
  if (target <= 0) return 0;
  if (target < keys.length) return keys.includes(key) ? 1 : 0;
  const base = Math.floor(target / keys.length);
  const remainder = target % keys.length;
  const index = keys.indexOf(key);
  if (index === -1) return 0;
  return base + (index < remainder ? 1 : 0);
}

function supportedBucketKeys() {
  return LANGUAGES.flatMap((language) =>
    SUPPORTED_ENTITY_TYPES.flatMap((type) =>
      LENGTH_BUCKETS.map((bucket) => `${language}:${type}:${bucket.id}`)
    )
  );
}

function miscBucketKeys() {
  return LANGUAGES.flatMap((language) => LENGTH_BUCKETS.map((bucket) => `${language}:${bucket.id}`));
}

function negativeBucketKeys() {
  return miscBucketKeys();
}

function lengthBucketFor(text) {
  return LENGTH_BUCKETS.find((bucket) => text.length <= bucket.maxChars)?.id ?? 'long';
}

function summarizeSample(examples, options) {
  const byLanguage = {};
  const byLengthBucket = {};
  const byEntityType = {};
  let negativeExamples = 0;
  let miscExamples = 0;

  for (const example of examples) {
    byLanguage[example.language] = (byLanguage[example.language] ?? 0) + 1;
    const lengthBucket = lengthBucketFor(example.text);
    byLengthBucket[lengthBucket] = (byLengthBucket[lengthBucket] ?? 0) + 1;
    const spanTypes = [...new Set(example.goldSpans.map((span) => span.entity_type))].sort();
    if (spanTypes.length === 0) negativeExamples += 1;
    if (spanTypes.includes('MISC')) miscExamples += 1;
    for (const type of spanTypes) {
      byEntityType[type] = (byEntityType[type] ?? 0) + 1;
    }
  }

  return {
    strategy: options.strategy,
    targetExamples: Number.isFinite(options.limit) ? options.limit : examples.length,
    negativeTarget: options.negativeTarget,
    miscTarget: options.miscTarget,
    lengthBuckets: LENGTH_BUCKETS.map((bucket) => ({
      id: bucket.id,
      maxChars: Number.isFinite(bucket.maxChars) ? bucket.maxChars : null,
    })),
    byLanguage,
    byLengthBucket,
    byEntityType,
    negativeExamples,
    miscExamples,
  };
}

function formatSampleSummary(summary) {
  const language = Object.entries(summary.byLanguage)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ');
  const lengths = Object.entries(summary.byLengthBucket)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ');
  const types = Object.entries(summary.byEntityType)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ');
  return [
    `Sample summary: ${language || 'none'}`,
    `Length buckets: ${lengths || 'none'}`,
    `Entity buckets: ${types || 'none'}`,
    `Negative examples: ${summary.negativeExamples}`,
    `MISC-bucket examples: ${summary.miscExamples}`,
  ].join('\n') + '\n';
}

function compareExamplesForStableCorpus(left, right) {
  return (
    left.language.localeCompare(right.language) ||
    String(left.source.sourceFile ?? '').localeCompare(String(right.source.sourceFile ?? '')) ||
    Number(left.source.sourceRow ?? 0) - Number(right.source.sourceRow ?? 0) ||
    left.id.localeCompare(right.id)
  );
}

module.exports = {
  addExampleToCoverageSampler,
  createCoverageSampler,
  finishCoverageSampler,
  formatSampleSummary,
  selectCoverageSample,
  summarizeSample,
};
