import { ENTITY_TYPES, type EntityType } from '../src/shared/message-types';

export const BENCHMARK_LANGUAGES = ['en', 'de'] as const;
export type BenchmarkLanguage = (typeof BENCHMARK_LANGUAGES)[number];

export const BENCHMARK_LENGTH_BUCKETS = ['short', 'medium', 'long'] as const;
export type BenchmarkLengthBucket = (typeof BENCHMARK_LENGTH_BUCKETS)[number];

export const BENCHMARK_ENTITY_TYPES = ENTITY_TYPES;
export type BenchmarkEntityType = EntityType;

export interface BenchmarkLengthBucketDefinition {
  id: BenchmarkLengthBucket;
  maxChars: number | null;
}

export interface BenchmarkSourceMetadata {
  name: string;
  url: string;
  datasetId: string;
  revision?: string;
  snapshotPath?: string;
  downloadedAt?: string;
  builtAt?: string;
  exportPath?: string;
}

export interface BenchmarkCurationSummary {
  strategy: string;
  targetExamples?: number;
  negativeTarget?: number;
  miscTarget?: number;
  lengthBuckets?: BenchmarkLengthBucketDefinition[];
  byLanguage?: Partial<Record<BenchmarkLanguage, number>>;
  byLengthBucket?: Partial<Record<BenchmarkLengthBucket, number>>;
  byEntityType?: Partial<Record<BenchmarkEntityType, number>>;
  negativeExamples?: number;
  miscExamples?: number;
}

export interface BenchmarkCorpusMetadata {
  recordType: 'metadata';
  schemaVersion: number;
  corpusId: string;
  description: string;
  createdAt: string;
  source: BenchmarkSourceMetadata;
  spanOffsetUnit: 'utf8-bytes';
  scoring: string;
  curation?: BenchmarkCurationSummary;
}

export interface BenchmarkGoldSpan {
  start: number;
  end: number;
  entity_type: BenchmarkEntityType;
  text: string;
}

export interface BenchmarkSourceProvenance {
  dataset: string;
  recordId: string;
  split: string;
  uid?: string | number;
  region?: string;
  script?: string;
  sourceFile?: string;
  sourceRow: number;
}

export interface BenchmarkExample {
  recordType: 'example';
  id: string;
  language: BenchmarkLanguage;
  lengthBucket: BenchmarkLengthBucket;
  text: string;
  goldSpans: BenchmarkGoldSpan[];
  source: BenchmarkSourceProvenance;
}

export interface BenchmarkCorpus {
  metadata: BenchmarkCorpusMetadata;
  examples: BenchmarkExample[];
}

export function lengthBucketForText(text: string): BenchmarkLengthBucket {
  if (text.length <= 120) return 'short';
  if (text.length <= 260) return 'medium';
  return 'long';
}
