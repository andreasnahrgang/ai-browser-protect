/**
 * Entry point for the OpenPII corpus builder CLI.
 *
 * Run through `scripts/run-typescript-tool.js` (see
 * `npm run benchmark:openpii:build`), which supplies the CommonJS transpiler
 * this project's tooling runs on.
 */

import * as fs from 'fs';
import * as path from 'path';
import { createInterface } from 'readline';
import {
  parseBenchmarkCorpusJsonl,
  type BenchmarkCorpusMetadata,
  type BenchmarkExample,
} from './contracts';
import {
  OPENPII_DATASET_ID,
  OPENPII_DATASET_URL,
  OPENPII_SUPPORTED_ENTITY_TYPES,
  createOpenPiiMetadata,
  openPiiRecordToBenchmarkExample,
  summarizeOpenPiiExamples,
} from './openpii-builder';
import { createCoverageSampler, type CoverageSampler } from './coverage-sampler';
import { ArgCursor } from './cli-args';

const ROOT = path.resolve(__dirname, '../../..');
const DEFAULT_CACHE_DIR = path.join(ROOT, 'benchmarks', 'cache', 'openpii');
const DEFAULT_OUTPUT = path.join(ROOT, 'benchmarks', 'corpora', 'openpii-generated.jsonl');
const DEFAULT_LIMIT = 500;
const DEFAULT_NEGATIVE_TARGET = 25;
const DEFAULT_MISC_TARGET = 50;

interface BuildOptions {
  inputs: string[];
  cacheDir: string;
  out: string;
  limit: number;
  sample: 'coverage' | 'first';
  negativeTarget: number;
  miscTarget: number;
  corpusId: string;
  description?: string;
  sourceRevision?: string;
  help: boolean;
}

interface OpenPiiManifestFile {
  path: string;
}

interface OpenPiiManifest {
  dataset?: string;
  sourceUrl?: string;
  revision?: string;
  resolvedRevision?: string;
  cacheDir?: string;
  downloadedAt?: string;
  files?: OpenPiiManifestFile[];
}

interface ReadStats {
  repairedRecords: number;
}

function usage(): string {
  return `
Build a benchmark corpus from AI4Privacy OpenPII JSONL exports.

Usage:
  node scripts/run-typescript-tool.js scripts/benchmark/lib/build-openpii-corpus.ts [--input <path> ...] [--cache-dir <path>] [--out <path>] [--limit <n|all>]

Options:
  --input <path>           Local OpenPII JSONL or JSON export. Repeatable. Defaults to cached manifest files.
  --cache-dir <path>       Cache directory containing manifest.json. Default: benchmarks/cache/openpii
  --out <path>             Output JSONL corpus. Default: benchmarks/corpora/openpii-generated.jsonl
  --limit <n|all>          Maximum examples after filtering. Default: ${DEFAULT_LIMIT}
  --sample <mode>          Sampling mode: coverage or first. Default: coverage
  --negative-target <n>    Desired negative examples for coverage sampling. Default: ${DEFAULT_NEGATIVE_TARGET}
  --misc-target <n>        Desired MISC-bucket examples for coverage sampling. Default: ${DEFAULT_MISC_TARGET}
  --corpus-id <id>         Corpus id for metadata. Default: openpii-generated-v1
  --description <text>     Human-readable corpus description.
  --source-revision <rev>  Source revision recorded in metadata.
  --help                   Show this help.
`.trim();
}

function parseArgs(argv: string[]): BuildOptions {
  const options: BuildOptions = {
    inputs: [],
    cacheDir: DEFAULT_CACHE_DIR,
    out: DEFAULT_OUTPUT,
    limit: DEFAULT_LIMIT,
    sample: 'coverage',
    negativeTarget: DEFAULT_NEGATIVE_TARGET,
    miscTarget: DEFAULT_MISC_TARGET,
    corpusId: 'openpii-generated-v1',
    help: false,
  };

  const args = new ArgCursor(argv);
  while (!args.done) {
    const arg = args.next();

    switch (arg) {
      case '--input':
        options.inputs.push(path.resolve(ROOT, args.value()));
        break;
      case '--cache-dir':
        options.cacheDir = path.resolve(ROOT, args.value());
        break;
      case '--out':
        options.out = path.resolve(ROOT, args.value());
        break;
      case '--limit': {
        const value = args.value();
        options.limit = value === 'all' ? Infinity : Number(value);
        if (!Number.isFinite(options.limit) && value !== 'all')
          throw new Error('--limit must be a number or all.');
        break;
      }
      case '--sample':
        options.sample = parseSampleMode(args.value());
        break;
      case '--negative-target':
        options.negativeTarget = parseNonNegativeInteger(args.value(), '--negative-target');
        break;
      case '--misc-target':
        options.miscTarget = parseNonNegativeInteger(args.value(), '--misc-target');
        break;
      case '--corpus-id':
        options.corpusId = args.value();
        break;
      case '--description':
        options.description = args.value();
        break;
      case '--source-revision':
        options.sourceRevision = args.value();
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  return options;
}

function parseSampleMode(value: string): BuildOptions['sample'] {
  if (value !== 'coverage' && value !== 'first') {
    throw new Error('--sample must be coverage or first.');
  }
  return value;
}

function parseNonNegativeInteger(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0)
    throw new Error(`${label} must be a non-negative integer.`);
  return parsed;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const manifest = loadManifest(options.cacheDir);
  const inputs = options.inputs.length > 0 ? options.inputs : inputsFromManifest(manifest);
  if (inputs.length === 0) {
    throw new Error(
      'No OpenPII input files found. Run the download script or pass --input <path>.',
    );
  }

  fs.mkdirSync(path.dirname(options.out), { recursive: true });
  const metadata = createOpenPiiMetadata({
    corpusId: options.corpusId,
    description: options.description,
    sourceName: manifest?.dataset ?? OPENPII_DATASET_ID,
    sourceUrl: manifest?.sourceUrl ?? OPENPII_DATASET_URL,
    sourceDatasetId: manifest?.dataset ?? OPENPII_DATASET_ID,
    sourceRevision: options.sourceRevision ?? manifest?.resolvedRevision ?? manifest?.revision,
    sourceSnapshotPath: manifest?.cacheDir,
    sourceDownloadedAt: manifest?.downloadedAt,
    sourceExportPath: inputs.map((input) => path.relative(ROOT, input)).join(','),
  });

  let sourceRow = 0;
  const readStats: ReadStats = { repairedRecords: 0 };
  const examples: BenchmarkExample[] = [];
  const coverageSampler: CoverageSampler | null =
    options.sample === 'coverage' && Number.isFinite(options.limit)
      ? createCoverageSampler({
          limit: options.limit,
          negativeTarget: options.negativeTarget,
          miscTarget: options.miscTarget,
          supportedTypes: OPENPII_SUPPORTED_ENTITY_TYPES,
        })
      : null;
  for (const input of inputs) {
    for await (const record of readOpenPiiRecords(input, readStats)) {
      const example = openPiiRecordToBenchmarkExample(record, sourceRow);
      sourceRow += 1;
      if (!example) continue;

      if (coverageSampler) {
        coverageSampler.add(example);
      } else {
        examples.push(example);
        if (options.sample === 'first' && examples.length >= options.limit) break;
      }
    }
    if (options.sample === 'first' && examples.length >= options.limit) break;
  }

  const sampledExamples = coverageSampler
    ? coverageSampler.finish()
    : examples.slice(0, options.limit);

  metadata.curation = summarizeOpenPiiExamples(sampledExamples, {
    strategy: options.sample,
    // Unlimited runs never allocate a sampler; record the realized count so
    // the emitted metadata stays a non-negative integer.
    limit: Number.isFinite(options.limit) ? options.limit : sampledExamples.length,
    negativeTarget: options.negativeTarget,
    miscTarget: options.miscTarget,
  });

  const tempOut = `${options.out}.tmp`;
  const out = fs.createWriteStream(tempOut);
  out.write(`${JSON.stringify(metadata)}\n`);
  for (const example of sampledExamples) {
    out.write(`${JSON.stringify(example)}\n`);
  }

  await new Promise<void>((resolve, reject) => {
    out.end(resolve);
    out.on('error', reject);
  });

  const corpusText = fs.readFileSync(tempOut, 'utf8');
  parseBenchmarkCorpusJsonl(corpusText);
  fs.renameSync(tempOut, options.out);
  process.stdout.write(
    `Wrote ${sampledExamples.length} examples to ${path.relative(ROOT, options.out)}\n`,
  );
  if (metadata.curation && options.sample === 'coverage' && Number.isFinite(options.limit)) {
    process.stdout.write(formatSampleSummary(metadata.curation));
  }
  if (readStats.repairedRecords > 0) {
    process.stdout.write(
      `Repaired ${readStats.repairedRecords} OpenPII JSONL records with embedded raw line breaks.\n`,
    );
  }
}

function formatSampleSummary(summary: BenchmarkCorpusMetadata['curation']): string {
  const language = Object.entries(summary?.byLanguage ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join(', ');
  const lengths = Object.entries(summary?.byLengthBucket ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join(', ');
  const types = Object.entries(summary?.byEntityType ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join(', ');
  return (
    [
      `Sample summary: ${language || 'none'}`,
      `Length buckets: ${lengths || 'none'}`,
      `Entity buckets: ${types || 'none'}`,
      `Negative examples: ${summary?.negativeExamples ?? 0}`,
      `MISC-bucket examples: ${summary?.miscExamples ?? 0}`,
    ].join('\n') + '\n'
  );
}

function loadManifest(cacheDir: string): OpenPiiManifest | null {
  const manifestPath = path.join(cacheDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as OpenPiiManifest;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${path.relative(ROOT, manifestPath)}: ${message}`);
  }
}

function inputsFromManifest(manifest: OpenPiiManifest | null): string[] {
  if (!manifest?.files) return [];
  return manifest.files.map((file) => path.resolve(ROOT, file.path));
}

async function* readOpenPiiRecords(
  input: string,
  stats: ReadStats = { repairedRecords: 0 },
): AsyncGenerator<Record<string, unknown>> {
  const sourceFile = path.relative(ROOT, input);
  if (input.endsWith('.json')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(input, 'utf8'));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${sourceFile}: ${message}`);
    }
    const records = Array.isArray(parsed)
      ? parsed
      : ((parsed as { data?: unknown; records?: unknown })?.data ??
        (parsed as { records?: unknown })?.records ??
        []);
    for (const [index, record] of (records as unknown[]).entries()) {
      yield { ...(record as Record<string, unknown>), sourceFile, sourceRow: index + 1 };
    }
    return;
  }

  const rl = createInterface({
    input: fs.createReadStream(input, 'utf8'),
    crlfDelay: Infinity,
  });

  let lineNumber = 0;
  let logicalStartLine = 0;
  let physicalLines = 0;
  let bufferedRecord = '';
  for await (const line of rl) {
    lineNumber += 1;
    if (!bufferedRecord && !line.trim()) continue;

    if (!bufferedRecord) {
      logicalStartLine = lineNumber;
      physicalLines = 1;
      bufferedRecord = line;
    } else {
      physicalLines += 1;
      bufferedRecord += `\\n${line}`;
    }

    try {
      const parsed = JSON.parse(bufferedRecord) as Record<string, unknown>;
      if (physicalLines > 1) stats.repairedRecords += 1;
      yield { ...parsed, sourceFile, sourceRow: logicalStartLine };
      bufferedRecord = '';
      physicalLines = 0;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (isRecoverableJsonlContinuationError(message) && physicalLines < 50) continue;
      throw new Error(`${path.relative(ROOT, input)}:${logicalStartLine}: ${message}`);
    }
  }

  if (bufferedRecord) {
    throw new Error(
      `${path.relative(ROOT, input)}:${logicalStartLine}: reached end of file inside an incomplete JSON record.`,
    );
  }
}

function isRecoverableJsonlContinuationError(message: string): boolean {
  return (
    message.includes('Unterminated string') || message.includes('Unexpected end of JSON input')
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
