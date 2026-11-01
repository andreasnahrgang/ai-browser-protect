import type {
  CompanyRulesRejectedRule,
  CompanySecretsConfig,
  WasmCompanyRule,
} from './company-secrets';

export type GroupName =
  | 'Identity'
  | 'Contact'
  | 'Financial'
  | 'Network'
  | 'Location'
  | 'Password'
  | 'Organization'
  | 'Low-signal'
  | 'Company Secrets';

/** Entity types matching the Rust WASM module's EntityType enum. */
export type EntityType =
  | 'PERSON'
  | 'EMAIL'
  | 'PHONE'
  | 'CREDIT_CARD'
  | 'SSN'
  | 'IBAN'
  | 'IP_ADDRESS'
  | 'LOCATION'
  | 'ORGANIZATION'
  | 'ADDRESS'
  | 'URL'
  | 'USERNAME'
  | 'PASSWORD'
  | 'BANK_ACCOUNT'
  | 'DATE'
  | 'MISC'
  | 'PROJECT_CODE'
  | 'TICKET_ID'
  | 'INTERNAL_REF'
  | 'CUSTOM_SECRET';

export const ENTITY_TYPES: readonly EntityType[] = [
  'PERSON',
  'EMAIL',
  'PHONE',
  'CREDIT_CARD',
  'SSN',
  'IBAN',
  'IP_ADDRESS',
  'LOCATION',
  'ORGANIZATION',
  'ADDRESS',
  'URL',
  'USERNAME',
  'PASSWORD',
  'BANK_ACCOUNT',
  'DATE',
  'MISC',
  'PROJECT_CODE',
  'TICKET_ID',
  'INTERNAL_REF',
  'CUSTOM_SECRET',
];

/** Detection source — which pipeline stage produced this span. */
export type DetectionSource = 'regex' | 'ner' | 'manual';

/** A detected PII span returned from the WASM module. */
export interface PiiSpan {
  start: number;
  end: number;
  entity_type: EntityType;
  score: number;
  text: string;
  source: DetectionSource;
  /** Set by the pipeline when skipCodeBlocks is true and the span's start lies inside a code region. */
  inCodeBlock?: boolean;
  /** For NER-sourced spans: the raw model label before it was mapped to entity_type. Debug aid only. */
  nerRawLabel?: string;
}

/** Pipeline configuration sent to the WASM module. */
export interface PipelineConfig {
  min_confidence: number;
  context_boost: number;
  context_window: number;
  ner_enabled: boolean;
}

export type NerProviderMode = 'off' | 'fixture' | 'transformers';
export type NerModelKey = 'ai4privacy' | 'bardsai' | 'hikmaai';
export type NerRuntimeState = 'idle' | 'unavailable' | 'loading' | 'ready' | 'failed';
// 'cpu' only occurs in the Node benchmark harness (onnxruntime-node has no
// wasm EP); the extension itself runs 'wasm' or 'webgpu'.
export type NerInferenceDevice = 'wasm' | 'webgpu' | 'cpu';
/**
 * User-selectable ONNX artifact for the WebGPU device path. q4f16 is the only
 * packaged runtime artifact and is also used by the WASM fallback.
 */
export type NerWebGpuDtype = 'q4f16';
export type BrowserMemoryTier = 'critical' | 'warning' | 'ok' | 'unknown';
export type WebGpuAvailability = 'available' | 'unavailable' | 'unknown';
export type LocalAiProtectionState =
  | 'enabled'
  | 'off-user-choice'
  | 'off-low-memory-auto'
  | 'off-load-failure'
  | 'enabled-low-memory-override';

export interface NerTimingInfo {
  totalMs: number;
  loadMs?: number;
  inferenceMs?: number;
  chunkCount?: number;
  textBytes?: number;
  wasCold?: boolean;
}

export interface NerStatus {
  mode: NerProviderMode;
  state: NerRuntimeState;
  model?: NerModelKey;
  modelLabel?: string;
  device?: NerInferenceDevice;
  message?: string;
  timings?: NerTimingInfo;
}

export interface DetectionOptions extends Partial<PipelineConfig> {
  ner_provider?: NerProviderMode;
  ner_model?: NerModelKey;
  /** WebGPU precision preference — ignored on the wasm fallback path. */
  ner_webgpu_dtype?: NerWebGpuDtype;
}

/** Feedback entry logged when a user corrects a detection. */
export interface FeedbackEntry {
  text: string;
  detectedType: EntityType | null;
  correctedType: EntityType | 'NOT_PII';
  context: string;
  timestamp: number;
}

// --- Chrome runtime message types ---

export interface DetectPiiRequest {
  type: 'DETECT_PII';
  payload: {
    text: string;
    requestId: string;
    config?: DetectionOptions;
  };
}

export interface CancelDetectionRequest {
  type: 'CANCEL_DETECTION';
  payload: {
    requestId: string;
  };
}

export interface DetectionCanceledResponse {
  type: 'DETECTION_CANCELED';
  payload: {
    requestId: string;
  };
}

export interface PiiResultResponse {
  type: 'PII_RESULT';
  payload: {
    requestId: string;
    spans: PiiSpan[];
    timings?: {
      totalMs: number;
      nerMs?: number;
    };
  };
  /**
   * Set when detection failed outright (WASM/model error). Consumers must
   * treat an errored result as "detection unavailable", never as "no PII
   * found" — an unreviewed paste must not proceed as if the text were clean.
   */
  error?: string;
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

export interface SettingsUpdatedMessage {
  type: 'SETTINGS_UPDATED';
  payload: Settings;
}

export interface OpenOptionsPageRequest {
  type: 'OPEN_OPTIONS_PAGE';
  payload: { url: string };
}

export interface SystemCompatibilityStatus {
  schemaVersion: number;
  policyVersion: number;
  checkedAt: number;
  browserMemoryGb?: number;
  webGpu: WebGpuAvailability;
  tier: BrowserMemoryTier;
  recommendation: 'auto-disable-local-ai' | 'warn' | 'none';
  notes: string[];
  localAiState: LocalAiProtectionState;
  runtimeState: NerRuntimeState | 'unknown' | 'not-loaded';
  criticalModal: 'none' | 'pending' | 'dismissed';
  loadFailure?: { message: string; at: number };
}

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

export interface WarmUpLocalAiRequest {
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

export interface DismissCriticalLocalAiModalRequest {
  type: 'DISMISS_CRITICAL_LOCAL_AI_MODAL';
}

export interface CollectSystemSignalsRequest {
  type: 'COLLECT_SYSTEM_SIGNALS';
}

export interface ReRunSystemCheckRequest {
  type: 'RE_RUN_SYSTEM_CHECK';
}

export interface ReRunSystemCheckResponse {
  type: 'RE_RUN_SYSTEM_CHECK';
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
 * (OPEN_OPTIONS_PAGE, SUPPORTED_PAGE_ACTIVITY). Deliberately not a `Message`
 * member: these replies are payload-less, so wrapping them in a discriminant
 * would invent wire traffic no field needs.
 */
export interface OperationAcknowledged {
  ok: true;
}

/**
 * Reply to DISMISS_CRITICAL_LOCAL_AI_MODAL: the post-dismiss system check
 * state (null when nothing is stored yet), reusing the system-check payload
 * shape (no extra discriminant — the options page already knows what it asked
 * for).
 */
export interface DismissCriticalLocalAiModalResponse {
  ok: true;
  payload: SystemCompatibilityStatus | null;
}

/** Failure reply when a request produced no response object at all
 * (handler threw, or the request type was not handled). */
export interface BackgroundOperationError {
  error: string;
}

/** Ad-hoc (non-discriminated) replies a background handler may send. */
export type BackgroundAckResponse =
  OperationAcknowledged | DismissCriticalLocalAiModalResponse | BackgroundOperationError;

export interface SystemSignalsResponse {
  type: 'SYSTEM_SIGNALS';
  payload: {
    browserMemoryGb?: number;
    webGpu: WebGpuAvailability;
  };
  error?: string;
}

export interface AllowlistEntry {
  pattern: string;
  scope: 'any';
  addedAt: number;
  source: 'manual' | 'detection';
}

export interface BlocklistEntry {
  pattern: string;
  /** 'any' means inject as MISC; a concrete EntityType forces that category. */
  scope: EntityType | 'any';
  addedAt: number;
  source: 'manual' | 'detection';
}

/**
 * How an anonymised entity is rendered into the outgoing prompt.
 *  - `placeholder`: typed token like `[PERSON_1]` (default; safest, easy
 *    to round-trip but can degrade LLM response quality).
 *  - `synthetic`: realistic but obviously-fake replacement like
 *    `Jordan Park`. Improves response naturalness at the cost of having
 *    to track synthetic-to-original mappings during de-anonymisation.
 */
export type ReplacementModeSetting = 'placeholder' | 'synthetic';

/**
 * Visual theme applied to extension UI surfaces (popup, options page,
 * Shadow DOM components on host pages). `dark` matches the default
 * deep-blue gradient palette; `light` is a minimal, low-contrast white
 * scheme that fits better on light hosts.
 */
export type ThemeSetting = 'dark' | 'light';

export type CancelDetectionBehavior = 'ask' | 'paste-original' | 'drop';
export type LocalAiUnloadTimeoutMs = 60_000 | 300_000 | 600_000 | 1_800_000 | null;

export interface Settings {
  enabled: boolean;
  debug: boolean;
  minConfidence: number;
  sensitivityMode: 'global' | 'individual';
  groupThresholds: Partial<Record<GroupName, number>>;
  contextBoost: number;
  contextWindow: number;
  curatedUrls: string[];
  allowlist: AllowlistEntry[];
  blocklist: BlocklistEntry[];
  nerProvider: NerProviderMode;
  nerModel: NerModelKey;
  /** ONNX artifact used when Local AI runs on WebGPU. The wasm fallback
   *  uses the model's low-memory CPU artifact, so this only matters on capable GPUs. */
  nerWebGpuDtype: NerWebGpuDtype;
  groupsEnabled: Record<GroupName, boolean>;
  /** Default replacement mode applied to records whose own
   *  `replacementMode` matches this. Effectively a global toggle. */
  defaultReplacementMode: ReplacementModeSetting;
  /** Master switch for the cross-session identity vault. When false the
   *  legacy per-conversation anonymisation behaviour is used. */
  identityVaultEnabled: boolean;
  /** UI colour scheme. `dark` is the default dramatic palette; `light`
   *  is a minimal white surface for users who prefer a quiet UI. */
  theme: ThemeSetting;
  /** Fine-grained switch for the clipboard de-anonymization toast. */
  clipboardInterceptEnabled: boolean;
  /** When true, skip PII detection inside fenced code blocks / preformatted regions. */
  skipCodeBlocks: boolean;
  /** What to do after the user explicitly cancels a running paste scan. */
  cancelDetectionBehavior: CancelDetectionBehavior;
  /** How long the Local AI runtime may remain loaded after relevant activity. Null keeps it for the browser session. */
  localAiUnloadTimeoutMs: LocalAiUnloadTimeoutMs;
  /** Keep an already-loaded Local AI runtime resident while the user is active on a foreground supported page. */
  keepLocalAiLoadedWhileActive: boolean;
  /** Proactively load Local AI when the user is active on a foreground supported page. */
  autoWarmLocalAiOnActiveSupportedPage: boolean;
  /** Company secrets detection configuration (tenant-specific regex rules). */
  companySecrets: CompanySecretsConfig;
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
export type ComposerMatchState = 'adapter' | 'generic' | 'none';

export interface PageProtectionStateResponse {
  type: 'PAGE_PROTECTION_STATE';
  payload: {
    composerMatch: ComposerMatchState | null;
  };
}

export interface UpdateCompanyRulesRequest {
  type: 'UPDATE_COMPANY_RULES';
  payload: {
    rules: WasmCompanyRule[];
  };
}

/**
 * Response to UPDATE_COMPANY_RULES: how many rules the Rust pipeline now
 * carries, plus the per-rule rejections (invalid regex / unsupported entity
 * type) so the background can surface them in the sync audit trail.
 */
export interface UpdateCompanyRulesResultResponse {
  type: 'UPDATE_COMPANY_RULES_RESULT';
  payload: {
    accepted: number;
    rejected: CompanyRulesRejectedRule[];
    /** Set when the update could not be applied at all. */
    error?: string;
  };
}

export type Message =
  | DetectPiiRequest
  | CancelDetectionRequest
  | DetectionCanceledResponse
  | PiiResultResponse
  | GetNerStatusRequest
  | NerStatusResponse
  | NerStatusChangedBroadcast
  | OffscreenPingRequest
  | OffscreenPongResponse
  | SettingsUpdatedMessage
  | OpenOptionsPageRequest
  | GetSystemCompatibilityStatusRequest
  | SystemCompatibilityStatusResponse
  | SetLocalAiDetectionRequest
  | WarmUpLocalAiRequest
  | SupportedPageActivityRequest
  | DismissCriticalLocalAiModalRequest
  | CollectSystemSignalsRequest
  | SystemSignalsResponse
  | ReRunSystemCheckRequest
  | ReRunSystemCheckResponse
  | ApplyCriticalRecommendationRequest
  | GetPageProtectionStateRequest
  | PageProtectionStateResponse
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
  'NER_STATUS_CHANGED',
  'OFFSCREEN_PING',
  'OFFSCREEN_PONG',
  'SETTINGS_UPDATED',
  'OPEN_OPTIONS_PAGE',
  'GET_SYSTEM_COMPATIBILITY_STATUS',
  'SYSTEM_COMPATIBILITY_STATUS',
  'SET_LOCAL_AI_DETECTION',
  'WARM_UP_LOCAL_AI',
  'SUPPORTED_PAGE_ACTIVITY',
  'DISMISS_CRITICAL_LOCAL_AI_MODAL',
  'COLLECT_SYSTEM_SIGNALS',
  'SYSTEM_SIGNALS',
  'RE_RUN_SYSTEM_CHECK',
  'APPLY_CRITICAL_RECOMMENDATION',
  'GET_PAGE_PROTECTION_STATE',
  'PAGE_PROTECTION_STATE',
  'UPDATE_COMPANY_RULES',
  'UPDATE_COMPANY_RULES_RESULT',
] as const satisfies readonly Message['type'][];

const KNOWN_MESSAGE_TYPES = new Set<string>(MESSAGE_DISCRIMINANTS);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Runtime validation for inbound runtime messages. Listeners annotated as
 * `message: Message` trust the channel — but every context shares
 * `chrome.runtime.onMessage`, so content scripts, extension pages, and the
 * offscreen documents can (and over time will) receive messages no union
 * member describes. Malformed traffic must not brick a context or crash a
 * handler, and it must not be silently swallowed either.
 *
 * Tolerant contract: return the message for known types, `null` with a
 * `console.warn` for anything else — callers `if (!parsed) return;`.
 */
export function asMessage(value: unknown, context: string): Message | null {
  if (!isRecord(value)) {
    console.warn(`[PG:${context}] ignored non-object runtime message`, value);
    return null;
  }
  const type = value.type;
  if (typeof type !== 'string' || !KNOWN_MESSAGE_TYPES.has(type)) {
    console.warn(`[PG:${context}] ignored message with unknown type`, type);
    return null;
  }
  return value as unknown as Message;
}
