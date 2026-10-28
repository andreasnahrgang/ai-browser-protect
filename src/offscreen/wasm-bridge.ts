import type { DetectionOptions, PiiSpan } from '../shared/message-types';
import type { CompanyRulesUpdateReport, WasmCompanyRule } from '../shared/company-secrets';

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
 * Caches the module after first load. A failed load resets the cached
 * promise so a transient failure (e.g. a missing asset that appears after
 * an extension update) can be retried without recreating the document.
 */
export async function ensureWasm(): Promise<void> {
  if (wasmModule) return;

  if (initPromise) {
    await initPromise;
    return;
  }

  initPromise = (async () => {
    // The generated wasm-bindgen JS wrapper is bundled into the offscreen entry.
    // Load the compiled WASM from the extension's packaged asset path.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = await import(/* webpackIgnore: true */ '../../crate/pkg/privacy_guardrail_wasm.js');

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

  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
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
  const spans: unknown = JSON.parse(resultJson);
  if (!Array.isArray(spans)) {
    throw new Error('WASM pipeline returned a malformed spans payload');
  }
  return spans as PiiSpan[];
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
 * Update company secret rules in the WASM module and report the outcome
 * (accepted count + per-rule rejections from the Rust pipeline).
 */
export async function updateCompanyRules(rules: WasmCompanyRule[]): Promise<CompanyRulesUpdateReport> {
  await ensureWasm();
  const reportJson = wasmModule!.update_company_rules(JSON.stringify(rules));
  try {
    const report = JSON.parse(reportJson) as CompanyRulesUpdateReport;
    if (typeof report.accepted !== 'number' || !Array.isArray(report.rejected)) {
      throw new Error('malformed report');
    }
    return report;
  } catch {
    return {
      accepted: 0,
      rejected: [],
      error: 'WASM returned an unparseable company-rules report',
    };
  }
}