const { stripExternalWasmFallback } = require('../../scripts/strip-external-wasm-fallback');

describe('stripExternalWasmFallback', () => {
  test('removes the transformers jsDelivr wasmPaths fallback without changing local proxy behaviour', () => {
    const source = `
  if (ONNX_ENV.wasm) {
    if (
      // @ts-ignore Cannot find name 'ServiceWorkerGlobalScope'.ts(2304)
      !(typeof ServiceWorkerGlobalScope !== "undefined" && self instanceof ServiceWorkerGlobalScope) && ONNX_ENV.versions?.web && !ONNX_ENV.wasm.wasmPaths
    ) {
      const wasmPathPrefix = \`https://cdn.jsdelivr.net/npm/onnxruntime-web@\${ONNX_ENV.versions.web}/dist/\`;
      ONNX_ENV.wasm.wasmPaths = apis.IS_SAFARI ? { mjs: \`\${wasmPathPrefix}ort-wasm-simd-threaded.mjs\`, wasm: \`\${wasmPathPrefix}ort-wasm-simd-threaded.wasm\` } : { mjs: \`\${wasmPathPrefix}ort-wasm-simd-threaded.asyncify.mjs\`, wasm: \`\${wasmPathPrefix}ort-wasm-simd-threaded.asyncify.wasm\` };
    }
    ONNX_ENV.wasm.proxy = false;
  }
`;
    const transformed = stripExternalWasmFallback(source, 'transformers.web.js');
    expect(transformed).not.toMatch(/cdn\.jsdelivr\.net/i);
    expect(transformed).toContain('ONNX_ENV.wasm.proxy = false;');
    expect(transformed).not.toContain('wasmPathPrefix');
  });

  test('passes through modules with no external CDN fallback', () => {
    const source = 'const wasmPaths = { mjs: "vendor/ort.mjs", wasm: "vendor/ort.wasm" };';
    expect(stripExternalWasmFallback(source, 'local.js')).toBe(source);
  });

  test('rejects an unknown external CDN reference instead of silently shipping it', () => {
    expect(() =>
      stripExternalWasmFallback(
        'const cdn = "https://cdn.jsdelivr.net/npm/other@1.0.0/index.js";',
        'unknown.js'
      )
    ).toThrow(/unresolved external runtime CDN fallback/);
  });
});
