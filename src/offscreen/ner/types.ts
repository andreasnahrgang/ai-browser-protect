import type { NerDtype, NerExternalDataAsset } from '../../shared/constants';
import type {
  EntityType,
  NerInferenceDevice,
  NerModelKey,
  NerProviderMode,
  NerTimingInfo,
  NerWebGpuDtype,
  PiiSpan,
} from '../../shared/message-types';

export interface NerProvider {
  readonly mode: NerProviderMode;
  readonly model?: NerModelKey;
  readonly modelLabel?: string;
  detect(text: string, signal?: AbortSignal): Promise<PiiSpan[]>;
  getLastTiming?(): NerTimingInfo | undefined;
  getDevice?(): NerInferenceDevice | undefined;
}

export type TokenClassificationItem = {
  word: string;
  score: number;
  entity?: string;
  entity_group?: string;
  start?: number;
  end?: number;
  /** Index into 'input_ids'; the join key onto the offset table. Raw output only. */
  index?: number;
};

export interface NerTokenizerLike {
  tokenize(text: string, options?: { add_special_tokens?: boolean }): string[];
  readonly model_max_length?: number;
}

export type TokenClassificationPipeline = ((
  text: string,
  options?: { aggregation_strategy?: 'simple' | 'none'; ignore_labels?: string[] }
) => Promise<TokenClassificationItem[]>) & {
  tokenizer?: NerTokenizerLike;
};

export type OnnxWasmPaths = string | { mjs?: string; wasm?: string };

export type OnnxWasmEnv = {
  wasmPaths?: OnnxWasmPaths;
  numThreads?: number;
  proxy?: boolean;
};

export type TransformersModule = {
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
    }
  ) => Promise<TokenClassificationPipeline>;
};

/** 'Partial<Navigator>': the offscreen document's DOM lib varies, and only 'gpu' is read. */
export type NavigatorWithWebGpu = Partial<Navigator> & {
  gpu?: {
    requestAdapter?: () => Promise<unknown>;
  };
};

export interface TransformersProviderOptions {
  modelKey?: NerModelKey;
  loadTransformers?: () => Promise<TransformersModule>;
  getExtensionUrl?: (path: string) => string;
  assetExists?: (url: string) => Promise<boolean>;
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

export interface NerTextChunk {
  text: string;
  startChar: number;
  endChar: number;
  startByte: number;
  endByte: number;
}

export interface NerChunkingOptions {
  maxChunkChars?: number;
  overlapChars?: number;
}

export interface NerTokenChunkingOptions {
  maxTokens?: number;
  overlapTokens?: number;
}

export type { EntityType, NerInferenceDevice, NerModelKey, NerProviderMode, NerTimingInfo, NerWebGpuDtype, PiiSpan };
