'use strict';

// @huggingface/transformers sets a jsDelivr CDN fallback for ONNX Runtime
// wasmPaths at module load time. The extension always points wasmPaths at
// packaged chrome-extension:// assets, and Chrome Web Store MV3 rejects any
// externally hosted executable code reference in the bundle.
const TRANSFORMERS_CDN_FALLBACK =
  /\s*if\s*\(\s*ONNX_ENV\.wasm\s*\)\s*\{\s*if\s*\(\s*(?:\/\/[^\n]*\n\s*)?!\(\s*typeof ServiceWorkerGlobalScope[\s\S]*?const wasmPathPrefix\s*=\s*`https:\/\/cdn\.jsdelivr\.net\/npm\/onnxruntime-web@\$\{\s*ONNX_ENV\.versions\.web\s*\}\/dist\/`\s*;[\s\S]*?\n\s*\}\s*\n\s*ONNX_ENV\.wasm\.proxy\s*=\s*false\s*;?\s*\}/;

const CDN_FALLBACK =
  /cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh/i;

function stripExternalWasmFallback(source, label = '<source>') {
  const text = typeof source === 'string' ? source : String(source);
  if (!CDN_FALLBACK.test(text)) return text;

  const replaced = text.replace(
    TRANSFORMERS_CDN_FALLBACK,
    '\n  if (ONNX_ENV.wasm) {\n    ONNX_ENV.wasm.proxy = false;\n  }'
  );
  if (CDN_FALLBACK.test(replaced)) {
    throw new Error(
      `${label}: unresolved external runtime CDN fallback (${replaced.match(CDN_FALLBACK)[0]}); review the bundled module before changing the transform`
    );
  }
  return replaced;
}

module.exports = { stripExternalWasmFallback, CDN_FALLBACK };
