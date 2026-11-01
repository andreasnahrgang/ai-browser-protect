import type { DetectionOptions, EntityType, PiiSpan } from '../shared/message-types';
import { ENTITY_TYPES } from '../shared/message-types';
import type { CompanyRulesUpdateReport, WasmCompanyRule } from '../shared/company-secrets';

// wasm-bindgen generates ES module with:
// - default export: init function (returns Promise<InitOutput>)
// - named exports: detect_pii, detect_pii_with_external_spans, default_config, update_company_rules, init

export type WasmModule = {
  init(): void;
  detect_pii(text: string, config_json: string): string;
  detect_pii_with_external_spans(
    text: string,
    config_json: string,
    external_spans_json: string,
  ): string;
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
 * Test seam: inject (or clear) the loaded WASM module so the validation layer
 * can be exercised without compiling the Rust crate. Cleared state mirrors a
 * fresh document.
 */
export function setWasmModuleForTests(module: WasmModule | null): void {
  wasmModule = module;
  initPromise = module ? Promise.resolve() : null;
}

/**
 * Run PII detection on text via the WASM pipeline.
 */
export async function detectPii(
  text: string,
  config?: DetectionOptions,
  externalNerSpans: PiiSpan[] = [],
): Promise<PiiSpan[]> {
  await ensureWasm();

  const configJson = config ? JSON.stringify(config) : '';
  const resultJson =
    externalNerSpans.length > 0
      ? wasmModule!.detect_pii_with_external_spans(
          text,
          configJson,
          JSON.stringify(externalNerSpans),
        )
      : wasmModule!.detect_pii(text, configJson);
  const spans: unknown = JSON.parse(resultJson);
  if (!Array.isArray(spans)) {
    throw new Error('WASM pipeline returned a malformed spans payload');
  }
  assertValidPiiSpans(spans, text);
  return spans as PiiSpan[];
}

// --- per-span validation (trust boundary, Phase R2.3) -----------------------
// The WASM result crosses the module boundary as parsed JSON ("typed" only by
// a cast). A future Rust-side shape change or corrupted output previously
// flowed into providers/vault/storage unchecked — for PII that means
// potentially unredacted text crossing contexts. The bridge now fails closed:
// any malformed span turns the detection into an error result.

const KNOWN_SPAN_ENTITY_TYPES: ReadonlySet<string> = new Set<string>(ENTITY_TYPES);
const KNOWN_SPAN_SOURCES: ReadonlySet<string> = new Set<string>(['regex', 'ner', 'manual']);
const textEncoder = new TextEncoder();

function isSpanRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function byteLengthOf(text: string): number {
  return textEncoder.encode(text).length;
}

/** Describe how a raw pipeline span fails the `PiiSpan` contract, or null. */
export function describeSpanProblem(span: unknown, textByteLength: number): string | null {
  if (!isSpanRecord(span)) return 'span is not an object';
  const { start, end, entity_type, score, text, source, inCodeBlock, nerRawLabel } = span;

  if (typeof start !== 'number' || !Number.isInteger(start) || start < 0) {
    return `start is not a non-negative integer (${JSON.stringify(start)})`;
  }
  if (typeof end !== 'number' || !Number.isInteger(end) || end < 0) {
    return `end is not a non-negative integer (${JSON.stringify(end)})`;
  }
  if (start >= end) return `offsets are not ordered (start ${start} >= end ${end})`;
  if (end > textByteLength) {
    return `end ${end} exceeds the input byte length ${textByteLength}`;
  }
  if (typeof entity_type !== 'string' || !KNOWN_SPAN_ENTITY_TYPES.has(entity_type)) {
    return `unknown entity_type (${JSON.stringify(entity_type)})`;
  }
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1) {
    return `score is not a finite number in [0, 1] (${JSON.stringify(score)})`;
  }
  if (typeof text !== 'string') return 'text is not a string';
  if (typeof source !== 'string' || !KNOWN_SPAN_SOURCES.has(source)) {
    return `unknown source (${JSON.stringify(source)})`;
  }
  if (inCodeBlock !== undefined && typeof inCodeBlock !== 'boolean') {
    return 'inCodeBlock is present but not a boolean';
  }
  if (nerRawLabel !== undefined && typeof nerRawLabel !== 'string') {
    return 'nerRawLabel is present but not a string';
  }
  return null;
}

/**
 * Validate every span the WASM pipeline returned against the `PiiSpan`
 * contract, treating the input as byte-offset-bearing (the Rust module offsets
 * spans by UTF-8 byte, see crate/src/types.rs).
 *
 * Fails closed: a malformed span aborts the detection entirely (the caller's
 * error path yields an error PII_RESULT payload with empty spans) instead of
 * letting unchecked offsets/labels behave arbitrarily downstream.
 */
export function assertValidPiiSpans(spans: readonly unknown[], text: string): void {
  const textByteLength = byteLengthOf(text);
  const problems: string[] = [];
  spans.forEach((span, index) => {
    const problem = describeSpanProblem(span, textByteLength);
    if (problem !== null) problems.push(`#${index}: ${problem}`);
  });
  if (problems.length > 0) {
    throw new Error(
      `WASM pipeline returned ${problems.length} malformed span(s) in a ${spans.length}-span result — failing closed: ${problems.join('; ')}`,
    );
  }
}

/**
 * Update company secret rules in the WASM module and report the outcome
 * (accepted count + per-rule rejections from the Rust pipeline).
 */
export async function updateCompanyRules(
  rules: WasmCompanyRule[],
): Promise<CompanyRulesUpdateReport> {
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
