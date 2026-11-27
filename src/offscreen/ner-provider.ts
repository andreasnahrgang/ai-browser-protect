/**
 * Facade for the NER provider domain. The implementation lives in
 * `ner/` — this module keeps the public API stable for callers
 * (offscreen detection, the benchmark harness and the tests).
 *
 * The privacy boundary references `ner/assets.ts` (the only sanctioned
 * network primitive, an asset-existence HEAD probe) and `ner/environment.ts`
 * (the local-only Transformers.js configuration); see
 * scripts/check-privacy-boundary.js.
 */

export { NerProviderUnavailableError, throwIfAborted } from './ner/errors';

export type {
  NavigatorWithWebGpu,
  NerChunkingOptions,
  NerProvider,
  NerTextChunk,
  NerTokenChunkingOptions,
  NerTokenizerLike,
  OnnxWasmEnv,
  OnnxWasmPaths,
  TokenClassificationItem,
  TokenClassificationPipeline,
  TransformersModule,
  TransformersProviderOptions,
} from './ner/types';

export {
  applyNerThresholdPolicy,
  mapAi4PrivacyLabelToEntityType,
  mapBardsAiLabelToEntityType,
  mapHikmaAiLabelToEntityType,
  mapTransformerLabelToEntityType,
  nerThresholdForEntityType,
  NER_THRESHOLD_BY_ENTITY_TYPE,
  passesNerThreshold,
} from './ner/labels';

export {
  chunkTextByTokens,
  chunkTextForNer,
  DEFAULT_NER_CHUNK_OVERLAP_CHARS,
  DEFAULT_NER_CHUNK_OVERLAP_TOKENS,
  DEFAULT_NER_MAX_TOKENS_PER_CHUNK,
  FALLBACK_MAX_CHUNK_CHARS,
  fitChunkToTokenBudget,
  MIN_ALIGNMENT_COVERAGE,
  planChunks,
  safeTokenize,
  SPECIAL_TOKEN_BUDGET,
  tokenLimitFor,
} from './ner/chunking';

export {
  alignedTokensToSpans,
  mergeOverlappingNerSpans,
  shiftSpanToOriginalText,
  transformerOutputToSpans,
} from './ner/spans';

export {
  assertRequiredAssetsAvailable,
  defaultAssetExists,
  defaultExtensionUrl,
  dtypeForDevice,
  externalDataForDtype,
  MODEL_ASSET_ROOT,
  ONNX_RUNTIME_ASSET_ROOT,
  requiredAssetsForDtype,
  REQUIRED_RUNTIME_ASSETS,
} from './ner/assets';

export {
  configureTransformersEnvironment,
  defaultDetectWebGpu,
  defaultLoadTransformers,
} from './ner/environment';

export { createFixtureNerProvider } from './ner/fixtures';

export {
  createNerProvider,
  createTransformersNerProvider,
  resetNerProviderCachesForTests,
} from './ner/transformers-provider';
