import type {
  DetectPiiRequest,
  GetNerStatusRequest,
  Message,
  NerStatusResponse,
  OpenOptionsPageRequest,
  PiiResultResponse,
  SystemCompatibilityStatusResponse,
} from "../shared/message-types";
import { detectionOptionsFromSettings, fallbackNerStatus } from "../shared/detection-config";
import { loadSettings, logFeedback, saveSettings } from "../shared/storage";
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
import {
  cancelOffscreenBestEffort,
  canceledResponse,
  closeOffscreenBestEffort,
  withOffscreenOperation,
} from "./offscreen-lifecycle";
import { collectPassiveSignals, ensureSystemCheckResult } from "./system-check-orchestrator";
import { persistWarmupOutcome, recordSupportedPageActivity } from "./local-ai-warmup";

const canceledDetectionIds = new Set<string>();

function rememberCanceledDetection(requestId: string): void {
  canceledDetectionIds.add(requestId);
  setTimeout(() => canceledDetectionIds.delete(requestId), 300000);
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

/** Handle messages from content scripts and popup. */
export function registerBackgroundMessageRouter(): void {
  chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
    if (!isBackgroundRequest(message)) {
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

function isBackgroundRequest(message: Message): boolean {
  return message.type === "DETECT_PII"
    || message.type === "CANCEL_DETECTION"
    || message.type === "GET_NER_STATUS"
    || message.type === "LOG_FEEDBACK"
    || message.type === "OPEN_OPTIONS_PAGE"
    || message.type === "GET_SYSTEM_COMPATIBILITY_STATUS"
    || message.type === "SET_LOCAL_AI_DETECTION"
    || message.type === "WARM_UP_LOCAL_AI"
    || message.type === "SUPPORTED_PAGE_ACTIVITY"
    || message.type === "DISMISS_CRITICAL_LOCAL_AI_MODAL"
    || message.type === "RE_RUN_SYSTEM_CHECK"
    || message.type === "APPLY_CRITICAL_RECOMMENDATION";
}

async function handleMessage(
  message: Message,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: unknown) => void,
): Promise<void> {
  switch (message.type) {
    case "DETECT_PII": {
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
        sendResponse(response);
      } catch (err) {
        if (canceledDetectionIds.delete(message.payload.requestId)) {
          sendResponse(canceledResponse(message.payload.requestId));
          break;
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

    default:
      sendResponse({ error: "Unknown message type" });
  }
}
