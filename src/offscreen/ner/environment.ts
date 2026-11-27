import type { NerInferenceDevice } from '../../shared/message-types';
import { loadSystemCheckResult } from '../../shared/system-check-storage';
import { debugLog } from '../debug';
import { MODEL_ASSET_ROOT, ONNX_RUNTIME_ASSET_ROOT } from './assets';
import { NerProviderUnavailableError } from './errors';
import type { TransformersModule, NavigatorWithWebGpu } from './types';

export async function defaultLoadTransformers(): Promise<TransformersModule> {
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

export function configureTransformersEnvironment(
  transformers: TransformersModule,
  getExtensionUrl: (path: string) => string,
  device: NerInferenceDevice = 'wasm'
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
  // defaults set at import time.
  const wasmEnv = transformers.env.backends.onnx.wasm;
  if (!wasmEnv) {
    throw new NerProviderUnavailableError(
      'Transformers.js did not expose an onnx.wasm environment to configure.'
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
    device === 'webgpu'
      ? 'ort-wasm-simd-threaded.asyncify'
      : 'ort-wasm-simd-threaded';
  wasmEnv.wasmPaths = {
    mjs: `${runtimeRoot}${wasmFile}.mjs`,
    wasm: `${runtimeRoot}${wasmFile}.wasm`,
  };
  // Extension pages do not have cross-origin isolation, so SharedArrayBuffer
  // is unavailable. Force single-threaded execution to avoid ORT trying to
  // spin up worker threads that would fail to load.
  wasmEnv.numThreads = 1;
  wasmEnv.proxy = false;

  debugLog('[PG:ner] transformers env configured', {
    localModelPath: transformers.env.localModelPath,
    wasmPaths: wasmEnv.wasmPaths,
    numThreads: wasmEnv.numThreads,
    allowRemoteModels: transformers.env.allowRemoteModels,
    allowLocalModels: transformers.env.allowLocalModels,
  });
}
