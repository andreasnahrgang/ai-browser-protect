import type { PiiSpan, PipelineConfig } from '../shared/protocol/message-types';
import { describePiiSpanProblem } from '../shared/protocol/pii-span-validation';
import type { CompanyRulesUpdateReport, WasmCompanyRule } from '../shared/protocol/company-secrets';
import { normalizeCompanyRulesUpdateReport } from '../shared/protocol/company-secrets';
import { errorMessage } from '../shared/protocol/error-message';
import { byteLength } from '../shared/text-offsets';

// wasm-bindgen generates ES module with:
// - default export: init function (returns Promise<InitOutput>)
// - named exports: detect_pii, detect_pii_with_external_spans, update_company_rules

export type WasmModule = {
  detect_pii(text: string, config_json: string): string;
  detect_pii_with_external_spans(
    text: string,
    config_json: string,
    external_spans_json: string,
  ): string;
  update_company_rules(rules_json: string): string;
};

/** Shape of the wasm-bindgen glue module: the named exports plus its default
 *  initialization function. */
type WasmGlueModule = WasmModule & {
  default(options: { module_or_path: string | Uint8Array }): Promise<unknown>;
};

let wasmModule: WasmModule | null = null;
let initPromise: Promise<void> | null = null;

const extensionAssetUrl = (assetPath: string): string => chrome.runtime.getURL(assetPath);

let resolveWasmAssetUrl: (assetPath: string) => string = extensionAssetUrl;

/** Whether the WASM engine is ready in this document (a load in flight is not). */
export function isWasmLoaded(): boolean {
  return wasmModule !== null;
}

/**
 * Seam for environments without `chrome.runtime` (the Node benchmark): point
 * the packaged wasm lookup at a filesystem root instead of the extension.
 */
export function setWasmAssetUrlResolverForTests(
  resolver: ((assetPath: string) => string) | null,
): void {
  resolveWasmAssetUrl = resolver ?? extensionAssetUrl;
}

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
    // The wasm-bindgen glue is copied next to the compiled module under
    // wasm/; import it from the packaged extension URL so the bundle never
    // references the unshipped crate/pkg source tree.
    const mod: WasmGlueModule = await import(
      /* webpackIgnore: true */ resolveWasmAssetUrl('wasm/privacy_guardrail_wasm.js')
    );

    await mod.default({
      module_or_path: resolveWasmAssetUrl('wasm/privacy_guardrail_wasm_bg.wasm'),
    });

    wasmModule = {
      detect_pii: mod.detect_pii,
      detect_pii_with_external_spans: mod.detect_pii_with_external_spans,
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
 * The single failure contract of the WASM boundary: both entry points throw
 * this. `kind` separates a module that could not load — a transient problem a
 * caller may retry — from output that violates the protocol shape, which is a
 * pipeline bug the caller must fail closed on.
 */
export class WasmBridgeError extends Error {
  constructor(
    readonly kind: 'initialization' | 'malformed-output',
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'WasmBridgeError';
  }
}

/**
 * The module after a successful `ensureWasm()`; throws rather than letting a
 * null slip into the pipeline if initialization ever resolves without loading.
 */
function loadedWasmModule(): WasmModule {
  if (!wasmModule) {
    throw new WasmBridgeError('initialization', 'WASM module is not initialized');
  }
  return wasmModule;
}

/** Load the module and translate load failures into the boundary contract. */
async function readyWasmModule(): Promise<WasmModule> {
  try {
    await ensureWasm();
  } catch (err) {
    throw new WasmBridgeError(
      'initialization',
      `WASM module failed to initialize: ${errorMessage(err)}`,
      { cause: err },
    );
  }
  return loadedWasmModule();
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
 *
 * `config` is the serde wire shape only: caller intent such as `ner_provider`
 * or `ner_model` (part of `DetectionOptions`) is resolved above this boundary
 * and never serialized into the pipeline.
 *
 * Throws {@link WasmBridgeError}: `initialization` when the module cannot be
 * loaded, `malformed-output` when the module reports a failed run, when the
 * returned JSON is unparseable, or when any span violates the `PiiSpan`
 * contract. The offscreen listener answers such a run with
 * `{ok:false,error}`, which `narrowReply` surfaces unchanged as a
 * `BackgroundOperationError`.
 */
export async function detectPii(
  text: string,
  config?: Partial<PipelineConfig>,
  externalNerSpans: PiiSpan[] = [],
): Promise<PiiSpan[]> {
  const module = await readyWasmModule();

  const configJson = config ? JSON.stringify(config) : '';
  const resultJson =
    externalNerSpans.length > 0
      ? module.detect_pii_with_external_spans(text, configJson, JSON.stringify(externalNerSpans))
      : module.detect_pii(text, configJson);
  let parsed: unknown;
  try {
    parsed = JSON.parse(resultJson);
  } catch (err) {
    // Name the boundary: a bare parser message ("Unexpected token") says
    // nothing about which contract broke.
    throw new WasmBridgeError(
      'malformed-output',
      `WASM pipeline returned unparseable spans JSON: ${errorMessage(err)}`,
      { cause: err },
    );
  }
  // The Rust entry points report a failed run as `{error}` so a corrupt
  // computation can never masquerade as a successful empty scan.
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    typeof (parsed as { error?: unknown }).error === 'string'
  ) {
    throw new WasmBridgeError(
      'malformed-output',
      `WASM pipeline failed: ${(parsed as { error: string }).error}`,
    );
  }
  if (!Array.isArray(parsed)) {
    throw new WasmBridgeError(
      'malformed-output',
      'WASM pipeline returned a malformed spans payload',
    );
  }
  assertValidPiiSpans(parsed, text);
  return parsed;
}

// --- per-span validation (trust boundary) ----------------------------------
// The WASM result crosses the module boundary as parsed JSON ("typed" only by
// a cast). A future Rust-side shape change or corrupted output previously
// flowed into providers/vault/storage unchecked — for PII that means
// potentially unredacted text crossing contexts. The bridge now fails closed:
// any malformed span throws before the result reaches a caller.

/**
 * Describe how a raw pipeline span fails the `PiiSpan` contract, or null.
 * The field rules live in the protocol's shared predicate; the bridge adds
 * the one check that needs the input text: offsets cannot run past its end.
 */
export function describeSpanProblem(span: unknown, textByteLength: number): string | null {
  const problem = describePiiSpanProblem(span);
  if (problem !== null) return problem;
  const { end } = span as PiiSpan;
  return end > textByteLength ? `end ${end} exceeds the input byte length ${textByteLength}` : null;
}

/**
 * Validate every span the WASM pipeline returned against the `PiiSpan`
 * contract, treating the input as byte-offset-bearing (the Rust module offsets
 * spans by UTF-8 byte, see crate/src/types.rs).
 *
 * Fails closed: a malformed span throws a {@link WasmBridgeError}
 * (`malformed-output`) and aborts the detection entirely (the offscreen
 * listener answers `{ok:false,error}`, which `narrowReply` surfaces as a
 * `BackgroundOperationError`) instead of letting unchecked offsets/labels
 * behave arbitrarily downstream.
 */
export function assertValidPiiSpans(
  spans: readonly unknown[],
  text: string,
): asserts spans is PiiSpan[] {
  const textByteLength = byteLength(text);
  const problems: string[] = [];
  spans.forEach((span, index) => {
    const problem = describeSpanProblem(span, textByteLength);
    if (problem !== null) problems.push(`#${index}: ${problem}`);
  });
  if (problems.length > 0) {
    throw new WasmBridgeError(
      'malformed-output',
      `WASM pipeline returned ${problems.length} malformed span(s) in a ${spans.length}-span result — failing closed: ${problems.join('; ')}`,
    );
  }
}

/**
 * Update company secret rules in the WASM module and report the outcome
 * (accepted count + per-rule rejections from the Rust pipeline).
 *
 * Throws {@link WasmBridgeError} (`initialization` or `malformed-output`) like
 * the detection entry point. A report whose own `error` field is set is a
 * successful call: the pipeline processed the payload and rejected it.
 */
export async function updateCompanyRules(
  rules: WasmCompanyRule[],
): Promise<CompanyRulesUpdateReport> {
  const reportJson = (await readyWasmModule()).update_company_rules(JSON.stringify(rules));
  let parsed: unknown;
  try {
    parsed = JSON.parse(reportJson);
  } catch (err) {
    throw new WasmBridgeError(
      'malformed-output',
      `WASM returned unparseable company-rules JSON: ${errorMessage(err)}`,
      { cause: err },
    );
  }
  const report = normalizeCompanyRulesUpdateReport(parsed);
  if (!report) {
    throw new WasmBridgeError('malformed-output', 'WASM returned a malformed company-rules report');
  }
  return report;
}
