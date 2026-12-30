import type {
  ApplyDevCompanyRulesResponse,
  ClearDevCompanyRulesResponse,
  CompanySecretsStatusResponse,
  RollbackCompanyRulesResponse,
  DetectPiiRequest,
  DetectionCanceledResponse,
  GetNerStatusRequest,
  Message,
  NerStatusResponse,
  PiiResultResponse,
  Settings,
  SiemStatusResponse,
  SiemValidationResponse,
  SystemCompatibilityStatusResponse,
} from "../shared/message-types";
import { loadSettings, saveSettings, logFeedback } from "../shared/storage";
import {
  buildAuditExport,
  loadAuditEvents,
  verifyAuditChain,
} from "../shared/audit/audit-log";
import { categoryCounts } from "../shared/audit/client";
import type { AuditEventInput, AuditSource } from "../shared/audit/types";
import { appendConfiguredAuditEvent } from "../shared/audit/background";
import { detectionOptionsFromSettings, fallbackNerStatus } from "../shared/detection-config";
import { MAX_DETECTION_TEXT_LENGTH } from "../shared/constants";
import { senderContext, validateBackgroundMessage } from "./message-validation";
import { ADAPTER_HEALTH_STORAGE_KEY, parseAdapterHealth } from "../shared/adapter-health";
import { COMPANY_SECRET_STORAGE_KEYS, parseCompanySecretsPackStatus } from "../shared/company-secrets";
import { normalizeCompanyRuleBundle } from "../shared/company-rule-schema";
import { CompanyRuleBundleError } from "../shared/company-rule-bundle";
import { syncCustomSites } from "./custom-sites";
import { applyCompanyRules, rollbackCompanyRules } from "./company-secrets-sync";
import { isEnterpriseBuild } from "../shared/build-flags";
import { runCompanySecretsSync } from "./company-secrets-lifecycle";
import { getSiemStatus, validateSiemConfig } from "./siem-status";
import { touchVaultAutoLock } from "./vault-autolock";
import { persistWarmupOutcome, recordSupportedPageActivity } from "./local-ai-warmup";
import {
  cancelOffscreenBestEffort,
  canceledResponse,
  closeOffscreenBestEffort,
  consumeCanceledDetection,
  ensureOffscreen,
  rememberCanceledDetection,
  withOffscreenOperation,
} from "./offscreen-lifecycle";
import { collectPassiveSignals, ensureSystemCheckResult } from "./system-check-orchestrator";
import {
  buildSystemCheckResult,
  loadSystemCheckResult,
  markCriticalModalDismissed,
  recordLocalAiEnabled,
  recordLowMemoryAutoDisable,
  recordLowMemoryOverride,
  recordRecommendationDeclined,
  recordUserLocalAiOff,
  saveSystemCheckResult,
  type SystemCheckResult,
} from "../shared/system-check-storage";

/** Render a thrown value as a response-safe message string. */
function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Company rules cannot run: extension or company secrets disabled, or the kill switch is active. */
function companyRulesLocked(settings: Settings): boolean {
  return !settings.enabled || settings.killSwitch === true || !settings.companySecrets?.enabled;
}

async function persistResolvedNerModel(config: DetectPiiRequest["payload"]["config"]): Promise<void> {
  if (config?.ner_provider !== "transformers" || !config.ner_model) return;

  try {
    const request: GetNerStatusRequest = {
      type: "GET_NER_STATUS",
      payload: { config },
    };
    const response: NerStatusResponse = await chrome.runtime.sendMessage(request);
    const resolvedModel = response?.payload?.model;
    if (response?.payload?.state === "ready" && resolvedModel && resolvedModel !== config.ner_model) {
      await saveSettings({ nerModel: resolvedModel });
    }
  } catch {
    // Best effort only. Detection already succeeded; a future popup/status
    // refresh can still display the resolved offscreen status.
  }
}

export function registerBackgroundMessageRouter(): void {
  chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
    const validation = validateBackgroundMessage(message, sender);
    if (!validation.ok) {
      if (validation.reason !== 'unknown-type') {
        console.warn(
          '[PG:background] rejected message',
          validation.reason ?? 'invalid',
          validation.type ?? '(unknown)',
        );
      }
      return false;
    }

    let responded = false;
    const safeSendResponse = (response: unknown): void => {
      responded = true;
      sendResponse(response);
    };

    handleMessage(message, sender, safeSendResponse).catch((err) => {
      console.error('[PG:background] Message handling failed:', err);
      if (!responded) {
        safeSendResponse({ error: toErrorMessage(err) });
      }
    });
    return true; // keep channel open for async response
  });
}

function auditSourceFromSender(sender: chrome.runtime.MessageSender): AuditSource {
  const context = senderContext(sender);
  return context === "unknown" ? "background" : context;
}

/** Append an audit event without letting a failure affect the user flow. */
async function recordAudit(input: AuditEventInput): Promise<void> {
  try {
    await appendConfiguredAuditEvent(input);
  } catch (error) {
    // Never log the event payload or error message: both could contain data
    // outside the audit schema's guarantees.
    console.warn("[PG:audit] append failed:", error instanceof Error ? error.name : "unknown");
  }
}

/** Fire-and-forget audit append; callers control await/timing, failures are swallowed. */
async function recordAuditBestEffort(input: AuditEventInput): Promise<void> {
  try {
    await appendConfiguredAuditEvent(input);
  } catch {
    // Swallow: a failed audit append must never break the user flow.
  }
}

/** True when two rule lists contain the same rules with the same content. */
function sameRules(left: unknown, right: unknown): boolean {
  const canonical = (rules: unknown): string => {
    if (!Array.isArray(rules)) return "[]";
    return rules
      .map((entry) => {
        if (entry === null || typeof entry !== "object") return JSON.stringify(entry ?? null);
        // Top-level keys sorted: key order in stored rules is not semantic.
        const sorted = Object.fromEntries(
          Object.entries(entry as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        );
        return JSON.stringify(sorted);
      })
      .sort()
      .join("\n");
  };
  return canonical(left) === canonical(right);
}

async function recordDetectionAudit(
  outcome: "completed" | "failed",
  spans: readonly { entity_type: string }[],
  durationMs: number,
): Promise<void> {
  await recordAudit({
    type: outcome === "completed" ? "detection.completed" : "detection.failed",
    severity: outcome === "completed" ? "info" : "warning",
    source: "background",
    spanCount: spans.length,
    categories: categoryCounts(spans),
    durationMs,
    ...(outcome === "failed" ? { errorCode: "detection-forward-failed" } : {}),
  });
}


type SendResponse = (response: unknown) => void;

type RoutedMessage<T extends Message["type"]> = Extract<Message, { type: T }>;

async function handleMessage(
  message: Message,
  sender: chrome.runtime.MessageSender,
  sendResponse: SendResponse,
): Promise<void> {
  switch (message.type) {
    case "DETECT_PII":
      return handleDetectPii(message, sendResponse);
    case "CANCEL_DETECTION":
      return handleCancelDetection(message, sendResponse);
    case "ADAPTER_HEALTH":
      return handleAdapterHealth(message, sendResponse);
    case "SYNC_CUSTOM_SITES":
      return handleSyncCustomSites(sendResponse);
    case "GET_COMPANY_SECRETS_STATUS":
      return handleGetCompanySecretsStatus(sendResponse);
    case "GET_SIEM_STATUS":
      return handleGetSiemStatus(sendResponse);
    case "VALIDATE_SIEM_CONFIG":
      return handleValidateSiemConfig(sendResponse);
    case "ROLLBACK_COMPANY_RULES":
      return handleRollbackCompanyRules(sendResponse);
    case "APPLY_DEV_COMPANY_RULES":
      return handleApplyDevCompanyRules(message, sendResponse);
    case "CLEAR_DEV_COMPANY_RULES":
      return handleClearDevCompanyRules(sendResponse);
    case "GET_NER_STATUS":
      return handleGetNerStatus(message, sendResponse);
    case "LOG_FEEDBACK":
      return handleLogFeedback(message, sendResponse);
    case "OPEN_OPTIONS_PAGE":
      return handleOpenOptionsPage(message, sendResponse);
    case "GET_SYSTEM_COMPATIBILITY_STATUS":
      return handleGetSystemCompatibilityStatus(sendResponse);
    case "WARM_UP_LOCAL_AI":
      return handleWarmUpLocalAi(message, sendResponse);
    case "SUPPORTED_PAGE_ACTIVITY":
      return handleSupportedPageActivity(message, sender, sendResponse);
    case "RE_RUN_SYSTEM_CHECK":
      return handleReRunSystemCheck(sendResponse);
    case "APPLY_CRITICAL_RECOMMENDATION":
      return handleApplyCriticalRecommendation(message, sendResponse);
    case "DISMISS_CRITICAL_LOCAL_AI_MODAL":
      return handleDismissCriticalLocalAiModal(sendResponse);
    case "SET_LOCAL_AI_DETECTION":
      return handleSetLocalAiDetection(message, sendResponse);
    case "AUDIT_APPEND":
      return handleAuditAppend(message, sender, sendResponse);
    case "AUDIT_QUERY":
      return handleAuditQuery(message, sendResponse);
    case "AUDIT_VERIFY":
      return handleAuditVerify(sendResponse);
    case "AUDIT_EXPORT":
      return handleAuditExport(sendResponse);
    case "VAULT_ACTIVITY":
      return handleVaultActivity(sendResponse);
    default:
      sendResponse({ error: "Unknown message type" });
  }
}

/** Reject oversized input before any offscreen work, with the failure audited. */
async function rejectTooLongText(
  message: RoutedMessage<"DETECT_PII">,
  auditDetection: boolean,
  sendResponse: SendResponse,
): Promise<void> {
  if (auditDetection) {
    await recordAudit({
      type: "detection.failed",
      severity: "warning",
      source: "background",
      spanCount: 0,
      durationMs: 0,
      errorCode: "text-too-long",
    });
  }
  sendResponse({
    type: "PII_RESULT",
    payload: {
      requestId: message.payload.requestId,
      spans: [],
      timings: { totalMs: 0 },
    },
    error: "text-too-long",
  } satisfies PiiResultResponse);
}

/** Forward the detection request to offscreen, audit success, relay the response. */
async function forwardDetection(
  request: DetectPiiRequest,
  config: ReturnType<typeof detectionOptionsFromSettings>,
  auditDetection: boolean,
  sendResponse: SendResponse,
): Promise<void> {
  const response = await withOffscreenOperation(async () => {
    const forwardedResponse = await chrome.runtime.sendMessage(request);
    if ((forwardedResponse as PiiResultResponse | undefined)?.type === "PII_RESULT") {
      await persistResolvedNerModel(config);
    }
    return forwardedResponse;
  });
  const result = response as PiiResultResponse | DetectionCanceledResponse | undefined;
  if (
    auditDetection
    && result?.type === "PII_RESULT"
    && !("error" in result && result.error)
  ) {
    await recordDetectionAudit("completed", result.payload.spans, result.payload.timings?.totalMs ?? 0);
  }
  sendResponse(response);
}

/** Map a forwarding failure back to a cancellation or an error envelope. */
async function respondDetectionFailure(
  message: RoutedMessage<"DETECT_PII">,
  auditDetection: boolean,
  err: unknown,
  sendResponse: SendResponse,
): Promise<void> {
  if (consumeCanceledDetection(message.payload.requestId)) {
    sendResponse(canceledResponse(message.payload.requestId));
    return;
  }
  if (auditDetection) {
    await recordDetectionAudit("failed", [], 0);
  }
  sendResponse({
    type: "PII_RESULT",
    payload: { requestId: message.payload.requestId, spans: [], timings: { totalMs: 0 } },
    error: toErrorMessage(err),
  } satisfies PiiResultResponse);
}

async function handleDetectPii(
  message: RoutedMessage<"DETECT_PII">,
  sendResponse: SendResponse,
): Promise<void> {
  // Typing reviews are debounced per keystroke burst; auditing them would
  // flood the hash chain (ADR 0020). Paste and pre-send keep their audit.
  const auditDetection = message.payload.testConsole !== true && message.payload.origin !== "typing";
  if (message.payload.text.length > MAX_DETECTION_TEXT_LENGTH) {
    await rejectTooLongText(message, auditDetection, sendResponse);
    return;
  }
  const settings = await loadSettings();
  const config = detectionOptionsFromSettings(settings, message.payload.config);
  const request: DetectPiiRequest = {
    ...message,
    payload: { ...message.payload, config },
  };
  // If explicit cancellation force-closes the offscreen document, the broken
  // message channel is translated back into a normal cancellation response.
  try {
    await forwardDetection(request, config, auditDetection, sendResponse);
  } catch (err) {
    await respondDetectionFailure(message, auditDetection, err, sendResponse);
  }
}

async function handleCancelDetection(
  message: RoutedMessage<"CANCEL_DETECTION">,
  sendResponse: SendResponse,
): Promise<void> {
  const { requestId } = message.payload;
  rememberCanceledDetection(requestId);
  sendResponse(canceledResponse(requestId));
  void cancelOffscreenBestEffort(requestId);
}

async function handleAdapterHealth(
  message: RoutedMessage<"ADAPTER_HEALTH">,
  sendResponse: SendResponse,
): Promise<void> {
  const stored = await chrome.storage.local.get(ADAPTER_HEALTH_STORAGE_KEY);
  const reports = parseAdapterHealth(stored[ADAPTER_HEALTH_STORAGE_KEY]);
  const previous = reports[message.payload.host];
  reports[message.payload.host] = message.payload;
  const trimmed = Object.fromEntries(
    Object.entries(reports)
      .sort((a, b) => b[1].checkedAt - a[1].checkedAt)
      .slice(0, 50),
  );
  await chrome.storage.local.set({ [ADAPTER_HEALTH_STORAGE_KEY]: trimmed });
  if (!message.payload.inputFound && previous?.inputFound !== false) {
    void recordAuditBestEffort({
      type: "error",
      severity: "warning",
      source: "content",
      errorCode: "adapter-input-missing",
    });
  }
  sendResponse({ success: true });
}

async function handleSyncCustomSites(sendResponse: SendResponse): Promise<void> {
  const registered = await syncCustomSites();
  sendResponse({ success: true, registered });
}

async function handleGetCompanySecretsStatus(sendResponse: SendResponse): Promise<void> {
  const stored = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.STATUS);
  sendResponse({
    type: "COMPANY_SECRETS_STATUS",
    payload: parseCompanySecretsPackStatus(stored[COMPANY_SECRET_STORAGE_KEYS.STATUS]),
  } satisfies CompanySecretsStatusResponse);
}

async function handleGetSiemStatus(sendResponse: SendResponse): Promise<void> {
  const settings = await loadSettings();
  const payload = await getSiemStatus(settings);
  sendResponse({ type: "SIEM_STATUS", payload } satisfies SiemStatusResponse);
}

async function handleValidateSiemConfig(sendResponse: SendResponse): Promise<void> {
  const settings = await loadSettings();
  const payload = await validateSiemConfig(settings);
  sendResponse({ type: "SIEM_VALIDATION", payload } satisfies SiemValidationResponse);
}

async function handleRollbackCompanyRules(sendResponse: SendResponse): Promise<void> {
  const settings = await loadSettings();
  if (companyRulesLocked(settings)) {
    sendResponse({
      type: "ROLLBACK_COMPANY_RULES_RESULT",
      payload: {
        success: false,
        applied: 0,
        error: "Company rules are disabled or locked by the kill switch.",
      },
    } satisfies RollbackCompanyRulesResponse);
    return;
  }
  try {
    const result = await rollbackCompanyRules();
    await recordAuditBestEffort({
      type: "policy.changed",
      severity: "warning",
      source: "background",
      reasonCode: "company-rules-rollback",
    });
    sendResponse({
      type: "ROLLBACK_COMPANY_RULES_RESULT",
      payload: { success: true, applied: result.applied, skipped: result.skipped },
    } satisfies RollbackCompanyRulesResponse);
  } catch (error) {
    sendResponse({
      type: "ROLLBACK_COMPANY_RULES_RESULT",
      payload: {
        success: false,
        applied: 0,
        error: toErrorMessage(error),
      },
    } satisfies RollbackCompanyRulesResponse);
  }
}

async function handleApplyDevCompanyRules(
  message: RoutedMessage<"APPLY_DEV_COMPANY_RULES">,
  sendResponse: SendResponse,
): Promise<void> {
  if (isEnterpriseBuild()) {
    sendResponse({
      type: "APPLY_DEV_COMPANY_RULES_RESULT",
      payload: {
        success: false,
        error: "Developer rules are disabled in the enterprise build.",
      },
    } satisfies ApplyDevCompanyRulesResponse);
    return;
  }
  const settings = await loadSettings();
  if (companyRulesLocked(settings)) {
    sendResponse({
      type: "APPLY_DEV_COMPANY_RULES_RESULT",
      payload: {
        success: false,
        error: "Company rules are disabled or locked by the kill switch.",
      },
    } satisfies ApplyDevCompanyRulesResponse);
    return;
  }
  try {
    const normalized = normalizeCompanyRuleBundle(message.payload.bundle);
    await ensureOffscreen();
    const result = await applyCompanyRules(normalized.rules);
    // Persist only after a successful apply: a failed apply must not leave a never-live bundle stored.
    await chrome.storage.local.set({
      [COMPANY_SECRET_STORAGE_KEYS.DEV_RULES]: normalized,
    });
    await recordAuditBestEffort({
      type: "policy.changed",
      severity: "warning",
      source: "background",
      reasonCode: "company-rules-dev-applied",
    });
    sendResponse({
      type: "APPLY_DEV_COMPANY_RULES_RESULT",
      payload: { success: true, applied: result.applied, skipped: result.skipped },
    } satisfies ApplyDevCompanyRulesResponse);
  } catch (error) {
    sendResponse({
      type: "APPLY_DEV_COMPANY_RULES_RESULT",
      payload: {
        success: false,
        error: error instanceof CompanyRuleBundleError
          ? error.errors.join(" ")
          : toErrorMessage(error),
      },
    } satisfies ApplyDevCompanyRulesResponse);
  }
}

async function handleClearDevCompanyRules(sendResponse: SendResponse): Promise<void> {
  try {
    const stored = await chrome.storage.local.get([
      COMPANY_SECRET_STORAGE_KEYS.DEV_RULES,
      COMPANY_SECRET_STORAGE_KEYS.CACHE,
    ]);
    const devRules = stored[COMPANY_SECRET_STORAGE_KEYS.DEV_RULES]?.rules;
    const cachedRules = stored[COMPANY_SECRET_STORAGE_KEYS.CACHE]?.rules;
    await ensureOffscreen();
    await applyCompanyRules([]);
    // Clear storage only after the live rules are cleared: a failed apply
    // must not lose the stored dev bundle.
    await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.DEV_RULES);
    // The last applied bundle is also the rollback target. Drop it only
    // when it is the dev bundle, so a company LKG survives a clear.
    if (sameRules(devRules, cachedRules)) {
      await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.CACHE);
    }
    await runCompanySecretsSync();
    await recordAuditBestEffort({
      type: "policy.changed",
      severity: "warning",
      source: "background",
      reasonCode: "company-rules-dev-cleared",
    });
    sendResponse({
      type: "CLEAR_DEV_COMPANY_RULES_RESULT",
      payload: { success: true },
    } satisfies ClearDevCompanyRulesResponse);
  } catch (error) {
    sendResponse({
      type: "CLEAR_DEV_COMPANY_RULES_RESULT",
      payload: {
        success: false,
        error: toErrorMessage(error),
      },
    } satisfies ClearDevCompanyRulesResponse);
  }
}

/** NER is globally off: answer with the fixed off-status envelope. */
function respondNerOff(sendResponse: SendResponse): void {
  sendResponse({
    type: "NER_STATUS",
    payload: fallbackNerStatus("off", "Local AI detection is turned off."),
  } satisfies NerStatusResponse);
}

/** NER status envelope for a failed offscreen operation. */
function nerFallbackStatus(
  config: ReturnType<typeof detectionOptionsFromSettings>,
  settings: Settings,
  error: unknown,
): ReturnType<typeof fallbackNerStatus> {
  return fallbackNerStatus(config.ner_provider ?? settings.nerProvider, toErrorMessage(error));
}

async function handleGetNerStatus(
  message: RoutedMessage<"GET_NER_STATUS">,
  sendResponse: SendResponse,
): Promise<void> {
  const settings = await loadSettings();
  const config = detectionOptionsFromSettings(settings, message.payload?.config);
  if (config.ner_provider === "off") {
    respondNerOff(sendResponse);
    return;
  }

  const request: GetNerStatusRequest = {
    type: "GET_NER_STATUS",
    payload: { config },
  };
  try {
    const response: NerStatusResponse = await withOffscreenOperation(() => chrome.runtime.sendMessage(request));
    sendResponse(response);
  } catch (err) {
    sendResponse({
      type: "NER_STATUS",
      payload: nerFallbackStatus(config, settings, err),
    } satisfies NerStatusResponse);
  }
}

async function handleLogFeedback(
  message: RoutedMessage<"LOG_FEEDBACK">,
  sendResponse: SendResponse,
): Promise<void> {
  await logFeedback(message.payload);
  sendResponse({ ok: true });
}

async function handleOpenOptionsPage(
  message: RoutedMessage<"OPEN_OPTIONS_PAGE">,
  sendResponse: SendResponse,
): Promise<void> {
  await chrome.tabs.create({ url: message.payload.url });
  sendResponse({ ok: true });
}

async function handleGetSystemCompatibilityStatus(sendResponse: SendResponse): Promise<void> {
  const response = await ensureSystemCheckResult();
  sendResponse(response);
}

async function handleWarmUpLocalAi(
  message: RoutedMessage<"WARM_UP_LOCAL_AI">,
  sendResponse: SendResponse,
): Promise<void> {
  const settings = await loadSettings();
  const config = detectionOptionsFromSettings(settings, message.payload?.config);
  if (config.ner_provider === "off") {
    respondNerOff(sendResponse);
    return;
  }

  try {
    const status: NerStatusResponse = await withOffscreenOperation(async () => {
      await chrome.runtime.sendMessage({
        type: "DETECT_PII",
        payload: {
          requestId: `local-ai-warmup-${Date.now()}`,
          text: "Alice from Acme visited Berlin.",
          config,
        },
      } satisfies DetectPiiRequest);
      return chrome.runtime.sendMessage({ type: "GET_NER_STATUS", payload: { config } });
    });
    await persistWarmupOutcome(status.payload);
    sendResponse(status);
  } catch (err) {
    const fallback = nerFallbackStatus(config, settings, err);
    await persistWarmupOutcome(fallback);
    sendResponse({ type: "NER_STATUS", payload: fallback } satisfies NerStatusResponse);
  }
}

async function handleSupportedPageActivity(
  message: RoutedMessage<"SUPPORTED_PAGE_ACTIVITY">,
  sender: chrome.runtime.MessageSender,
  sendResponse: SendResponse,
): Promise<void> {
  await recordSupportedPageActivity(sender, message.payload.visible);
  sendResponse({ ok: true });
}

async function handleReRunSystemCheck(sendResponse: SendResponse): Promise<void> {
  const signals = await collectPassiveSignals();
  const previous = await loadSystemCheckResult();
  const rebuilt = buildSystemCheckResult(signals, Date.now(), previous);
  await saveSystemCheckResult(rebuilt);

  const settings = await loadSettings();
  const pendingCriticalRecommendation =
    rebuilt.recommendation === "auto-disable-local-ai"
    && settings.nerProvider === "transformers"
    && !rebuilt.lowMemoryOverride;

  sendResponse({
    type: "SYSTEM_COMPATIBILITY_STATUS",
    payload: rebuilt,
    pendingCriticalRecommendation,
  });
}

async function handleApplyCriticalRecommendation(
  message: RoutedMessage<"APPLY_CRITICAL_RECOMMENDATION">,
  sendResponse: SendResponse,
): Promise<void> {
  const current = await loadSystemCheckResult();
  if (!current) {
    sendResponse({ error: "No stored system check result" });
    return;
  }
  if (message.payload.accepted) {
    const settings = await loadSettings();
    const wasRunningLocalAi = settings.nerProvider === "transformers";
    if (wasRunningLocalAi) {
      await saveSettings({ nerProvider: "off" });
    }
    await closeOffscreenBestEffort();
    // Record the auto-disable only when local AI actually ran: a stale
    // recommendation over another provider must not rewrite the stored state.
    const updated = wasRunningLocalAi ? await recordLowMemoryAutoDisable(current) : current;
    sendResponse({ type: "SYSTEM_COMPATIBILITY_STATUS", payload: updated } satisfies SystemCompatibilityStatusResponse);
  } else {
    const updated = await recordRecommendationDeclined();
    sendResponse({
      type: "SYSTEM_COMPATIBILITY_STATUS",
      payload: updated ?? current,
    } satisfies SystemCompatibilityStatusResponse);
  }
}

async function handleDismissCriticalLocalAiModal(sendResponse: SendResponse): Promise<void> {
  const updated = await markCriticalModalDismissed();
  sendResponse({ ok: true, payload: updated });
}

async function handleSetLocalAiDetection(
  message: RoutedMessage<"SET_LOCAL_AI_DETECTION">,
  sendResponse: SendResponse,
): Promise<void> {
  const response = await ensureSystemCheckResult();
  if (message.payload.enabled) {
    await saveSettings({ nerProvider: "transformers" });
    const updated = response.payload.tier === "critical"
      ? await recordLowMemoryOverride()
      : await recordLocalAiEnabled();
    sendResponse({ type: "SYSTEM_COMPATIBILITY_STATUS", payload: updated ?? response.payload } satisfies SystemCompatibilityStatusResponse);
  } else {
    await saveSettings({ nerProvider: "off" });
    await closeOffscreenBestEffort();
    const current = await loadSystemCheckResult();
    // Route the ensured result through the same off-marking so the response
    // never reports a stale localAiState from before the off switch. The cast
    // is sound: ensureSystemCheckResult always yields a full SystemCheckResult
    // at runtime (stored or freshly built); the message type only declares the
    // UI-facing subset.
    const updated = await recordUserLocalAiOff(current ?? (response.payload as SystemCheckResult));
    sendResponse({ type: "SYSTEM_COMPATIBILITY_STATUS", payload: updated } satisfies SystemCompatibilityStatusResponse);
  }
}

async function handleAuditAppend(
  message: RoutedMessage<"AUDIT_APPEND">,
  sender: chrome.runtime.MessageSender,
  sendResponse: SendResponse,
): Promise<void> {
  try {
    const event = await appendConfiguredAuditEvent({
      ...message.payload,
      source: auditSourceFromSender(sender),
    });
    sendResponse({
      type: "AUDIT_APPEND_RESULT",
      payload: event ? { accepted: true, sequence: event.sequence } : { accepted: true },
    });
  } catch {
    // Rejecting an invalid or out-of-sequence append must not break the
    // caller. The result is explicit so a test can assert it.
    sendResponse({
      type: "AUDIT_APPEND_RESULT",
      payload: { accepted: false },
    });
  }
}

async function handleAuditQuery(
  message: RoutedMessage<"AUDIT_QUERY">,
  sendResponse: SendResponse,
): Promise<void> {
  const requested = message.payload?.limit ?? 200;
  const limit = Number.isFinite(requested)
    ? Math.min(1_000, Math.max(1, Math.floor(requested)))
    : 200;
  const events = await loadAuditEvents();
  sendResponse({
    type: "AUDIT_QUERY_RESULT",
    payload: { events: events.slice(-limit) },
  });
}

async function handleAuditVerify(sendResponse: SendResponse): Promise<void> {
  sendResponse({
    type: "AUDIT_VERIFY_RESULT",
    payload: await verifyAuditChain(),
  });
}

async function handleAuditExport(sendResponse: SendResponse): Promise<void> {
  sendResponse({
    type: "AUDIT_EXPORT_RESULT",
    payload: await buildAuditExport(),
  });
}

async function handleVaultActivity(sendResponse: SendResponse): Promise<void> {
  await touchVaultAutoLock();
  sendResponse({ ok: true });
}
