import type {
  CompanyRulesUpdateReport,
  CompanySecretsRuleSummary,
  WasmCompanyRule,
} from './company-secrets';
import type { CompanySecretsStatus } from '../company-secrets/status';
import type { SystemCheckResult } from './system-check';
import type { PassiveSystemSignals } from './system-compatibility-policy';
import type { EntityType } from './entity-types';
import type {
  AllowlistEntry,
  CancelDetectionBehavior,
  CatalogNerModelKey,
  NerProviderMode,
  NerWebGpuDtype,
} from './settings-types';
import type { NerFailureState, NerRuntimeState } from './ner-runtime-state';

/** Detection source — which pipeline stage produced this span. */
export const DETECTION_SOURCES = ['regex', 'ner', 'manual'] as const;
export type DetectionSource = (typeof DETECTION_SOURCES)[number];

/** Runtime companion to {@link DetectionSource} for span-boundary checks. */
export function isDetectionSource(value: unknown): value is DetectionSource {
  return typeof value === 'string' && (DETECTION_SOURCES as readonly string[]).includes(value);
}

/**
 * A detected PII span returned from the WASM module.
 *
 * Case rule: fields mirroring the Rust serde struct (`start`, `end`,
 * `entity_type`, `score`, `text`, `source`) stay snake_case because that is
 * what the pipeline serializes; fields the TS layer adds afterwards
 * (`inCodeBlock`, `nerRawLabel`) are camelCase. New wire-only shapes take a
 * `Wire` type-name suffix (as `WasmCompanyRule` does) so the Rust boundary is
 * visible at the type name.
 */
export interface PiiSpan {
  /** UTF-8 byte offset into the original text (not a UTF-16 string index). */
  start: number;
  /** UTF-8 byte offset; exclusive. */
  end: number;
  entity_type: EntityType;
  score: number;
  text: string;
  source: DetectionSource;
  /** Set by the pipeline when skipCodeBlocks is true and the span's start lies inside a code region. */
  inCodeBlock?: boolean;
  /** For NER-sourced spans: the raw model label before it was mapped to entity_type. Debug aid only. */
  nerRawLabel?: string;
  /**
   * Final replacement for a company-secret span whose rule carried a
   * `replacementTemplate`. The Rust engine expands `$1`/`$name` captures, so
   * this is ready to render. Absent means the normal vault placeholder logic
   * applies.
   */
  replacement?: string;
  /** Rule-provided overlay label. Company-secret spans only. */
  display_label?: string;
  /** Rule-provided advisory severity. Company-secret spans only. */
  severity?: 'high' | 'medium' | 'low';
}

/**
 * Pipeline configuration sent to the WASM module.
 *
 * A pure wire shape: every field mirrors the Rust serde config, so all stay
 * snake_case (unlike the camelCase fields the TS pipeline adds to `PiiSpan`).
 */
export interface PipelineConfig {
  min_confidence: number;
  context_boost: number;
  context_window: number;
}

// 'cpu' only occurs in the Node benchmark harness (onnxruntime-node has no
// wasm EP); the extension itself runs 'wasm' or 'webgpu'. The tuple is the
// source so runtime validation checks the same vocabulary the type names.
export const NER_INFERENCE_DEVICES = ['wasm', 'webgpu', 'cpu'] as const;
export type NerInferenceDevice = (typeof NER_INFERENCE_DEVICES)[number];

export interface NerTimingInfo {
  totalMs: number;
  loadMs?: number;
  inferenceMs?: number;
  chunkCount?: number;
  textBytes?: number;
  wasCold?: boolean;
}

/**
 * Wall-clock breakdown of one detection pass as it crosses contexts.
 *
 * The content and overlay layers only display the total, but they carry the
 * whole shape so a new timing field needs one declaration rather than one at
 * every hop.
 */
export interface DetectionTimings {
  totalMs: number;
  /** Share of `totalMs` spent in the external NER model, when it ran. */
  nerMs?: number;
}

export interface NerStatus {
  mode: NerProviderMode;
  state: NerRuntimeState;
  model?: CatalogNerModelKey;
  modelLabel?: string;
  device?: NerInferenceDevice;
  message?: string;
  timings?: NerTimingInfo;
}

/**
 * Detection options a caller may request for one run.
 *
 * These are *caller intent*, not authority: a sender can ask for a provider,
 * model and WebGPU dtype, but never for detector thresholds. Persisted
 * settings own `min_confidence`, `context_boost` and `context_window`, and
 * `detectionOptionsFromSettings` produces the {@link ResolvedDetectionOptions}
 * the pipeline actually runs with.
 */
export interface DetectionOptions {
  ner_provider?: NerProviderMode;
  ner_model?: CatalogNerModelKey;
  /** WebGPU precision preference — ignored on the wasm fallback path. */
  ner_webgpu_dtype?: NerWebGpuDtype;
}

/**
 * The fully resolved config the background hands to the offscreen pipeline:
 * caller intent plus the detector thresholds settings own.
 */
export interface ResolvedDetectionOptions extends PipelineConfig {
  ner_provider: NerProviderMode;
  ner_model: CatalogNerModelKey;
  ner_webgpu_dtype: NerWebGpuDtype;
}

// --- Chrome runtime message types ---

export interface DetectPiiRequest {
  type: 'DETECT_PII';
  payload: {
    text: string;
    requestId: string;
    config?: DetectionOptions;
    /**
     * Scope of the context that minted `requestId`. Callers do not know their
     * tab/frame identity, so they leave it out; the background sets it when
     * forwarding, and the offscreen executor refuses a request without it.
     */
    ownerScope?: string;
  };
}

export interface CancelDetectionRequest {
  type: 'CANCEL_DETECTION';
  payload: {
    requestId: string;
    /** Scope recorded for the detection. Callers omit it; the background sets it. */
    ownerScope?: string;
  };
}

/**
 * A detection as the background forwards it to the offscreen executor.
 *
 * The caller-facing shapes leave `ownerScope` open because content scripts do
 * not know their tab/frame identity. The background resolves it from the
 * sender and always sets it, so the executor's contract can require it. The
 * same resolution applies to `config`: forwarding always carries the
 * fully-resolved options, never the caller's intent payload.
 */
export interface ForwardedDetectPiiRequest extends DetectPiiRequest {
  payload: DetectPiiRequest['payload'] & {
    config: ResolvedDetectionOptions;
    ownerScope: string;
  };
}

/** A cancellation as the background forwards it to the offscreen executor. */
export interface ForwardedCancelDetectionRequest extends CancelDetectionRequest {
  payload: CancelDetectionRequest['payload'] & { ownerScope: string };
}

export interface DetectionCanceledResponse {
  type: 'DETECTION_CANCELED';
  payload: {
    requestId: string;
  };
}

export function detectionCanceledResponse(requestId: string): DetectionCanceledResponse {
  return {
    type: 'DETECTION_CANCELED',
    payload: { requestId },
  };
}

/**
 * Why Local AI did not contribute to a detection run.
 *
 * Present on a result only when NER was expected to run: the spans then come
 * from pattern detection alone. `unavailable` means no provider could be built
 * (missing runtime or model assets); `failed` means the provider threw.
 */
export interface NerRunFailure {
  state: NerFailureState;
  message?: string;
}

export interface PiiResultResponse {
  type: 'PII_RESULT';
  payload: {
    requestId: string;
    spans: PiiSpan[];
    timings?: DetectionTimings;
    /**
     * Set when this run degraded to pattern detection. Consumers must not
     * present the result as a complete scan — an empty span list especially
     * must not read as "no personal data found".
     */
    nerFailure?: NerRunFailure;
    /**
     * The Local AI runtime status this run produced. Carrying it on the reply
     * lets the background persist the model the pipeline actually resolved to
     * without asking the detection document again — a status read there would
     * nest another offscreen operation inside the run that just completed.
     */
    nerStatus?: NerStatus;
  };
}

export interface GetNerStatusRequest {
  type: 'GET_NER_STATUS';
  payload?: {
    config?: DetectionOptions;
  };
}

export interface NerStatusResponse {
  type: 'NER_STATUS';
  payload: NerStatus;
}

/**
 * Read the last Local AI runtime status the background recorded.
 *
 * The detection document reports every transition, and the background keeps the
 * latest one; this route answers from that record instead of opening the
 * document. Use it for surfaces that only render a pill — asking the live
 * {@link GetNerStatusRequest} route would boot the pipeline to answer. Callers
 * that just ran it (the popup self-test) can still take the live read.
 */
export interface GetCachedNerStatusRequest {
  type: 'GET_CACHED_NER_STATUS';
}

/**
 * Ask whether the offscreen WASM engine is loaded — the popup's `wasm` pill.
 *
 * This is a status question, not a detection: the background answers "not
 * loaded" without a detection document open rather than creating one, because
 * answering the pill must not load the engine.
 */
export interface GetWasmStatusRequest {
  type: 'GET_WASM_STATUS';
}

export interface WasmStatusResponse {
  type: 'WASM_STATUS';
  payload: {
    loaded: boolean;
  };
}

/**
 * Lightweight liveness probe used by the service worker to confirm that
 * the offscreen document's `onMessage` listener has attached after
 * `chrome.offscreen.createDocument` resolved (the document's JS loads
 * asynchronously, so a freshly created document can briefly throw
 * "Receiving end does not exist" on forwarded messages).
 */
export interface OffscreenPingRequest {
  type: 'OFFSCREEN_PING';
}

export interface OffscreenPongResponse {
  type: 'OFFSCREEN_PONG';
  payload: {
    /**
     * URL of the document that answered. Chrome gives every offscreen document
     * the same onMessage channel, so a bare liveness pong cannot tell the
     * detection document from the system-check one.
     */
    url: string;
  };
}

/**
 * Pushed from the offscreen document whenever the in-memory NER status
 * transitions (idle → loading → ready/unavailable). Popup / options pages
 * subscribe to keep their pills in sync without polling.
 */
export interface NerStatusChangedBroadcast {
  type: 'NER_STATUS_CHANGED';
  payload: NerStatus;
}

export interface OpenOptionsPageRequest {
  type: 'OPEN_OPTIONS_PAGE';
  payload: { url: string };
}

/**
 * Wire shape of the passive system-check result.
 *
 * This is the stored record itself: the background already sends the
 * `SystemCheckResult` it persisted, so aliasing keeps the protocol and the
 * storage schema from drifting (a new stored field reaches every consumer
 * through the compiler instead of being silently dropped at the boundary).
 */
export type SystemCompatibilityStatus = SystemCheckResult;

export interface GetSystemCompatibilityStatusRequest {
  type: 'GET_SYSTEM_COMPATIBILITY_STATUS';
}

export interface SystemCompatibilityStatusResponse {
  type: 'SYSTEM_COMPATIBILITY_STATUS';
  payload: SystemCompatibilityStatus;
}

export interface SetLocalAiDetectionRequest {
  type: 'SET_LOCAL_AI_DETECTION';
  payload: { enabled: boolean };
}

export interface WarmupLocalAiRequest {
  type: 'WARM_UP_LOCAL_AI';
  payload?: {
    config?: DetectionOptions;
  };
}

export interface SupportedPageActivityRequest {
  type: 'SUPPORTED_PAGE_ACTIVITY';
  payload: {
    visible: boolean;
  };
}

/**
 * The two settings a content script owns: the allowlist and an explicit
 * cancel decision. The payload must name at least one of them, so an empty
 * patch cannot reach storage. `allowlist` is the caller's complete list and
 * replaces the stored one — it is not a delta. Both writes go through the
 * background so every settings change that reaches storage is
 * caller-policy-gated; the content script never writes the settings record
 * itself.
 */
export interface UpdateContentSettingsRequest {
  type: 'UPDATE_CONTENT_SETTINGS';
  payload:
    | { allowlist: AllowlistEntry[]; cancelDetectionBehavior?: CancelDetectionBehavior }
    | { allowlist?: AllowlistEntry[]; cancelDetectionBehavior: CancelDetectionBehavior };
}

export interface DismissCriticalLocalAiModalRequest {
  type: 'DISMISS_CRITICAL_LOCAL_AI_MODAL';
}

export interface CollectSystemSignalsRequest {
  type: 'COLLECT_SYSTEM_SIGNALS';
}

export interface RerunSystemCheckRequest {
  type: 'RE_RUN_SYSTEM_CHECK';
}

export interface SystemCheckRerunResultResponse {
  type: 'SYSTEM_CHECK_RERUN_RESULT';
  payload: SystemCompatibilityStatus;
  /**
   * True when the freshly-collected status recommends auto-disabling Local AI
   * and Local AI is currently enabled (not already off, not via override). The
   * caller must obtain user confirmation and then send
   * APPLY_CRITICAL_RECOMMENDATION before the recommendation takes effect.
   */
  pendingCriticalRecommendation: boolean;
}

export interface ApplyCriticalRecommendationRequest {
  type: 'APPLY_CRITICAL_RECOMMENDATION';
  payload: { accepted: boolean };
}

/**
 * Wire-level ack for background requests whose outcome carries no data
 * (OPEN_OPTIONS_PAGE, SUPPORTED_PAGE_ACTIVITY, UPDATE_CONTENT_SETTINGS).
 * Deliberately not a `Message`
 * member: these replies are payload-less, so wrapping them in a discriminant
 * would invent wire traffic no field needs.
 */
export interface OperationAcknowledged {
  ok: true;
}

/**
 * Reply to DISMISS_CRITICAL_LOCAL_AI_MODAL: the post-dismiss system check
 * state, reusing the system-check payload shape (no extra discriminant — the
 * content script already knows what it asked for). Nothing stored is not a
 * success payload: the mutator reports it through the failure reply.
 */
export interface DismissCriticalLocalAiModalResponse {
  ok: true;
  payload: SystemCompatibilityStatus;
}

/**
 * Failure reply for every request. A handler that throws, a reply whose
 * discriminant does not belong to the request, and a producer-detected
 * failure (a crashed detection, an unreachable WASM engine, a failed signal
 * collection) all arrive as this shape; consumers never inspect an errored
 * reply carrying its own payload. `UPDATE_COMPANY_RULES_RESULT` is the one
 * exception on the wire: its report embeds a pipeline error, which
 * {@link narrowReply} folds into this envelope before a caller sees it.
 */
export interface BackgroundOperationError {
  ok: false;
  error: string;
}

/** Ad-hoc (non-discriminated) replies a background handler may send. */
export type BackgroundAckResponse =
  OperationAcknowledged | DismissCriticalLocalAiModalResponse | BackgroundOperationError;

export interface SystemSignalsResponse {
  type: 'SYSTEM_SIGNALS';
  payload: PassiveSystemSignals;
}

/**
 * Asks a supported page how its protection is currently doing. Answered by
 * the content script; the popup is the only caller.
 */
export interface GetPageProtectionStateRequest {
  type: 'GET_PAGE_PROTECTION_STATE';
}

/**
 * How a supported page's message box was last found.
 *
 * `adapter` is the intended case. `generic` means the site's markup no longer
 * matches what the extension knows and the page's own paste target was used
 * instead — protection held, on a guess. `none` means it did not. `null` says
 * no paste has asked yet.
 */
export const COMPOSER_MATCH_STATES = ['adapter', 'generic', 'none'] as const;
export type ComposerMatchState = (typeof COMPOSER_MATCH_STATES)[number];

export interface PageProtectionStateResponse {
  type: 'PAGE_PROTECTION_STATE';
  payload: {
    composerMatch: ComposerMatchState | null;
  };
}

/**
 * Asks the background for the local Company Secrets state. The reply carries
 * the persisted, content-free status plus the active rules for the options
 * page's read-only list; the request itself never carries a sample.
 */
export interface GetCompanySecretsStatusRequest {
  type: 'GET_COMPANY_SECRETS_STATUS';
}

export interface CompanySecretsStatusResponse {
  type: 'COMPANY_SECRETS_STATUS';
  payload: {
    status: CompanySecretsStatus | null;
    rules: CompanySecretsRuleSummary[];
  };
}

export interface UpdateCompanyRulesRequest {
  type: 'UPDATE_COMPANY_RULES';
  payload: {
    rules: WasmCompanyRule[];
  };
}

/**
 * Wire reply for a company-rules update.
 *
 * The payload is the report the background already builds — how many rules
 * the Rust pipeline now carries, the per-rule rejections (invalid regex /
 * unsupported entity type), and an optional pipeline error — so aliasing keeps
 * the protocol and the update pipeline from drifting.
 */
export interface UpdateCompanyRulesResultResponse {
  type: 'UPDATE_COMPANY_RULES_RESULT';
  payload: CompanyRulesUpdateReport;
}

/** Reply shape for a rule update that never reached the WASM pipeline. */
export function companyRulesErrorResponse(error: string): UpdateCompanyRulesResultResponse {
  return {
    type: 'UPDATE_COMPANY_RULES_RESULT',
    payload: { accepted: 0, rejected: [], error },
  };
}

export type Message =
  | DetectPiiRequest
  | CancelDetectionRequest
  | DetectionCanceledResponse
  | PiiResultResponse
  | GetNerStatusRequest
  | NerStatusResponse
  | GetCachedNerStatusRequest
  | NerStatusChangedBroadcast
  | GetWasmStatusRequest
  | WasmStatusResponse
  | OffscreenPingRequest
  | OffscreenPongResponse
  | OpenOptionsPageRequest
  | GetSystemCompatibilityStatusRequest
  | SystemCompatibilityStatusResponse
  | SetLocalAiDetectionRequest
  | WarmupLocalAiRequest
  | SupportedPageActivityRequest
  | UpdateContentSettingsRequest
  | DismissCriticalLocalAiModalRequest
  | CollectSystemSignalsRequest
  | SystemSignalsResponse
  | RerunSystemCheckRequest
  | SystemCheckRerunResultResponse
  | ApplyCriticalRecommendationRequest
  | GetPageProtectionStateRequest
  | PageProtectionStateResponse
  | GetCompanySecretsStatusRequest
  | CompanySecretsStatusResponse
  | UpdateCompanyRulesRequest
  | UpdateCompanyRulesResultResponse;

/**
 * Runtime registry of every `Message` discriminant — the type system knows
 * the union, but `onMessage` sees untyped bytes over `chrome.runtime`, so the
 * guard below needs the list too. The golden-message test keeps this in sync
 * with the union (a member added without a registry entry fails the suite).
 */
export const MESSAGE_DISCRIMINANTS = [
  'DETECT_PII',
  'CANCEL_DETECTION',
  'DETECTION_CANCELED',
  'PII_RESULT',
  'GET_NER_STATUS',
  'NER_STATUS',
  'GET_CACHED_NER_STATUS',
  'NER_STATUS_CHANGED',
  'GET_WASM_STATUS',
  'WASM_STATUS',
  'OFFSCREEN_PING',
  'OFFSCREEN_PONG',
  'OPEN_OPTIONS_PAGE',
  'GET_SYSTEM_COMPATIBILITY_STATUS',
  'SYSTEM_COMPATIBILITY_STATUS',
  'SET_LOCAL_AI_DETECTION',
  'WARM_UP_LOCAL_AI',
  'SUPPORTED_PAGE_ACTIVITY',
  'UPDATE_CONTENT_SETTINGS',
  'DISMISS_CRITICAL_LOCAL_AI_MODAL',
  'COLLECT_SYSTEM_SIGNALS',
  'SYSTEM_SIGNALS',
  'RE_RUN_SYSTEM_CHECK',
  'SYSTEM_CHECK_RERUN_RESULT',
  'APPLY_CRITICAL_RECOMMENDATION',
  'GET_PAGE_PROTECTION_STATE',
  'PAGE_PROTECTION_STATE',
  'GET_COMPANY_SECRETS_STATUS',
  'COMPANY_SECRETS_STATUS',
  'UPDATE_COMPANY_RULES',
  'UPDATE_COMPANY_RULES_RESULT',
] as const satisfies readonly Message['type'][];

/**
 * Discriminants owned by the background service worker. The inbound listener
 * derives its ownership check from this list, and the router table
 * (`BACKGROUND_HANDLERS`) is typed as exhaustive over it, so a new message
 * cannot silently fall through with no reply.
 */
export const BACKGROUND_REQUEST_TYPES = [
  'DETECT_PII',
  'CANCEL_DETECTION',
  'GET_NER_STATUS',
  'GET_CACHED_NER_STATUS',
  'GET_WASM_STATUS',
  'OPEN_OPTIONS_PAGE',
  'GET_SYSTEM_COMPATIBILITY_STATUS',
  'SET_LOCAL_AI_DETECTION',
  'WARM_UP_LOCAL_AI',
  'SUPPORTED_PAGE_ACTIVITY',
  'UPDATE_CONTENT_SETTINGS',
  'DISMISS_CRITICAL_LOCAL_AI_MODAL',
  'RE_RUN_SYSTEM_CHECK',
  'APPLY_CRITICAL_RECOMMENDATION',
  'GET_COMPANY_SECRETS_STATUS',
] as const satisfies readonly Message['type'][];

export type BackgroundRequestType = (typeof BACKGROUND_REQUEST_TYPES)[number];

/**
 * Request discriminant → the single success reply shape its owning context
 * sends. Three channels share this map: the background service worker, the
 * offscreen document, and content scripts ({@link TAB_REQUEST_TYPES}, which
 * only {@link TabRequestType} senders can reach). Failures are not part of
 * this map: every reply may instead be a {@link BackgroundOperationError},
 * which the typed senders narrow and normalize.
 */
export interface RequestReplyMap {
  DETECT_PII: PiiResultResponse | DetectionCanceledResponse;
  CANCEL_DETECTION: DetectionCanceledResponse;
  GET_NER_STATUS: NerStatusResponse;
  GET_CACHED_NER_STATUS: NerStatusResponse;
  GET_WASM_STATUS: WasmStatusResponse;
  OPEN_OPTIONS_PAGE: OperationAcknowledged;
  GET_SYSTEM_COMPATIBILITY_STATUS: SystemCompatibilityStatusResponse;
  SET_LOCAL_AI_DETECTION: SystemCompatibilityStatusResponse;
  WARM_UP_LOCAL_AI: NerStatusResponse;
  SUPPORTED_PAGE_ACTIVITY: OperationAcknowledged;
  UPDATE_CONTENT_SETTINGS: OperationAcknowledged;
  DISMISS_CRITICAL_LOCAL_AI_MODAL: DismissCriticalLocalAiModalResponse;
  RE_RUN_SYSTEM_CHECK: SystemCheckRerunResultResponse;
  APPLY_CRITICAL_RECOMMENDATION: SystemCompatibilityStatusResponse;
  GET_PAGE_PROTECTION_STATE: PageProtectionStateResponse;
  COLLECT_SYSTEM_SIGNALS: SystemSignalsResponse;
  OFFSCREEN_PING: OffscreenPongResponse;
  GET_COMPANY_SECRETS_STATUS: CompanySecretsStatusResponse;
  UPDATE_COMPANY_RULES: UpdateCompanyRulesResultResponse;
}

export type RequestType = keyof RequestReplyMap;

/**
 * Requests only a content script answers. They travel over
 * `chrome.tabs.sendMessage` and are excluded from {@link RuntimeRequestType},
 * so pointing a runtime send at one is a compile error rather than a message
 * that reaches no listener.
 */
export const TAB_REQUEST_TYPES = [
  'GET_PAGE_PROTECTION_STATE',
] as const satisfies readonly RequestType[];

export type TabRequestType = (typeof TAB_REQUEST_TYPES)[number];

/** Every request type reachable from any extension context over `chrome.runtime`. */
export type RuntimeRequestType = Exclude<RequestType, TabRequestType>;

/** Success reply for a request, or the typed failure reply. */
export type ReplyFor<T extends RequestType> = RequestReplyMap[T] | BackgroundOperationError;

/**
 * The reply sink a handler calls with its answer. Typing it per request keeps a
 * handler from answering with a different request's reply shape or with an
 * arbitrary message that happens to be in the wire union.
 */
export type ResponderFor<T extends RequestType> = (response: ReplyFor<T>) => void;

/**
 * Runtime companion to {@link RequestReplyMap}: the discriminants a success
 * reply may carry. Empty lists are ad-hoc acks (`{ok:true}` or
 * `{ok:true,payload}`) with no discriminant of their own.
 *
 * The mapped `satisfies` derives each list's allowed values from the reply
 * types in {@link RequestReplyMap}, so a reply that gains or renames its
 * discriminant fails to compile here until this table follows. The same
 * table is what `sendMessageTyped` uses to reject a reply that does not
 * belong to the request.
 */
export const REQUEST_REPLY_DISCRIMINANTS = {
  DETECT_PII: ['PII_RESULT', 'DETECTION_CANCELED'],
  CANCEL_DETECTION: ['DETECTION_CANCELED'],
  GET_NER_STATUS: ['NER_STATUS'],
  GET_CACHED_NER_STATUS: ['NER_STATUS'],
  GET_WASM_STATUS: ['WASM_STATUS'],
  OPEN_OPTIONS_PAGE: [],
  GET_SYSTEM_COMPATIBILITY_STATUS: ['SYSTEM_COMPATIBILITY_STATUS'],
  SET_LOCAL_AI_DETECTION: ['SYSTEM_COMPATIBILITY_STATUS'],
  WARM_UP_LOCAL_AI: ['NER_STATUS'],
  SUPPORTED_PAGE_ACTIVITY: [],
  UPDATE_CONTENT_SETTINGS: [],
  DISMISS_CRITICAL_LOCAL_AI_MODAL: [],
  RE_RUN_SYSTEM_CHECK: ['SYSTEM_CHECK_RERUN_RESULT'],
  APPLY_CRITICAL_RECOMMENDATION: ['SYSTEM_COMPATIBILITY_STATUS'],
  GET_PAGE_PROTECTION_STATE: ['PAGE_PROTECTION_STATE'],
  COLLECT_SYSTEM_SIGNALS: ['SYSTEM_SIGNALS'],
  OFFSCREEN_PING: ['OFFSCREEN_PONG'],
  GET_COMPANY_SECRETS_STATUS: ['COMPANY_SECRETS_STATUS'],
  UPDATE_COMPANY_RULES: ['UPDATE_COMPANY_RULES_RESULT'],
} as const satisfies {
  [K in RequestType]: readonly (RequestReplyMap[K] extends { type: infer D } ? D : never)[];
};
