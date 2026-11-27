import {
  parseBenchmarkCorpusJsonl,
  type BenchmarkCorpus,
  type BenchmarkCorpusMetadata,
  type BenchmarkExample,
} from './contracts';
import {
  OPENPII_DATASET_ID,
  OPENPII_DATASET_URL,
  OPENPII_SUPPORTED_ENTITY_TYPES,
  openPiiRecordToBenchmarkExample,
} from './openpii/record';
import {
  sampleOpenPiiExamples,
  summarizeOpenPiiExamples,
  type OpenPiiSamplingOptions,
} from './openpii/sampling';

export interface OpenPiiBuildOptions {
  corpusId?: string;
  description?: string;
  sourceName?: string;
  sourceUrl?: string;
  sourceDatasetId?: string;
  sourceRevision?: string;
  sourceSnapshotPath?: string;
  sourceDownloadedAt?: string;
  sourceExportPath?: string;
  builtAt?: string;
  sampling?: OpenPiiSamplingOptions;
}

interface JsonRecord {
  [key: string]: unknown;
}

export function buildOpenPiiBenchmarkCorpus(
  records: readonly JsonRecord[],
  options: OpenPiiBuildOptions = {}
): BenchmarkCorpus {
  const examples = records
    .map((record, index) => openPiiRecordToBenchmarkExample(record, index))
    .filter((example): example is BenchmarkExample => example !== null);
  const sampledExamples = sampleOpenPiiExamples(examples, options.sampling);
  const metadata = createOpenPiiMetadata(options, sampledExamples);
  const corpus = { metadata, examples: sampledExamples };

  parseBenchmarkCorpusJsonl(toBenchmarkJsonl(corpus));
  return corpus;
}

export function createOpenPiiMetadata(
  options: OpenPiiBuildOptions = {},
  examples: readonly BenchmarkExample[] = []
): BenchmarkCorpusMetadata {
  const builtAt = options.builtAt ?? new Date().toISOString();
  return {
    recordType: 'metadata',
    schemaVersion: 1,
    corpusId: options.corpusId ?? 'openpii-generated-v1',
    description:
      options.description ??
      'Benchmark corpus generated from AI4Privacy OpenPII records with app-taxonomy gold spans materialized at build time.',
    createdAt: builtAt,
    source: {
      name: options.sourceName ?? OPENPII_DATASET_ID,
      url: options.sourceUrl ?? OPENPII_DATASET_URL,
      datasetId: options.sourceDatasetId ?? OPENPII_DATASET_ID,
      revision: options.sourceRevision,
      snapshotPath: options.sourceSnapshotPath,
      downloadedAt: options.sourceDownloadedAt,
      builtAt,
      exportPath: options.sourceExportPath,
    },
    spanOffsetUnit: 'utf8-bytes',
    scoring: 'strict-span-type-v1',
    curation: summarizeOpenPiiExamples(examples, options.sampling),
  };
}

function toBenchmarkJsonl(corpus: BenchmarkCorpus): string {
  return `${[corpus.metadata, ...corpus.examples].map((record) => JSON.stringify(record)).join('\n')}\n`;
}

export {
  OPENPII_DATASET_ID,
  OPENPII_DATASET_URL,
  OPENPII_SUPPORTED_ENTITY_TYPES,
  openPiiRecordToBenchmarkExample,
  sampleOpenPiiExamples,
  summarizeOpenPiiExamples,
};
export type { OpenPiiSamplingOptions };
