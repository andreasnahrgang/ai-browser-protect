import type { DetectionOptions, PiiSpan } from '../shared/message-types';
import type { WasmCompanyRule } from '../shared/company-secrets';

// wasm-bindgen generates ES module with:
// - default export: init function (returns Promise<InitOutput>)
// - named exports: detect_pii, detect_pii_with_external_spans, is_ner_ready, default_config, update_company_rules, init

type WasmModule = {
  init(): void;
  detect_pii(text: string, config_json: string): string;
  detect_pii_with_external_spans(text: string, config_json: string, external_spans_json: string): string;
  is_ner_ready(): boolean;
  default_config(): string;
  update_company_rules(rules_json: string): string;
};

let wasmModule: WasmModule | null = null;
let initPromise: Promise<void> | null = null;

/**
 * Load and initialize the WASM module.
 * Caches the module after first load.
 */
export async function ensureWasm(): Promise<void> {
  if (wasmModule) return;

  if (initPromise) {
    await initPromise;
    return;
  }

  initPromise = (async () => {
    // The generated wasm-bindgen JS wrapper ships as a static asset next to the
    // binary; load it from the extension URL at runtime (webpackIgnore keeps
    // webpack from rewriting the specifier).
    const mod = await import(
      /* webpackIgnore: true */ chrome.runtime.getURL('wasm/privacy_guardrail_wasm.js')
    );
    
    // Initialize the WASM module
    await mod.default({
      module_or_path: chrome.runtime.getURL('wasm/privacy_guardrail_wasm_bg.wasm'),
    });
    
    // Build the WasmModule interface from the named exports
    wasmModule = {
      init: mod.init,
      detect_pii: mod.detect_pii,
      detect_pii_with_external_spans: mod.detect_pii_with_external_spans,
      is_ner_ready: mod.is_ner_ready,
      default_config: mod.default_config,
      update_company_rules: mod.update_company_rules,
    };
  })();

  await initPromise;
}

/**
 * Run PII detection on text via the WASM pipeline.
 */
export async function detectPii(
  text: string,
  config?: DetectionOptions,
  externalNerSpans: PiiSpan[] = []
): Promise<PiiSpan[]> {
  await ensureWasm();

  const configJson = config ? JSON.stringify(config) : '';
  const resultJson =
    externalNerSpans.length > 0
      ? wasmModule!.detect_pii_with_external_spans(
          text,
          configJson,
          JSON.stringify(externalNerSpans)
        )
      : wasmModule!.detect_pii(text, configJson);
  return JSON.parse(resultJson) as PiiSpan[];
}

/**
 * Check if the NER model is loaded in the WASM module.
 */
export async function isNerReady(): Promise<boolean> {
  await ensureWasm();
  return wasmModule!.is_ner_ready();
}

/**
 * Get the default pipeline configuration from WASM.
 */
export async function getDefaultConfig(): Promise<Required<Omit<DetectionOptions, 'ner_provider'>>> {
  await ensureWasm();
  const json = wasmModule!.default_config();
  return JSON.parse(json) as Required<Omit<DetectionOptions, 'ner_provider'>>;
}

/**
 * Update company secret rules in the WASM module.
 */
export async function updateCompanyRules(
  rules: WasmCompanyRule[],
): Promise<{ success: boolean; applied?: number; errors?: string[] }> {
  await ensureWasm();
  const raw = wasmModule!.update_company_rules(JSON.stringify(rules));
  let parsed: { success?: boolean; applied?: number; errors?: string[] };
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    throw new Error('WASM returned an invalid company-rule result');
  }
  if (parsed.success !== true) {
    throw new Error(parsed.errors?.join('; ') ?? 'WASM rejected the company-rule bundle');
  }
  return { success: true, applied: parsed.applied };
}