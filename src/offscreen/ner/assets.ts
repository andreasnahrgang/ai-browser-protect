import {
  NER_DTYPE_FILE_SUFFIX,
  type NerDtype,
  type NerExternalDataAsset,
  type NerModelDefinition,
} from '../../shared/constants';
import type { NerInferenceDevice, NerWebGpuDtype } from '../../shared/message-types';
import { debugLog } from '../debug';
import { NerProviderUnavailableError } from './errors';

export const MODEL_ASSET_ROOT = 'models/';
export const ONNX_RUNTIME_ASSET_ROOT = 'vendor/onnxruntime-web/';

export const REQUIRED_RUNTIME_ASSETS = [
  // CPU/WASM path uses the non-asyncify build; it has the known-good CPU
  // behavior from the q8 fallback path and avoids the asyncify CPU regression.
  'vendor/onnxruntime-web/ort-wasm-simd-threaded.mjs',
  'vendor/onnxruntime-web/ort-wasm-simd-threaded.wasm',
  // WebGPU path requires the asyncify build — that's the one that exports
  // webgpuInit and that ort.webgpu.bundle.min.mjs (bundled inside
  // transformers.js v4) actually references.
  'vendor/onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs',
  'vendor/onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm',
] as const;

/**
 * The only sanctioned network primitive in the extension runtime: a HEAD probe
 * for packaged extension assets. Guarded by the privacy-boundary check, which
 * pins this exact file.
 */
export async function defaultAssetExists(url: string): Promise<boolean> {
  if (!/^https?:|^chrome-extension:|^moz-extension:/i.test(url)) {
    try {
      const requireFn = eval('require') as NodeRequire;
      const fs = requireFn('fs') as typeof import('fs');
      return fs.existsSync(url) && fs.statSync(url).isFile();
    } catch {
      return false;
    }
  }

  try {
    const response = await fetch(url, { method: 'HEAD' });
    return response.ok;
  } catch {
    return false;
  }
}

export function defaultExtensionUrl(path: string): string {
  return chrome.runtime.getURL(path);
}

export async function assertRequiredAssetsAvailable(
  requiredModelAssets: readonly string[],
  getExtensionUrl: (path: string) => string,
  assetExists: (url: string) => Promise<boolean>
): Promise<void> {
  const missing: string[] = [];
  const present: string[] = [];

  for (const path of [...requiredModelAssets, ...REQUIRED_RUNTIME_ASSETS]) {
    const url = getExtensionUrl(path);
    if (await assetExists(url)) {
      present.push(path);
    } else {
      missing.push(path);
    }
  }

  debugLog('[PG:ner] asset check', {
    presentCount: present.length,
    missingCount: missing.length,
    missing,
  });

  if (missing.length > 0) {
    throw new NerProviderUnavailableError(
      `Missing transformer NER assets: ${missing.join(', ')}`
    );
  }
}

export function dtypeForDevice(
  model: NerModelDefinition,
  device: NerInferenceDevice,
  webGpuDtypePreference?: NerWebGpuDtype
): NerDtype {
  if (device !== 'webgpu') return model.wasmDtype ?? 'q8';
  return webGpuDtypePreference ?? model.webGpuDtype ?? 'q8';
}

export function requiredAssetsForDtype(model: NerModelDefinition, dtype: NerDtype): readonly string[] {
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

export function externalDataForDtype(
  model: NerModelDefinition,
  dtype: NerDtype
): readonly NerExternalDataAsset[] | undefined {
  return model.webGpuArtifacts?.[dtype]?.externalData;
}
