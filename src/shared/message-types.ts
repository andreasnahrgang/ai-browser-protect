import type { CompanySecretsConfig, CompanySecretsPackStatus } from './company-secrets';
import type { AiSiteShieldPolicy } from './ai-site-shield/policy';
import type {
  AuditEvent,
  AuditEventInput,
  AuditExport,
  AuditVerificationResult,
} from './audit/types';

export type GroupName =
  | 'Identity'
  | 'Contact'
  | 'Financial'
  | 'Network'
  | 'Location'
  | 'Password'
  | 'Organization'
  | 'Low-signal';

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
  /** Company-rule ID that produced the span. Never a pattern. */
  rule_id?: string;
  /** Optional custom label for a CUSTOM_SECRET company rule. */
  custom_entity_type?: string;
  /** Optional authoring label for a company rule; display only. */
  display_label?: string;
  /** Optional company-rule severity; drives review enforcement, not matching. */
  severity?: 'high' | 'medium' | 'low';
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

/** One pasted table cell on the DETECT_PII wire. The address is transport data, never a span field (ADR 0012 §3). */
export interface CellScanInput {
  index: number;
  text: string;
}

/** Per-cell scan completeness of the cell mode (ADR 0012 §7). Only `complete` may be treated as clean. */
export type CellScanStatus = 'complete' | 'partial' | 'skipped';

/** One scanned table cell: spans keep their offsets inside the cell's own text. */
export interface CellScanResult {
  index: number;
  spans: PiiSpan[];
  status: CellScanStatus;
}

export interface DetectPiiRequest {
  type: 'DETECT_PII';
  payload: {
    text: string;
    requestId: string;
    config?: DetectionOptions;
    /** Local rule test console: do not write a detection audit event. */
    testConsole?: boolean;
    /** Where the detection came from. Typing detections create no audit event (ADR 0020). */
    origin?: 'paste' | 'typing' | 'pre-send';
    /**
     * Structured-paste cell mode (ADR 0012 §7): when set, the offscreen
     * document scans these cells instead of the flat text.
     */
    cells?: CellScanInput[];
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
  error?: string;
  payload: {
    requestId: string;
    spans: PiiSpan[];
    timings?: {
      totalMs: number;
      nerMs?: number;
    };
    /** Cell mode only: per-cell spans and scan status (ADR 0012 §7). */
    cells?: CellScanResult[];
    /** Cell mode only: false when at least one cell is not `complete`. */
    cellsComplete?: boolean;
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

export interface LogFeedbackRequest {
  type: 'LOG_FEEDBACK';
  payload: FeedbackEntry;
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

export interface WasmCompanyRule {
  /** Required by the engine (crate/src/regex_recognizers.rs::WasmCompanyRule). */
  id: string;
  pattern: string;
  entity_type: string;
  replacement: string;
  priority: number;
  source: 'company-secret';
  custom_entity_type?: string;
  allowlist?: string[];
  display_label?: string;
  severity?: string;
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
  type: 'SYSTEM_COMPATIBILITY_STATUS';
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
export type EnforcementMode = 'assistive' | 'warn' | 'block';
/** Pre-send typing review (ADR 0020). `off` keeps the gate completely quiet. */
export type TypingReviewMode = 'off' | 'assistive' | 'warn' | 'block';
export type LocalAiUnloadTimeoutMs = 60_000 | 300_000 | 600_000 | 1_800_000 | null;

/**
 * Optional SIEM forwarding of metadata-only audit events (ADR 0007, stage 2).
 * Enterprise policy only. The extension itself never opens a network
 * connection for audit data; the native messaging host spools and forwards.
 */
export interface SiemConfig {
  enabled: boolean;
  /** ADR 0021 E3: the host defaults an omitted mode to "bearer". */
  authMode?: 'bearer' | 'mtls';
}

/**
 * Read-only host view of SIEM forwarding (ADR 0021 §8). Metadata only: the
 * host never returns a token, key, certificate body, file path or endpoint
 * path/query.
 */
export interface SiemStatus {
  enabled: boolean;
  authMode: 'bearer' | 'mtls';
  /** Host and optional port; no path, query or userinfo. */
  endpointHost?: string;
  certPresent: boolean;
  certSubject?: string;
  certNotAfter?: string;
  certDaysLeft: number;
  /** True when the client certificate expires within 30 days (ADR 0021 §7). */
  rotationWarning: boolean;
  lastErrorKind?: string;
  spoolEntries: number;
  spoolDropped: number;
  nextRetry?: string;
}

/** Host-local config check (ADR 0021 §8): stable error classes, no secrets. */
export interface SiemConfigValidation {
  valid: boolean;
  errors?: string[];
  warnings?: string[];
}

/** Read-only SIEM status request from the options page (ADR 0021 §8). */
export interface GetSiemStatusRequest {
  type: 'GET_SIEM_STATUS';
}

/** Metadata-only SIEM status; no token, path, key or certificate body. */
export interface SiemStatusResponse {
  type: 'SIEM_STATUS';
  payload: {
    status: SiemStatus | null;
    error?: string;
  };
}

/** Read-only SIEM config validation request from the options page (ADR 0021 §8). */
export interface ValidateSiemConfigRequest {
  type: 'VALIDATE_SIEM_CONFIG';
}

/** Metadata-only SIEM validation result; error classes only, no secrets. */
export interface SiemValidationResponse {
  type: 'SIEM_VALIDATION';
  payload: {
    validation: SiemConfigValidation | null;
    error?: string;
  };
}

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
  /** Block pastes when the message box cannot be verified. Intended for managed policy. */
  failClosed: boolean;
  /** Default enforcement mode; managed policy can lock it. */
  enforcementMode: EnforcementMode;
  /** Pre-send typing review mode (ADR 0020); managed policy can lock it. */
  typingReview: TypingReviewMode;
  /** Per-host overrides, e.g. { "chatgpt.com": "block" }. */
  siteEnforcement: Record<string, EnforcementMode>;
  /** Policy-provided extra hosts, registered after the user grants access. */
  customSites: string[];
  /** Emergency policy switch: disable detection and clear company rules. */
  killSwitch: boolean;
  /** Signed-policy sync cadence in minutes (5-1440). Managed policy can lock it. */
  policySyncIntervalMinutes: number;
  /** Keep a local, content-free audit log. */
  auditEnabled: boolean;
  /** Delete audit events older than this many days. Zero disables age pruning. */
  auditRetentionDays: number;
  /** Keep at most this many audit events. */
  auditMaxEntries: number;
  /** Clear the vault session key after this many idle minutes. Zero disables auto-lock. */
  vaultAutoLockMinutes: number;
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
  /** Optional SIEM forwarding of metadata-only audit events. Managed policy only. */
  siem?: SiemConfig;
  /** AI directory and wrapper blocking. Managed policy namespace; default off. */
  aiSiteShield?: AiSiteShieldPolicy;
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

/** An extension context asks the background to append one audit event. */
export interface AuditAppendRequest {
  type: 'AUDIT_APPEND';
  payload: AuditEventInput;
}

export interface AuditAppendResponse {
  type: 'AUDIT_APPEND_RESULT';
  payload: { accepted: boolean; sequence?: number };
}

/** Metadata-only read for the options page. */
export interface AuditQueryRequest {
  type: 'AUDIT_QUERY';
  payload?: { limit?: number };
}

export interface AuditQueryResponse {
  type: 'AUDIT_QUERY_RESULT';
  payload: { events: AuditEvent[] };
}

export interface AuditVerifyRequest {
  type: 'AUDIT_VERIFY';
}

export interface AuditVerifyResponse {
  type: 'AUDIT_VERIFY_RESULT';
  payload: AuditVerificationResult;
}

export interface AuditExportRequest {
  type: 'AUDIT_EXPORT';
}

export interface AuditExportResponse {
  type: 'AUDIT_EXPORT_RESULT';
  payload: AuditExport;
}

/** A vault read or write happened; reset the idle auto-lock timer. */
export interface VaultActivityRequest {
  type: 'VAULT_ACTIVITY';
}

import type { AdapterHealthReport } from './adapter-health';

export interface AdapterHealthMessage {
  type: 'ADAPTER_HEALTH';
  payload: AdapterHealthReport;
}

export interface SyncCustomSitesRequest {
  type: 'SYNC_CUSTOM_SITES';
}

/** Ask the background which company pack it runs. */
export interface GetCompanySecretsStatusRequest {
  type: 'GET_COMPANY_SECRETS_STATUS';
}

export interface CompanySecretsStatusResponse {
  type: 'COMPANY_SECRETS_STATUS';
  payload: CompanySecretsPackStatus | null;
}

/** Admin asks the background to restore the last known good company rules. */
export interface RollbackCompanyRulesRequest {
  type: 'ROLLBACK_COMPANY_RULES';
}

export interface RollbackCompanyRulesResponse {
  type: 'ROLLBACK_COMPANY_RULES_RESULT';
  payload: { success: boolean; applied: number; skipped?: number; error?: string };
}

/**
 * Developer-mode company rules from the options page. The bundle is
 * unsigned and stored only in this browser profile; it never leaves the
 * machine and is not a production policy channel.
 */
export interface ApplyDevCompanyRulesRequest {
  type: 'APPLY_DEV_COMPANY_RULES';
  payload: { bundle: unknown };
}

export interface ApplyDevCompanyRulesResponse {
  type: 'APPLY_DEV_COMPANY_RULES_RESULT';
  payload: { success: boolean; applied?: number; skipped?: number; error?: string };
}

export interface ClearDevCompanyRulesRequest {
  type: 'CLEAR_DEV_COMPANY_RULES';
}

export interface ClearDevCompanyRulesResponse {
  type: 'CLEAR_DEV_COMPANY_RULES_RESULT';
  payload: { success: boolean; error?: string };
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
  | LogFeedbackRequest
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
  | ApplyCriticalRecommendationRequest
  | GetPageProtectionStateRequest
  | PageProtectionStateResponse
  | UpdateCompanyRulesRequest
  | AuditAppendRequest
  | AuditAppendResponse
  | AuditQueryRequest
  | AuditQueryResponse
  | AuditVerifyRequest
  | SyncCustomSitesRequest
  | AdapterHealthMessage
  | AuditVerifyResponse
  | AuditExportRequest
  | AuditExportResponse
  | GetCompanySecretsStatusRequest
  | CompanySecretsStatusResponse
  | RollbackCompanyRulesRequest
  | RollbackCompanyRulesResponse
  | ApplyDevCompanyRulesRequest
  | ApplyDevCompanyRulesResponse
  | ClearDevCompanyRulesRequest
  | ClearDevCompanyRulesResponse
  | GetSiemStatusRequest
  | SiemStatusResponse
  | ValidateSiemConfigRequest
  | SiemValidationResponse
  | VaultActivityRequest;
