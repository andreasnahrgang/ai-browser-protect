/* Static stand-in for the wasm-bindgen glue, loaded through the dynamic-import
 * seam in wasm-bridge.ts. `__esModule` makes CJS require and ESM interop agree
 * on the default export, so the bridge sees the same shape either way. */
Object.defineProperty(exports, '__esModule', { value: true });

exports.default = async function init() {};

exports.detect_pii = function detectPii() {
  return '[]';
};

exports.detect_pii_with_external_spans = function detectPiiWithExternalSpans() {
  return '[]';
};

exports.update_company_rules = function updateCompanyRules() {
  return '{"accepted":0,"rejected":[]}';
};
