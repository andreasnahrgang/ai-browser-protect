// WASM module type declarations for wasm-bindgen generated modules
// wasm-bindgen generates modules with a default export (init function) and named exports

interface WasmModuleExports {
  // Default export is the initialization function
  default: (options: { module_or_path: Uint8Array | string }) => Promise<void>;
  // Named exports
  init: () => void;
  detect_pii: (text: string, config_json: string) => string;
  detect_pii_with_external_spans: (text: string, config_json: string, external_spans_json: string) => string;
  is_ner_ready: () => boolean;
  default_config: () => string;
  update_company_rules: (rules_json: string) => string;
  detect_company_cells: (cells_json: string, rules_json: string) => string;
}

// Declare module for any path ending with privacy_guardrail_wasm.js
declare module '*privacy_guardrail_wasm.js' {
  // Module namespace object has both default and named exports
  const mod: WasmModuleExports & { default: WasmModuleExports['default'] };
  export default mod.default;
  export const init: WasmModuleExports['init'];
  export const detect_pii: WasmModuleExports['detect_pii'];
  export const detect_pii_with_external_spans: WasmModuleExports['detect_pii_with_external_spans'];
  export const is_ner_ready: WasmModuleExports['is_ner_ready'];
  export const default_config: WasmModuleExports['default_config'];
  export const update_company_rules: WasmModuleExports['update_company_rules'];
  export const detect_company_cells: WasmModuleExports['detect_company_cells'];
}

// Also declare for the specific relative path
declare module '../../crate/pkg/privacy_guardrail_wasm.js' {
  const mod: WasmModuleExports & { default: WasmModuleExports['default'] };
  export default mod.default;
  export const init: WasmModuleExports['init'];
  export const detect_pii: WasmModuleExports['detect_pii'];
  export const detect_pii_with_external_spans: WasmModuleExports['detect_pii_with_external_spans'];
  export const is_ner_ready: WasmModuleExports['is_ner_ready'];
  export const default_config: WasmModuleExports['default_config'];
  export const update_company_rules: WasmModuleExports['update_company_rules'];
  export const detect_company_cells: WasmModuleExports['detect_company_cells'];
}