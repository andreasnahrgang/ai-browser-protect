import * as fs from 'fs';
import * as path from 'path';
import {
  parseBenchmarkCorpusJsonl,
  type BenchmarkCorpus,
  type BenchmarkDetectionRunResult,
  type BenchmarkExample,
  type BenchmarkExampleDetectionResult,
} from './contracts';
import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';
import { minResolvedThreshold } from '../../../src/shared/detection/sensitivity-resolver';
import {
  DEFAULT_NER_MODEL,
  NER_DTYPE_FILE_SUFFIX,
  NER_MODELS,
  type NerDtype,
  nerModelDefinitionFor,
} from '../../../src/shared/protocol/ner-catalog';
import type {
  DetectionOptions,
  NerStatus,
  PiiSpan,
  ResolvedDetectionOptions,
} from '../../../src/shared/protocol/message-types';
import type { CatalogNerModelKey } from '../../../src/shared/protocol/settings-types';
import { providerOffNerStatus } from '../../../src/shared/detection/detection-config';

import {
  dtypeForDevice,
  requiredAssetsForDtype,
  type NerProvider,
} from '../../../src/offscreen/ner-provider';
import onnxRuntimeAssets from '../../../src/shared/onnx-runtime-assets.json';
import { createBenchmarkReport, formatBenchmarkReport } from './reporting';
import { ArgCursor } from './cli-args';

export interface BenchmarkCliOptions {
  corpusPath: string;
  model: CatalogNerModelKey;
  dtype?: NerDtype;
  regexOnly: boolean;
  outputPath?: string;
  rootDir: string;
  help: boolean;
}

export interface BenchmarkDetector {
  (text: string, config: ResolvedDetectionOptions): Promise<{ spans: PiiSpan[]; nerMs?: number }>;
}

export interface RunBenchmarkDetectionOptions {
  corpusPath: string;
  model?: CatalogNerModelKey;
  dtype?: NerDtype;
  regexOnly?: boolean;
  outputPath?: string;
  rootDir?: string;
  detector?: BenchmarkDetector;
  getProviderStatus?: (config: ResolvedDetectionOptions) => NerStatus | Promise<NerStatus>;
  now?: () => number;
}

const DEFAULT_CORPUS_PATH = 'benchmarks/corpora/openpii-generated.jsonl';

export function benchmarkCliUsage(): string {
  return `
Run the OpenPII benchmark detection harness.

Usage:
  node scripts/run-typescript-tool.js scripts/benchmark/lib/run-openpii-benchmark.ts [--corpus <path>] [--model <key> | --regex-only] [--out <path>]

Options:
  --corpus <path>     Benchmark JSONL corpus. Default: ${DEFAULT_CORPUS_PATH}
  --model <key>       Transformer model to run: ${NER_MODELS.map((model) => model.key).join(', ')}. Default: ${DEFAULT_NER_MODEL}
  --dtype <dtype>     ONNX artifact to load: ${Object.keys(NER_DTYPE_FILE_SUFFIX).join(', ')}. Default: the model's CPU-path artifact (${defaultBenchmarkDtype()} for ${DEFAULT_NER_MODEL}).
  --regex-only        Disable NER and run the final WASM regex/merge path only.
  --out <path>        Optional JSON output path for the raw detection run.
  --help              Show this help.
`.trim();
}

export function parseBenchmarkCliArgs(
  argv: string[],
  rootDir = process.cwd(),
): BenchmarkCliOptions {
  const options: BenchmarkCliOptions = {
    corpusPath: path.resolve(rootDir, DEFAULT_CORPUS_PATH),
    model: DEFAULT_NER_MODEL,
    regexOnly: false,
    rootDir,
    help: false,
  };

  const args = new ArgCursor(argv);
  while (!args.done) {
    const arg = args.next();

    switch (arg) {
      case '--corpus':
        options.corpusPath = path.resolve(rootDir, args.value());
        break;
      case '--model':
        options.model = parseModelKey(args.value());
        break;
      case '--dtype':
        options.dtype = parseDtype(args.value());
        break;
      case '--regex-only':
        options.regexOnly = true;
        break;
      case '--out':
        options.outputPath = path.resolve(rootDir, args.value());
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

export function createBenchmarkDetectionConfig(options: {
  model?: CatalogNerModelKey;
  regexOnly?: boolean;
}): ResolvedDetectionOptions {
  return {
    // Mirror the app's WASM pre-filter: the lowest threshold the resolver can
    // produce at the default slider position, not the slider position itself.
    min_confidence: minResolvedThreshold(DEFAULT_SETTINGS),
    context_boost: DEFAULT_SETTINGS.contextBoost,
    context_window: DEFAULT_SETTINGS.contextWindow,
    ner_provider: options.regexOnly ? 'off' : DEFAULT_SETTINGS.nerProvider,
    ner_model: options.model ?? DEFAULT_NER_MODEL,
    // The benchmark forces its own CPU artifact dtype, so this is unused.
    ner_webgpu_dtype: DEFAULT_SETTINGS.nerWebGpuDtype,
  };
}

export function validateBenchmarkModelAssets(
  rootDir: string,
  modelKey: CatalogNerModelKey,
  dtype: NerDtype = defaultBenchmarkDtype(modelKey),
): void {
  const model = nerModelDefinitionFor(modelKey);
  const missing = [
    ...requiredAssetsForDtype(model, dtype).filter(
      (assetPath) => !fileExists(resolvePackagedAsset(rootDir, assetPath)),
    ),
    ...onnxRuntimeAssets.files
      .map((fileName) => `${onnxRuntimeAssets.directory}/${fileName}`)
      .filter((assetPath) => !fileExists(resolvePackagedAsset(rootDir, assetPath))),
  ];

  if (missing.length > 0) {
    throw new Error(
      [
        `Missing local NER assets for model "${model.key}" (${model.label}): ${missing.join(', ')}.`,
        'Prepare the model assets before running a model-backed benchmark, or pass --regex-only.',
      ].join(' '),
    );
  }
}

export async function runBenchmarkDetection(
  options: RunBenchmarkDetectionOptions,
): Promise<BenchmarkDetectionRunResult> {
  const rootDir = options.rootDir ?? process.cwd();
  const model = options.model ?? DEFAULT_NER_MODEL;
  const regexOnly = Boolean(options.regexOnly);
  if (!regexOnly)
    validateBenchmarkModelAssets(rootDir, model, options.dtype ?? defaultBenchmarkDtype(model));

  await configureNodeBenchmarkSeams(rootDir);
  if (!options.detector) await configureNodeNerProviderFactory(rootDir, options.dtype);
  const corpus = parseBenchmarkCorpusJsonl(fs.readFileSync(options.corpusPath, 'utf8'));
  const config = createBenchmarkDetectionConfig({ model, regexOnly });
  const detector = options.detector ?? defaultDetector;
  const readProviderStatus = options.getProviderStatus ?? defaultProviderStatus;
  const now = options.now ?? defaultNow;
  const examples: BenchmarkExampleDetectionResult[] = [];
  const runStartedAt = now();

  for (let i = 0; i < corpus.examples.length; i += 1) {
    const example = corpus.examples[i];
    examples.push(await detectExample(example, config, detector, now));
    if (i === 0 && !regexOnly) {
      const providerStatus = await readProviderStatus(config);
      if (providerStatus.state === 'unavailable' || providerStatus.state === 'failed') {
        throw new Error(
          [
            `NER provider failed to load for model "${model}".`,
            `Status: ${providerStatus.state}${providerStatus.message ? ` — ${providerStatus.message}` : ''}.`,
            'Re-prepare the model assets (npm run prepare:model:<key>) or pass --regex-only to run without a model.',
          ].join(' '),
        );
      }
    }
  }
  const totalWallMs = Math.max(0, Math.round(now() - runStartedAt));

  const result: BenchmarkDetectionRunResult = {
    corpus: summarizeCorpus(corpus),
    sourceExamples: corpus.examples,
    mode: regexOnly ? 'regex-only' : 'model',
    config,
    provider: await readProviderStatus(config),
    timings: { totalWallMs },
    examples,
  };

  if (options.outputPath) {
    const report = createBenchmarkReport(result);
    fs.mkdirSync(path.dirname(options.outputPath), { recursive: true });
    fs.writeFileSync(options.outputPath, `${JSON.stringify(report, null, 2)}\n`);
  }

  return result;
}

export function formatBenchmarkDetectionSummary(result: BenchmarkDetectionRunResult): string {
  return formatBenchmarkReport(createBenchmarkReport(result));
}

function parseModelKey(value: string): CatalogNerModelKey {
  const model = NER_MODELS.find((candidate) => candidate.key === value);
  if (!model) {
    throw new Error(
      `Unknown model "${value}". Supported models: ${NER_MODELS.map((item) => item.key).join(', ')}.`,
    );
  }
  return model.key;
}

function parseDtype(value: string): NerDtype {
  const dtypes = Object.keys(NER_DTYPE_FILE_SUFFIX) as NerDtype[];
  const dtype = dtypes.find((candidate) => candidate === value);
  if (!dtype) {
    throw new Error(`Unknown dtype "${value}". Supported dtypes: ${dtypes.join(', ')}.`);
  }
  return dtype;
}

function defaultBenchmarkDtype(modelKey: CatalogNerModelKey = DEFAULT_NER_MODEL): NerDtype {
  return dtypeForDevice(nerModelDefinitionFor(modelKey), 'cpu');
}

/**
 * Point the WASM bridge at the packaged asset path. The bridge normally
 * resolves through `chrome.runtime.getURL`, which does not exist under Node;
 * this is the same resolver the extension would use, rooted at the repo.
 */
async function configureNodeBenchmarkSeams(rootDir: string): Promise<void> {
  const { setWasmAssetUrlResolverForTests } = await import('../../../src/offscreen/wasm-bridge');
  setWasmAssetUrlResolverForTests((assetPath) => resolvePackagedAsset(rootDir, assetPath));
}

/**
 * Point the detection module at providers that work under Node:
 * onnxruntime-node has no 'wasm' execution provider, so inference runs on the
 * native CPU EP, optionally with a forced artifact dtype (e.g., the WebGPU
 * q4f16 build) to measure quantization quality. Asset lookups go through the
 * same packaged paths the extension serves, without a global chrome shim.
 */
async function configureNodeNerProviderFactory(rootDir: string, dtype?: NerDtype): Promise<void> {
  const detection = await import('../../../src/offscreen/detection');
  const { createNerProvider, createTransformersNerProvider } =
    await import('../../../src/offscreen/ner-provider');
  const providerCache = new Map<string, NerProvider>();

  detection.setNerProviderFactoryForTests((selection) => {
    const { mode, modelKey } = selection;
    if (mode !== 'transformers') return createNerProvider(selection);

    const cacheKey = `${modelKey ?? 'default'}:${dtype ?? 'default'}`;
    let provider = providerCache.get(cacheKey);
    if (!provider) {
      provider = createTransformersNerProvider({
        modelKey,
        deviceOverride: 'cpu',
        ...(dtype ? { dtypeOverride: dtype } : {}),
        getExtensionUrl: (assetPath) => resolvePackagedAsset(rootDir, assetPath),
        assetExists: async (assetPath) => fileExists(assetPath),
      });
      providerCache.set(cacheKey, provider);
    }
    return provider;
  });
}

async function detectExample(
  example: BenchmarkExample,
  config: ResolvedDetectionOptions,
  detector: BenchmarkDetector,
  now: () => number,
): Promise<BenchmarkExampleDetectionResult> {
  const startedAt = now();
  const { spans, nerMs } = await detector(example.text, config);
  return {
    id: example.id,
    spans,
    timings: {
      totalMs: Math.max(0, Math.round(now() - startedAt)),
      ...(typeof nerMs === 'number' ? { nerMs } : {}),
    },
  };
}

async function defaultDetector(
  text: string,
  config: DetectionOptions,
): Promise<{ spans: PiiSpan[]; nerMs?: number }> {
  const { detectWithExternalNer } = await import('../../../src/offscreen/detection');
  return detectWithExternalNer(text, config);
}

async function defaultProviderStatus(config: ResolvedDetectionOptions): Promise<NerStatus> {
  if (config.ner_provider === 'off') return providerOffNerStatus(config.ner_model);

  const { getNerStatus } = await import('../../../src/offscreen/detection');
  return getNerStatus(config);
}

function summarizeCorpus(corpus: BenchmarkCorpus): BenchmarkDetectionRunResult['corpus'] {
  return {
    metadata: corpus.metadata,
    exampleCount: corpus.examples.length,
  };
}

function defaultNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function fileExists(filePath: string): boolean {
  return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
}

function resolvePackagedAsset(rootDir: string, assetPath: string): string {
  if (assetPath.startsWith('models/')) {
    return path.join(rootDir, 'generated', assetPath);
  }
  if (assetPath.startsWith('vendor/onnxruntime-web/')) {
    return path.join(rootDir, 'node_modules', 'onnxruntime-web', 'dist', path.basename(assetPath));
  }
  if (assetPath.startsWith('wasm/')) {
    return path.join(rootDir, 'crate', 'pkg', assetPath.slice('wasm/'.length));
  }
  return path.join(rootDir, assetPath);
}
