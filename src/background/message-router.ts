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
  OpenOptionsPageRequest,
  PiiResultResponse,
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
import { runCompanySecretsSync } from "./company-secrets-lifecycle";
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
} from "../shared/system-check-storage";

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
        safeSendResponse({
          error: err instanceof Error ? err.message : String(err),
        });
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

/** True when two rule lists contain the same rule IDs. */
function sameRuleIds(left: unknown, right: unknown): boolean {
  const ids = (rules: unknown): string => {
    if (!Array.isArray(rules)) return "";
    return rules
      .map((rule) => (
        rule && typeof rule === "object" && "id" in rule ? String((rule as { id: unknown }).id) : ""
      ))
      .sort()
      .join("|");
  };
  return ids(left) === ids(right);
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


async function handleMessage(
  message: Message,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: unknown) => void,
): Promise<void> {
  switch (message.type) {
    case "DETECT_PII": {
      // Typing reviews are debounced per keystroke burst; auditing them would
      // flood the hash chain (ADR 0020). Paste and pre-send keep their audit.
      const auditDetection = message.payload.testConsole !== true && message.payload.origin !== "typing";
      if (message.payload.text.length > MAX_DETECTION_TEXT_LENGTH) {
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
        break;
      }
      const settings = await loadSettings();
      const config = detectionOptionsFromSettings(settings, message.payload.config);
      const request: DetectPiiRequest = {
        ...message,
        payload: { ...message.payload, config },
      };
      // Forward to offscreen document and relay response back. If explicit
      // cancellation force-closes the offscreen document, translate the broken
      // message channel back into a normal cancellation response.
      try {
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
      } catch (err) {
        if (consumeCanceledDetection(message.payload.requestId)) {
          sendResponse(canceledResponse(message.payload.requestId));
          break;
        }
        if (auditDetection) {
          await recordDetectionAudit("failed", [], 0);
        }
        sendResponse({
          type: "PII_RESULT",
          payload: { requestId: message.payload.requestId, spans: [], timings: { totalMs: 0 } },
          error: err instanceof Error ? err.message : String(err),
        });
      }
      break;
    }

    case "CANCEL_DETECTION": {
      const { requestId } = message.payload;
      rememberCanceledDetection(requestId);
      sendResponse(canceledResponse(requestId));
      void cancelOffscreenBestEffort(requestId);
      break;
    }

    case "ADAPTER_HEALTH": {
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
        void appendConfiguredAuditEvent({
          type: "error",
          severity: "warning",
          source: "content",
          errorCode: "adapter-input-missing",
        }).catch(() => undefined);
      }
      sendResponse({ success: true });
      break;
    }

    case "SYNC_CUSTOM_SITES": {
      const registered = await syncCustomSites();
      sendResponse({ success: true, registered });
      break;
    }

    case "GET_COMPANY_SECRETS_STATUS": {
      const stored = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.STATUS);
      sendResponse({
        type: "COMPANY_SECRETS_STATUS",
        payload: parseCompanySecretsPackStatus(stored[COMPANY_SECRET_STORAGE_KEYS.STATUS]),
      } satisfies CompanySecretsStatusResponse);
      break;
    }

    case "ROLLBACK_COMPANY_RULES": {
      const settings = await loadSettings();
      if (!settings.enabled || settings.killSwitch === true || !settings.companySecrets?.enabled) {
        sendResponse({
          type: "ROLLBACK_COMPANY_RULES_RESULT",
          payload: {
            success: false,
            applied: 0,
            error: "Company rules are disabled or locked by the kill switch.",
          },
        } satisfies RollbackCompanyRulesResponse);
        break;
      }
      try {
        const result = await rollbackCompanyRules();
        await appendConfiguredAuditEvent({
          type: "policy.changed",
          severity: "warning",
          source: "background",
          reasonCode: "company-rules-rollback",
        }).catch(() => undefined);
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
            error: error instanceof Error ? error.message : String(error),
          },
        } satisfies RollbackCompanyRulesResponse);
      }
      break;
    }

    case "APPLY_DEV_COMPANY_RULES": {
      const settings = await loadSettings();
      if (!settings.enabled || settings.killSwitch === true || !settings.companySecrets?.enabled) {
        sendResponse({
          type: "APPLY_DEV_COMPANY_RULES_RESULT",
          payload: {
            success: false,
            error: "Company rules are disabled or locked by the kill switch.",
          },
        } satisfies ApplyDevCompanyRulesResponse);
        break;
      }
      try {
        const normalized = normalizeCompanyRuleBundle(message.payload.bundle);
        await chrome.storage.local.set({
          [COMPANY_SECRET_STORAGE_KEYS.DEV_RULES]: normalized,
        });
        await ensureOffscreen();
        const result = await applyCompanyRules(normalized.rules);
        await appendConfiguredAuditEvent({
          type: "policy.changed",
          severity: "warning",
          source: "background",
          reasonCode: "company-rules-dev-applied",
        }).catch(() => undefined);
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
              : error instanceof Error ? error.message : String(error),
          },
        } satisfies ApplyDevCompanyRulesResponse);
      }
      break;
    }

    case "CLEAR_DEV_COMPANY_RULES": {
      try {
        const stored = await chrome.storage.local.get([
          COMPANY_SECRET_STORAGE_KEYS.DEV_RULES,
          COMPANY_SECRET_STORAGE_KEYS.CACHE,
        ]);
        const devRules = stored[COMPANY_SECRET_STORAGE_KEYS.DEV_RULES]?.rules;
        const cachedRules = stored[COMPANY_SECRET_STORAGE_KEYS.CACHE]?.rules;
        await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.DEV_RULES);
        // The last applied bundle is also the rollback target. Drop it only
        // when it is the dev bundle, so a company LKG survives a clear.
        if (sameRuleIds(devRules, cachedRules)) {
          await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.CACHE);
        }
        await ensureOffscreen();
        await applyCompanyRules([]);
        await runCompanySecretsSync();
        await appendConfiguredAuditEvent({
          type: "policy.changed",
          severity: "warning",
          source: "background",
          reasonCode: "company-rules-dev-cleared",
        }).catch(() => undefined);
        sendResponse({
          type: "CLEAR_DEV_COMPANY_RULES_RESULT",
          payload: { success: true },
        } satisfies ClearDevCompanyRulesResponse);
      } catch (error) {
        sendResponse({
          type: "CLEAR_DEV_COMPANY_RULES_RESULT",
          payload: {
            success: false,
            error: error instanceof Error ? error.message : String(error),
          },
        } satisfies ClearDevCompanyRulesResponse);
      }
      break;
    }

    case "GET_NER_STATUS": {
      const settings = await loadSettings();
      const config = detectionOptionsFromSettings(settings, message.payload?.config);
      if (config.ner_provider === "off") {
        sendResponse({
          type: "NER_STATUS",
          payload: fallbackNerStatus("off", "Local AI detection is turned off."),
        } satisfies NerStatusResponse);
        break;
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
          payload: fallbackNerStatus(
            config.ner_provider ?? settings.nerProvider,
            err instanceof Error ? err.message : String(err),
          ),
        } satisfies NerStatusResponse);
      }
      break;
    }

    case "LOG_FEEDBACK": {
      await logFeedback(message.payload);
      sendResponse({ ok: true });
      break;
    }

    case "PII_RESULT": {
      // This comes from the offscreen document — forward to the requesting tab
      // The content script will receive this via its own message listener
      sendResponse({ ok: true });
      break;
    }

    case "OPEN_OPTIONS_PAGE": {
      const req = message as OpenOptionsPageRequest;
      await chrome.tabs.create({ url: req.payload.url });
      sendResponse({ ok: true });
      break;
    }

    case "GET_SYSTEM_COMPATIBILITY_STATUS": {
      const response = await ensureSystemCheckResult();
      sendResponse(response);
      break;
    }

    case "WARM_UP_LOCAL_AI": {
      const settings = await loadSettings();
      const config = detectionOptionsFromSettings(settings, message.payload?.config);
      if (config.ner_provider === "off") {
        sendResponse({
          type: "NER_STATUS",
          payload: fallbackNerStatus("off", "Local AI detection is turned off."),
        } satisfies NerStatusResponse);
        break;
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
        const fallback = fallbackNerStatus(
          config.ner_provider ?? settings.nerProvider,
          err instanceof Error ? err.message : String(err),
        );
        await persistWarmupOutcome(fallback);
        sendResponse({ type: "NER_STATUS", payload: fallback } satisfies NerStatusResponse);
      }
      break;
    }

    case "SUPPORTED_PAGE_ACTIVITY": {
      await recordSupportedPageActivity(sender, message.payload.visible);
      sendResponse({ ok: true });
      break;
    }

    case "RE_RUN_SYSTEM_CHECK": {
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
      break;
    }

    case "APPLY_CRITICAL_RECOMMENDATION": {
      const current = await loadSystemCheckResult();
      if (!current) {
        sendResponse({ error: "No stored system check result" });
        break;
      }
      if (message.payload.accepted) {
        const settings = await loadSettings();
        if (settings.nerProvider === "transformers") {
          await saveSettings({ nerProvider: "off" });
        }
        await closeOffscreenBestEffort();
        const updated = await recordLowMemoryAutoDisable(current);
        sendResponse({ type: "SYSTEM_COMPATIBILITY_STATUS", payload: updated } satisfies SystemCompatibilityStatusResponse);
      } else {
        const updated = await recordRecommendationDeclined();
        sendResponse({
          type: "SYSTEM_COMPATIBILITY_STATUS",
          payload: updated ?? current,
        } satisfies SystemCompatibilityStatusResponse);
      }
      break;
    }

    case "DISMISS_CRITICAL_LOCAL_AI_MODAL": {
      const updated = await markCriticalModalDismissed();
      sendResponse({ ok: true, payload: updated });
      break;
    }

    case "SET_LOCAL_AI_DETECTION": {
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
        const updated = current ? await recordUserLocalAiOff(current) : response.payload;
        sendResponse({ type: "SYSTEM_COMPATIBILITY_STATUS", payload: updated } satisfies SystemCompatibilityStatusResponse);
      }
      break;
    }

    case "AUDIT_APPEND": {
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
      break;
    }

    case "AUDIT_QUERY": {
      const requested = message.payload?.limit ?? 200;
      const limit = Number.isFinite(requested)
        ? Math.min(1_000, Math.max(1, Math.floor(requested)))
        : 200;
      const events = await loadAuditEvents();
      sendResponse({
        type: "AUDIT_QUERY_RESULT",
        payload: { events: events.slice(-limit) },
      });
      break;
    }

    case "AUDIT_VERIFY": {
      sendResponse({
        type: "AUDIT_VERIFY_RESULT",
        payload: await verifyAuditChain(),
      });
      break;
    }

    case "AUDIT_EXPORT": {
      sendResponse({
        type: "AUDIT_EXPORT_RESULT",
        payload: await buildAuditExport(),
      });
      break;
    }

    case "VAULT_ACTIVITY": {
      await touchVaultAutoLock();
      sendResponse({ ok: true });
      break;
    }

    default:
      sendResponse({ error: "Unknown message type" });
  }
}
