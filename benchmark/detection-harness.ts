import * as fs from 'fs';
import * as path from 'path';
import { parseBenchmarkCorpusJsonl, type BenchmarkCorpus, type BenchmarkExample } from './contracts';
import {
  DEFAULT_NER_MODEL,
  DEFAULT_SETTINGS,
  type NerDtype,
  nerModelDefinitionFor,
} from '../src/shared/constants';
import type { DetectionOptions, NerModelKey, NerStatus, PiiSpan } from '../src/shared/message-types';
import { requiredAssetsForDtype, type NerProvider } from '../src/offscreen/ner-provider';
import { createBenchmarkReport, formatBenchmarkReport } from './reporting';
import { defaultBenchmarkDtype } from './benchmark-cli';

export interface BenchmarkExampleDetectionResult {
  id: string;
  spans: PiiSpan[];
  timings: {
    totalMs: number;
    nerMs?: number;
  };
}

export interface BenchmarkDetectionRunResult {
  corpus: {
    metadata: BenchmarkCorpus['metadata'];
    exampleCount: number;
  };
  sourceExamples: BenchmarkExample[];
  mode: 'regex-only' | 'model';
  config: DetectionOptions;
  provider: NerStatus;
  timings: {
    totalWallMs: number;
  };
  examples: BenchmarkExampleDetectionResult[];
}

export interface BenchmarkDetector {
  (text: string, config: DetectionOptions): Promise<{ spans: PiiSpan[]; nerMs?: number }>;
}

export interface RunBenchmarkDetectionOptions {
  corpusPath: string;
  model?: NerModelKey;
  dtype?: NerDtype;
  regexOnly?: boolean;
  outputPath?: string;
  rootDir?: string;
  detector?: BenchmarkDetector;
  getProviderStatus?: (config: DetectionOptions) => NerStatus;
  now?: () => number;
}

const REQUIRED_RUNTIME_ASSETS = [
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.asyncify.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
] as const;

export function createBenchmarkDetectionConfig(options: {
  model?: NerModelKey;
  regexOnly?: boolean;
}): DetectionOptions {
  return {
    min_confidence: DEFAULT_SETTINGS.minConfidence,
    context_boost: DEFAULT_SETTINGS.contextBoost,
    context_window: DEFAULT_SETTINGS.contextWindow,
    ner_provider: options.regexOnly ? 'off' : DEFAULT_SETTINGS.nerProvider,
    ner_model: options.model ?? DEFAULT_NER_MODEL,
    ner_enabled: !options.regexOnly,
  };
}

export function validateBenchmarkModelAssets(
  rootDir: string,
  modelKey: NerModelKey,
  dtype: NerDtype = defaultBenchmarkDtype(modelKey)
): void {
  const model = nerModelDefinitionFor(modelKey);
  const missing = [
    ...requiredAssetsForDtype(model, dtype).filter((assetPath) => !fileExists(resolvePackagedAsset(rootDir, assetPath))),
    ...REQUIRED_RUNTIME_ASSETS
      .map((fileName) => `vendor/onnxruntime-web/${fileName}`)
      .filter((assetPath) => !fileExists(resolvePackagedAsset(rootDir, assetPath))),
  ];

  if (missing.length > 0) {
    throw new Error(
      [
        `Missing local NER assets for model "${model.key}" (${model.label}): ${missing.join(', ')}.`,
        'Prepare the model assets before running a model-backed benchmark, or pass --regex-only.',
      ].join(' ')
    );
  }
}

export async function runBenchmarkDetection(
  options: RunBenchmarkDetectionOptions
): Promise<BenchmarkDetectionRunResult> {
  const rootDir = options.rootDir ?? process.cwd();
  const model = options.model ?? DEFAULT_NER_MODEL;
  const regexOnly = Boolean(options.regexOnly);
  if (!regexOnly) validateBenchmarkModelAssets(rootDir, model, options.dtype ?? defaultBenchmarkDtype(model));

  installNodeBenchmarkShims(rootDir);
  if (!options.detector) await configureNodeNerProviderFactory(options.dtype);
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
      const providerStatus = readProviderStatus(config);
      if (providerStatus.state === 'unavailable' || providerStatus.state === 'failed') {
        throw new Error(
          [
            `NER provider failed to load for model "${model}".`,
            `Status: ${providerStatus.state}${providerStatus.message ? ` — ${providerStatus.message}` : ''}.`,
            'Re-prepare the model assets (npm run prepare:model:<key>) or pass --regex-only to run without a model.',
          ].join(' ')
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
    provider: readProviderStatus(config),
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

/**
 * Point the detection module at providers that work under Node:
 * onnxruntime-node has no 'wasm' execution provider, so inference runs on the
 * native CPU EP, optionally with a forced artifact dtype (e.g., the WebGPU
 * q4f16 build) to measure quantization quality.
 */
async function configureNodeNerProviderFactory(dtype?: NerDtype): Promise<void> {
  const detection = await import('../src/offscreen/detection');
  const { createNerProvider, createTransformersNerProvider } = await import('../src/offscreen/ner-provider');
  const providerCache = new Map<string, NerProvider>();

  detection.setNerProviderFactoryForTests((mode, modelKey) => {
    if (mode !== 'transformers') return createNerProvider(mode, modelKey);

    const cacheKey = `${modelKey}:${dtype ?? 'default'}`;
    let provider = providerCache.get(cacheKey);
    if (!provider) {
      provider = createTransformersNerProvider({
        modelKey,
        deviceOverride: 'cpu',
        assetExists: async (assetPath) => fileExists(assetPath),
        ...(dtype ? { dtypeOverride: dtype } : {}),
      });
      providerCache.set(cacheKey, provider);
    }
    return provider;
  });
}

async function detectExample(
  example: BenchmarkExample,
  config: DetectionOptions,
  detector: BenchmarkDetector,
  now: () => number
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
  config: DetectionOptions
): Promise<{ spans: PiiSpan[]; nerMs?: number }> {
  const { detectWithExternalNer } = await import('../src/offscreen/detection');
  return detectWithExternalNer(text, config);
}

function defaultProviderStatus(config: DetectionOptions): NerStatus {
  if (config.ner_provider === 'off') {
    const definition = nerModelDefinitionFor(config.ner_model ?? DEFAULT_NER_MODEL);
    return {
      mode: 'off',
      state: 'unavailable',
      model: definition.key,
      modelLabel: definition.label,
      message: 'NER provider is turned off.',
    };
  }

  const { getNerStatus } = require('../src/offscreen/detection') as {
    getNerStatus: (config?: DetectionOptions) => NerStatus;
  };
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
    return path.join(rootDir, 'crate', 'pkg', assetPath.replace(/^wasm\/privacy_guardrail_wasm_bg\.wasm$/, 'privacy_guardrail_wasm_bg.wasm'));
  }
  return path.join(rootDir, assetPath);
}

export function installNodeBenchmarkShims(rootDir: string): void {
  const globalObject = globalThis as typeof globalThis & { chrome?: any };
  globalObject.chrome ??= {};
  globalObject.chrome.runtime ??= {};
  globalObject.chrome.runtime.getURL = (assetPath: string) => resolvePackagedAsset(rootDir, assetPath);
}

export { benchmarkCliUsage, parseBenchmarkCliArgs } from './benchmark-cli';
export type { BenchmarkCliOptions } from './benchmark-cli';
