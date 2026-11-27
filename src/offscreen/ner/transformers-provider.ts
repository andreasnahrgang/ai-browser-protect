import {
  DEFAULT_NER_MODEL,
  type NerDtype,
  nerModelDefinitionFor,
} from '../../shared/constants';
import { byteLength } from '../../shared/text-offsets';
import { debugLog } from '../debug';
import { alignmentCoverage, alignTokensToText } from '../token-offsets';
import {
  assertRequiredAssetsAvailable,
  defaultAssetExists,
  defaultExtensionUrl,
  dtypeForDevice,
  externalDataForDtype,
  requiredAssetsForDtype,
} from './assets';
import {
  MIN_ALIGNMENT_COVERAGE,
  SPECIAL_TOKEN_BUDGET,
  planChunks,
  safeTokenize,
} from './chunking';
import {
  configureTransformersEnvironment,
  defaultDetectWebGpu,
  defaultLoadTransformers,
} from './environment';
import {
  applyNerThresholdPolicy,
  nerThresholdForEntityType,
  passesNerThreshold,
} from './labels';
import {
  alignedTokensToSpans,
  mergeOverlappingNerSpans,
  shiftSpanToOriginalText,
  transformerOutputToSpans,
} from './spans';
import { createFixtureNerProvider } from './fixtures';
import { throwIfAborted } from './errors';
import type {
  NerInferenceDevice,
  NerModelKey,
  NerProvider,
  NerProviderMode,
  NerTimingInfo,
  NerWebGpuDtype,
  PiiSpan,
  TokenClassificationPipeline,
  TransformersModule,
  TransformersProviderOptions,
} from './types';

let cachedTransformersProviders = new Map<string, NerProvider>();

export function createTransformersNerProvider(
  options: TransformersProviderOptions = {}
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

  async function buildPipeline(
    transformers: TransformersModule,
    device: NerInferenceDevice,
    dtype: NerDtype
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

  async function ensurePipeline(): Promise<TokenClassificationPipeline> {
    pipelinePromise ??= (async () => {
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
          assetExists
        );
        debugLog('[PG:ner] pipeline init: assets ok, loading transformers module');
        const transformers = await loadTransformers();
        debugLog('[PG:ner] pipeline init: transformers loaded, detecting backend');

        // wasmPaths must be set before the wasm module loads, and the WebGPU
        // and CPU paths require different wasm builds (only asyncify exports
        // webgpuInit). Pick once based on detection — runtime fallback is
        // unsafe because the wasm module is cached after first instantiation.
        configureTransformersEnvironment(transformers, getExtensionUrl, device);
        debugLog('[PG:ner] pipeline init: building token-classification pipeline', {
          model: model.modelId,
          device,
          dtype,
          webgpuAvailable,
        });

        const classifier = await buildPipeline(transformers, device, dtype);

        if (device === 'webgpu') {
          // Compile shaders eagerly so the first paste-time inference doesn't
          // pay the 1–3s WGSL compile cost. Failure here is non-fatal — log
          // and continue; the next real call will retry compilation.
          try {
            const warmupStartedAt = performance.now();
            await classifier('warmup', { aggregation_strategy: 'simple' });
            console.log('[PG:ner] webgpu warmup complete', {
              warmupMs: Math.round(performance.now() - warmupStartedAt),
            });
          } catch (err) {
            console.warn('[PG:ner] webgpu warmup failed', err);
          }
        }

        lastLoadMs = Math.round(performance.now() - startedAt);
        pipelineReady = true;
        console.log('[PG:ner] pipeline ready', { model: model.key, device, loadMs: lastLoadMs });
        return classifier;
      } catch (err) {
        console.error('[PG:ner] pipeline init failed', err);
        throw err;
      }
    })();

    return pipelinePromise;
  }

  async function detectChunked(
    text: string,
    classifier: TokenClassificationPipeline,
    signal?: AbortSignal
  ): Promise<{ spans: PiiSpan[]; chunkCount: number }> {
    throwIfAborted(signal);
    const tokenizer = classifier.tokenizer;
    const chunks = planChunks(text, tokenizer, chunking);
    debugLog('[PG:ner] detect: chunked text', {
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
        useOffsets ? { aggregation_strategy: 'none' } : { aggregation_strategy: 'simple' }
      );
      throwIfAborted(signal);
      const inferenceMs = Math.round(performance.now() - chunkStartedAt);

      const converted = (
        useOffsets
          ? alignedTokensToSpans(chunk.text, output, ranges, model.key)
          : transformerOutputToSpans(chunk.text, output, model.key)
      ).map((span) => shiftSpanToOriginalText(span, chunk));

      debugLog('[PG:ner] detect: chunk inference', {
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
        console.warn('[PG:ner] detect: offset alignment unavailable, span positions are approximate', {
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
      debugLog('[PG:ner] detect: invoked', {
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
      // Unconditional diagnostic — first-run users may not have flipped
      // the debug toggle yet. Keep until model behaviour is stable.
      console.log('[PG:ner] detect: complete', {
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

export function createNerProvider(
  mode: NerProviderMode,
  modelKey: NerModelKey = DEFAULT_NER_MODEL,
  webGpuDtypePreference?: NerWebGpuDtype
): NerProvider | null {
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
