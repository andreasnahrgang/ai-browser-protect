import { MAX_TEXT_LENGTH } from '../shared/protocol/constants';
import {
  DEFAULT_NER_MODEL,
  NER_DTYPE_FILE_SUFFIX,
  type NerDtype,
  type NerExternalDataAsset,
  type NerModelDefinition,
  nerModelDefinitionFor,
} from '../shared/protocol/ner-catalog';
import type { NerInferenceDevice, NerTimingInfo, PiiSpan } from '../shared/protocol/message-types';
import type {
  CatalogNerModelKey,
  NerProviderMode,
  NerWebGpuDtype,
} from '../shared/protocol/settings-types';

import type { EntityType } from '../shared/protocol/entity-types';
import { loadSystemCheckResult } from '../shared/persistence/system-check-storage';
import { throwIfAborted } from '../shared/detection/abort';
import { byteLength } from '../shared/text-offsets';
import onnxRuntimeAssets from '../shared/onnx-runtime-assets.json';
import { createDebugLogger } from '../shared/logging';
import { isDebugEnabled } from './debug';
import {
  applyNerThresholdPolicy,
  nerThresholdForEntityType,
  passesNerThreshold,
} from './ner-labels';
import { alignTokensToText, alignmentCoverage } from './token-offsets';
import {
  alignedTokensToSpans,
  mergeOverlappingNerSpans,
  transformerOutputToSpans,
  type TokenClassificationItem,
} from './ner-span-reconstruction';
import {
  FALLBACK_MAX_CHUNK_CHARS,
  fitChunkToTokenBudget,
  safeTokenize,
  MIN_ALIGNMENT_COVERAGE,
  SPECIAL_TOKEN_BUDGET,
  tokenLimitFor,
  chunkTextByTokens,
  chunkTextForNer,
  type NerChunkingOptions,
  type NerTextChunk,
  type NerTokenizerLike,
} from './ner-chunking';

const logger = createDebugLogger('PG:ner', isDebugEnabled);

export interface NerProvider {
  readonly mode: NerProviderMode;
  readonly model?: CatalogNerModelKey;
  readonly modelLabel?: string;
  detect(text: string, signal?: AbortSignal): Promise<PiiSpan[]>;
  getLastTiming?(): NerTimingInfo | undefined;
  getDevice?(): NerInferenceDevice | undefined;
}

export class NerProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NerProviderUnavailableError';
  }
}

interface FixtureEntity {
  text: string;
  entityType: EntityType;
  score: number;
}

type TokenClassificationPipeline = ((
  text: string,
  options?: { aggregation_strategy?: 'simple' | 'none'; ignore_labels?: string[] },
) => Promise<TokenClassificationItem[]>) & {
  tokenizer?: NerTokenizerLike;
};

type OnnxWasmPaths = string | { mjs?: string; wasm?: string };

type OnnxWasmEnv = {
  wasmPaths?: OnnxWasmPaths;
  numThreads?: number;
  proxy?: boolean;
};

type TransformersModule = {
  env: {
    allowRemoteModels: boolean;
    allowLocalModels: boolean;
    localModelPath: string;
    useBrowserCache: boolean;
    useFSCache: boolean;
    useWasmCache: boolean;
    backends: {
      onnx: {
        wasm?: OnnxWasmEnv;
      };
    };
  };
  pipeline: (
    task: 'token-classification',
    model: string,
    options?: {
      dtype?: NerDtype;
      local_files_only?: boolean;
      device?: NerInferenceDevice;
      session_options?: { externalData?: NerExternalDataAsset[] };
    },
  ) => Promise<TokenClassificationPipeline>;
};

/** 'Partial<Navigator>': the offscreen document's DOM lib varies, and only 'gpu' is read. */
type NavigatorWithWebGpu = Partial<Navigator> & {
  gpu?: {
    requestAdapter?: () => Promise<unknown>;
  };
};

/**
 * Result of asking whether a packaged asset can be fetched: `true` present,
 * `false` definitively absent (the server answered, and not with success),
 * `'unknown'` the probe itself failed. `'unknown'` must not be reported as a
 * missing asset — a momentary fetch failure would otherwise turn into a
 * permanent-sounding "assets missing" diagnosis.
 */
export type AssetProbeResult = boolean | 'unknown';

interface TransformersProviderOptions {
  modelKey?: CatalogNerModelKey;
  loadTransformers?: () => Promise<TransformersModule>;
  getExtensionUrl?: (path: string) => string;
  assetExists?: (url: string) => Promise<AssetProbeResult>;
  chunking?: NerChunkingOptions;
  detectWebGpu?: () => Promise<boolean>;
  /**
   * Benchmark/test escape hatch: force a specific ONNX artifact instead of
   * the device-derived one (e.g., run the WebGPU q4f16 artifact on the CPU
   * EP in Node to measure quantization quality).
   */
  dtypeOverride?: NerDtype;
  /** Benchmark/test escape hatch: force the execution provider. */
  deviceOverride?: NerInferenceDevice;
  /**
   * User preference for the WebGPU artifact (options page). Consulted only
   * when the resolved device is 'webgpu' — the wasm fallback uses the model's
   * low-memory CPU dtype. Unlike `dtypeOverride` this never forces a
   * user-selected WebGPU artifact onto the CPU path.
   */
  webGpuDtypePreference?: NerWebGpuDtype;
}

const MODEL_ASSET_ROOT = 'models/';
const ONNX_RUNTIME_ASSET_ROOT = `${onnxRuntimeAssets.directory}/`;
// Single source shared with the packaging script and benchmark harness. Both
// the CPU (non-asyncify) and WebGPU (asyncify) builds ship; the device picks
// which pair to hand to ONNX Runtime below.
const REQUIRED_RUNTIME_ASSETS = onnxRuntimeAssets.files.map(
  (fileName) => `${ONNX_RUNTIME_ASSET_ROOT}${fileName}`,
);

const FIXTURE_ENTITIES: readonly FixtureEntity[] = [
  { text: 'Ada Lovelace', entityType: 'PERSON', score: 0.92 },
  { text: 'David Smith', entityType: 'PERSON', score: 0.92 },
  { text: 'Anna Müller', entityType: 'PERSON', score: 0.92 },
  { text: 'Acme Corp', entityType: 'ORGANIZATION', score: 0.9 },
  { text: 'Beispiel GmbH', entityType: 'ORGANIZATION', score: 0.9 },
  { text: 'Berlin', entityType: 'LOCATION', score: 0.88 },
  { text: 'München', entityType: 'LOCATION', score: 0.88 },
  { text: '42 Cedar St', entityType: 'ADDRESS', score: 0.91 },
  { text: 'https://portal.example/private', entityType: 'URL', score: 0.94 },
  { text: 'alice_admin', entityType: 'USERNAME', score: 0.89 },
  { text: 'correct-horse', entityType: 'PASSWORD', score: 0.87 },
  { text: '1234567890', entityType: 'BANK_ACCOUNT', score: 0.86 },
];

// Keyed by model AND WebGPU dtype preference: a provider pins its pipeline
// (and thus its ONNX artifact) on first detect, so switching the preference
// must produce a fresh provider instead of reusing a stale pipeline.
let cachedTransformersProviders = new Map<string, NerProvider>();

function shiftSpanToOriginalText(span: PiiSpan, chunk: NerTextChunk): PiiSpan {
  return {
    ...span,
    start: span.start + chunk.startByte,
    end: span.end + chunk.startByte,
  };
}

function fixtureSpan(originalText: string, fixture: FixtureEntity, startIndex: number): PiiSpan {
  const start = byteLength(originalText.slice(0, startIndex));
  const end = start + byteLength(fixture.text);
  return {
    start,
    end,
    entity_type: fixture.entityType,
    score: fixture.score,
    text: fixture.text,
    source: 'ner',
  };
}

export function createFixtureNerProvider(): NerProvider {
  return {
    mode: 'fixture',
    async detect(text: string, signal?: AbortSignal): Promise<PiiSpan[]> {
      throwIfAborted(signal);
      const spans: PiiSpan[] = [];

      for (const fixture of FIXTURE_ENTITIES) {
        throwIfAborted(signal);
        let searchFrom = 0;
        while (searchFrom < text.length) {
          throwIfAborted(signal);
          const startIndex = text.indexOf(fixture.text, searchFrom);
          if (startIndex === -1) break;

          spans.push(fixtureSpan(text, fixture, startIndex));
          searchFrom = startIndex + fixture.text.length;
        }
      }

      return spans.sort((a, b) => a.start - b.start);
    },
  };
}

function defaultExtensionUrl(path: string): string {
  return chrome.runtime.getURL(path);
}

async function defaultAssetExists(url: string): Promise<AssetProbeResult> {
  try {
    const response = await fetch(url, { method: 'HEAD' });
    return response.ok;
  } catch {
    // The probe could not reach the asset; that is not evidence it is absent.
    return 'unknown';
  }
}

function defaultLoadTransformers(): Promise<TransformersModule> {
  return import(
    /* webpackMode: "eager" */ '@huggingface/transformers'
  ) as Promise<TransformersModule>;
}

async function probeCurrentWebGpu(): Promise<boolean> {
  const gpu = (globalThis.navigator as NavigatorWithWebGpu | undefined)?.gpu;
  if (!gpu) return false;
  if (typeof gpu.requestAdapter !== 'function') return true;

  try {
    return Boolean(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

export async function defaultDetectWebGpu(): Promise<boolean> {
  try {
    const systemCheck = await loadSystemCheckResult();
    if (systemCheck?.webGpu === 'available') return true;
  } catch {
    // Fall through to a current runtime probe. The stored check can be absent,
    // stale, or temporarily unreadable, but the backend choice needs to match
    // the browser session that is loading the model.
  }

  return probeCurrentWebGpu();
}

async function assertRequiredAssetsAvailable(
  requiredModelAssets: readonly string[],
  getExtensionUrl: (path: string) => string,
  assetExists: (url: string) => Promise<AssetProbeResult>,
): Promise<void> {
  const missing: string[] = [];
  const unknown: string[] = [];
  const present: string[] = [];

  for (const path of [...requiredModelAssets, ...REQUIRED_RUNTIME_ASSETS]) {
    const url = getExtensionUrl(path);
    const availability = await assetExists(url);
    if (availability === true) {
      present.push(path);
    } else if (availability === 'unknown') {
      unknown.push(path);
    } else {
      missing.push(path);
    }
  }

  logger.debug('asset check', {
    presentCount: present.length,
    missingCount: missing.length,
    unknownCount: unknown.length,
    missing,
    unknown,
  });

  if (missing.length > 0) {
    throw new NerProviderUnavailableError(`Missing transformer NER assets: ${missing.join(', ')}`);
  }

  if (unknown.length > 0) {
    // A failed probe is not proof of absence, so the load proceeds and the
    // loader's own error decides: a missing file fails there with its own
    // message, a transient probe failure does not block anything.
    logger.debug('asset probe unavailable; letting the loader decide', { unknown });
  }
}

function configureTransformersEnvironment(
  transformers: TransformersModule,
  getExtensionUrl: (path: string) => string,
  device: NerInferenceDevice = 'wasm',
): void {
  transformers.env.allowRemoteModels = false;
  transformers.env.allowLocalModels = true;
  transformers.env.localModelPath = getExtensionUrl(MODEL_ASSET_ROOT);
  transformers.env.useBrowserCache = false;
  transformers.env.useFSCache = false;
  // Skip Transformers.js's blob-URL wasm caching — extension CSP forbids
  // executing scripts from blob: URLs.
  transformers.env.useWasmCache = false;

  // Mutate the existing onnx.wasm object in place. Transformers.js exposes
  // env.backends.onnx as a shallow spread of ONNX's env, so its `wasm`
  // property is the same reference ORT actually reads. Replacing the
  // property would only update the spread copy and ORT would keep the CDN
  // defaults set at import time. The webpack onnxruntime-common alias keeps
  // this env and ORT on one module, so there is no second env to miss.
  const wasmEnv = transformers.env.backends.onnx.wasm;
  if (!wasmEnv) {
    throw new NerProviderUnavailableError(
      'Transformers.js did not expose an onnx.wasm environment to configure.',
    );
  }
  const runtimeRoot = getExtensionUrl(ONNX_RUNTIME_ASSET_ROOT);
  // The asyncify build is the one that exports `webgpuInit` and that
  // ort.webgpu.bundle.min.mjs (bundled in transformers.js v4) references —
  // it is required for the WebGPU EP. The non-asyncify build has the
  // known-good CPU behavior; the asyncify variant previously produced
  // silently degraded logits there.
  // So pick per device.
  const wasmFile =
    device === 'webgpu' ? 'ort-wasm-simd-threaded.asyncify' : 'ort-wasm-simd-threaded';
  wasmEnv.wasmPaths = {
    mjs: `${runtimeRoot}${wasmFile}.mjs`,
    wasm: `${runtimeRoot}${wasmFile}.wasm`,
  };
  // Extension pages do not have cross-origin isolation, so SharedArrayBuffer
  // is unavailable. Force single-threaded execution to avoid ORT trying to
  // spin up worker threads that would fail to load.
  wasmEnv.numThreads = 1;
  wasmEnv.proxy = false;

  logger.debug('transformers env configured', {
    localModelPath: transformers.env.localModelPath,
    wasmPaths: wasmEnv.wasmPaths,
    numThreads: wasmEnv.numThreads,
    allowRemoteModels: transformers.env.allowRemoteModels,
    allowLocalModels: transformers.env.allowLocalModels,
  });
}

export function dtypeForDevice(
  model: NerModelDefinition,
  device: NerInferenceDevice,
  webGpuDtypePreference?: NerWebGpuDtype,
): NerDtype {
  if (device !== 'webgpu') return model.wasmDtype ?? 'q8';
  return webGpuDtypePreference ?? model.webGpuDtype ?? 'q8';
}

export function requiredAssetsForDtype(
  model: NerModelDefinition,
  dtype: NerDtype,
): readonly string[] {
  const artifact = model.webGpuArtifacts?.[dtype];
  if (artifact) {
    return artifact.requiredAssets;
  }
  if (dtype === 'q8') {
    return model.requiredAssets;
  }
  // Dtype without a curated artifact (benchmark override): derive the model
  // file from the dtype suffix and reuse the tokenizer/config assets. No
  // external data — these artifacts ship their weights embedded in the
  // protobuf.
  const jsonAssets = model.requiredAssets.filter((asset) => asset.endsWith('.json'));
  return [...jsonAssets, `${model.assetBasePath}/onnx/model${NER_DTYPE_FILE_SUFFIX[dtype]}.onnx`];
}

function externalDataForDtype(
  model: NerModelDefinition,
  dtype: NerDtype,
): readonly NerExternalDataAsset[] | undefined {
  return model.webGpuArtifacts?.[dtype]?.externalData;
}

export function createTransformersNerProvider(
  options: TransformersProviderOptions = {},
): NerProvider {
  const model = nerModelDefinitionFor(options.modelKey ?? DEFAULT_NER_MODEL);
  const loadTransformers = options.loadTransformers ?? defaultLoadTransformers;
  const getExtensionUrl = options.getExtensionUrl ?? defaultExtensionUrl;
  const assetExists = options.assetExists ?? defaultAssetExists;
  const detectWebGpu = options.detectWebGpu ?? defaultDetectWebGpu;
  const chunking = options.chunking;
  let pipelinePromise: Promise<TokenClassificationPipeline> | null = null;
  let pipelineReady = false;
  let lastLoadMs: number | undefined;
  let lastTiming: NerTimingInfo | undefined;
  let selectedDevice: NerInferenceDevice | undefined;

  function buildPipeline(
    transformers: TransformersModule,
    device: NerInferenceDevice,
    dtype: NerDtype,
  ): Promise<TokenClassificationPipeline> {
    // Browser builds need external-data sidecars fetched and attached for any
    // device. In Node, Transformers.js keeps string paths when possible so the
    // benchmark harness can still let ONNX Runtime resolve local sidecars.
    const externalData = externalDataForDtype(model, dtype);
    return transformers.pipeline('token-classification', model.modelId, {
      dtype,
      local_files_only: true,
      device,
      ...(externalData && externalData.length > 0
        ? { session_options: { externalData: [...externalData] } }
        : {}),
    });
  }

  function ensurePipeline(): Promise<TokenClassificationPipeline> {
    if (pipelinePromise) return pipelinePromise;

    const attempt = (async () => {
      const startedAt = performance.now();
      try {
        const webgpuAvailable = await detectWebGpu();
        const device: NerInferenceDevice =
          options.deviceOverride ?? (webgpuAvailable ? 'webgpu' : 'wasm');
        const dtype =
          options.dtypeOverride ?? dtypeForDevice(model, device, options.webGpuDtypePreference);
        selectedDevice = device;
        await assertRequiredAssetsAvailable(
          requiredAssetsForDtype(model, dtype),
          getExtensionUrl,
          assetExists,
        );
        const transformers = await loadTransformers();

        // wasmPaths must be set before the wasm module loads, and the WebGPU
        // and CPU paths require different wasm builds (only asyncify exports
        // webgpuInit). Pick once based on detection — runtime fallback is
        // unsafe because the wasm module is cached after first instantiation.
        configureTransformersEnvironment(transformers, getExtensionUrl, device);
        // Model/device diagnostics live in the NER status broadcast; keep this
        // debug line free of payload values in case text ever reaches it.
        logger.debug('pipeline init: building the classifier pipeline');
        const classifier = await buildPipeline(transformers, device, dtype);

        if (device === 'webgpu') {
          // Compile shaders eagerly so the first paste-time inference doesn't
          // pay the 1–3s WGSL compile cost. Failure here is non-fatal — log
          // and continue; the next real call will retry compilation.
          try {
            const warmupStartedAt = performance.now();
            await classifier('warmup', { aggregation_strategy: 'simple' });
            logger.debug('webgpu warmup complete', {
              warmupMs: Math.round(performance.now() - warmupStartedAt),
            });
          } catch (err) {
            logger.warn('webgpu warmup failed', err);
          }
        }

        lastLoadMs = Math.round(performance.now() - startedAt);
        pipelineReady = true;
        logger.debug('pipeline ready', {
          model: model.key,
          device,
          loadMs: lastLoadMs,
        });
        return classifier;
      } catch (err) {
        logger.error('pipeline init failed', err);
        throw err;
      }
    })();

    // A rejected init must not latch. Providers are cached for the page's
    // lifetime, so without this reset one transient load failure would keep
    // Local AI off until the offscreen document is recreated.
    pipelinePromise = attempt.catch((err) => {
      pipelinePromise = null;
      throw err;
    });
    return pipelinePromise;
  }

  function planChunks(text: string, tokenizer: NerTokenizerLike | undefined): NerTextChunk[] {
    const tokenChunks = tokenizer
      ? chunkTextByTokens(text, tokenizer, {
          maxTokens: tokenLimitFor(tokenizer),
        })
      : null;
    const chunks =
      tokenChunks ??
      chunkTextForNer(text, {
        ...chunking,
        maxChunkChars: Math.min(
          chunking?.maxChunkChars ?? MAX_TEXT_LENGTH,
          FALLBACK_MAX_CHUNK_CHARS,
        ),
      });
    if (!tokenizer) return chunks;

    // Alignment is optional for choosing boundaries, never for enforcing the
    // encoder limit. A tokenization failure propagates as Local AI unavailable.
    return chunks.flatMap((chunk) =>
      fitChunkToTokenBudget(chunk, tokenizer, tokenLimitFor(tokenizer) + SPECIAL_TOKEN_BUDGET),
    );
  }

  async function detectChunked(
    text: string,
    classifier: TokenClassificationPipeline,
    signal?: AbortSignal,
  ): Promise<{ spans: PiiSpan[]; chunkCount: number }> {
    throwIfAborted(signal);
    const tokenizer = classifier.tokenizer;
    const chunks = planChunks(text, tokenizer);
    logger.debug('detect: chunked text', {
      model: model.key,
      textLength: text.length,
      chunkCount: chunks.length,
      chunkedBy: tokenizer ? 'tokens' : 'characters',
    });
    const spans: PiiSpan[] = [];

    for (let i = 0; i < chunks.length; i += 1) {
      throwIfAborted(signal);
      const chunk = chunks[i];

      // Transformers.js leaves 'start'/'end' undefined, and searching for each
      // predicted fragment puts spans on the wrong words (see token-offsets.ts).
      const pieces = tokenizer ? safeTokenize(tokenizer, chunk.text) : null;
      const ranges = pieces ? alignTokensToText(chunk.text, pieces) : null;
      const coverage = ranges && pieces ? alignmentCoverage(ranges, pieces) : 0;
      const useOffsets = ranges !== null && coverage >= MIN_ALIGNMENT_COVERAGE;

      const chunkStartedAt = performance.now();
      const output = await classifier(
        chunk.text,
        useOffsets ? { aggregation_strategy: 'none' } : { aggregation_strategy: 'simple' },
      );
      throwIfAborted(signal);
      const inferenceMs = Math.round(performance.now() - chunkStartedAt);

      const converted = (
        useOffsets
          ? alignedTokensToSpans(chunk.text, output, ranges, model.key)
          : transformerOutputToSpans(chunk.text, output, model.key)
      ).map((span) => shiftSpanToOriginalText(span, chunk));

      logger.debug('detect: chunk inference', {
        chunkIndex: i,
        chunkChars: chunk.text.length,
        tokenCount: pieces?.length,
        offsetMode: useOffsets ? 'aligned' : 'legacy-search',
        alignmentCoverage: Number(coverage.toFixed(3)),
        inferenceMs,
        rawItemCount: output.length,
        convertedSpanCount: converted.length,
      });

      if (!useOffsets) {
        logger.warn('detect: offset alignment unavailable, span positions are approximate', {
          chunkIndex: i,
          hasTokenizer: Boolean(tokenizer),
          alignmentCoverage: Number(coverage.toFixed(3)),
        });
      }

      spans.push(...converted);
    }

    return {
      spans: mergeOverlappingNerSpans(spans),
      chunkCount: chunks.length,
    };
  }

  return {
    mode: 'transformers',
    model: model.key,
    modelLabel: model.label,
    async detect(text: string, signal?: AbortSignal): Promise<PiiSpan[]> {
      throwIfAborted(signal);
      const startedAt = performance.now();
      const wasCold = !pipelineReady;
      logger.debug('detect: invoked', {
        model: model.key,
        textLength: text.length,
        wasCold,
      });
      const classifier = await ensurePipeline();
      throwIfAborted(signal);
      const inferenceStartedAt = performance.now();
      const { spans, chunkCount } = await detectChunked(text, classifier, signal);
      throwIfAborted(signal);
      const inferenceMs = Math.round(performance.now() - inferenceStartedAt);
      const totalMs = Math.round(performance.now() - startedAt);
      lastTiming = {
        totalMs,
        inferenceMs,
        chunkCount,
        textBytes: byteLength(text),
        wasCold,
        ...(wasCold && typeof lastLoadMs === 'number' ? { loadMs: lastLoadMs } : {}),
      };

      const filtered = applyNerThresholdPolicy(spans, model.key);
      logger.debug('detect: complete', {
        model: model.key,
        totalMs,
        inferenceMs,
        chunkCount,
        rawSpanCount: spans.length,
        filteredSpanCount: filtered.length,
        droppedByThreshold: spans.length - filtered.length,
        rawSpans: spans.map((s) => ({
          type: s.entity_type,
          score: Number(s.score.toFixed(3)),
          textLength: s.text.length,
          threshold: nerThresholdForEntityType(s.entity_type, model.key),
          passes: passesNerThreshold(s, model.key),
        })),
      });
      return filtered;
    },
    getLastTiming(): NerTimingInfo | undefined {
      return lastTiming;
    },
    getDevice(): NerInferenceDevice | undefined {
      return selectedDevice;
    },
  };
}

export interface NerProviderSelection {
  mode: NerProviderMode;
  modelKey?: CatalogNerModelKey;
  webGpuDtypePreference?: NerWebGpuDtype;
}

/**
 * The single entry point for building an NER backend.
 *
 * Returns `null` only for `mode: 'off'`, which means the caller should treat
 * the text as having no external NER pass rather than as a failure.
 */
export function createNerProvider({
  mode,
  modelKey = DEFAULT_NER_MODEL,
  webGpuDtypePreference,
}: NerProviderSelection): NerProvider | null {
  if (mode === 'off') return null;
  if (mode === 'fixture') return createFixtureNerProvider();
  const cacheKey = `${modelKey}:${webGpuDtypePreference ?? 'default'}`;
  const cached = cachedTransformersProviders.get(cacheKey);
  if (cached) return cached;

  const provider = createTransformersNerProvider({ modelKey, webGpuDtypePreference });
  cachedTransformersProviders.set(cacheKey, provider);
  return provider;
}

export function resetNerProviderCachesForTests(): void {
  cachedTransformersProviders = new Map<string, NerProvider>();
}
