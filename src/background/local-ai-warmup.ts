import type {
  DetectPiiRequest,
  NerStatusResponse,
  Settings,
} from "../shared/message-types";
import { detectionOptionsFromSettings, fallbackNerStatus } from "../shared/detection-config";
import { shouldAutoWarmLocalAi } from "../shared/local-ai-warmup-gate";
import { loadSettings, saveSettings } from "../shared/storage";
import {
  recordLoadFailure,
  recordRuntimeState,
} from "../shared/system-check-storage";
import {
  clearSupportedPageActivity,
  isSupportedPageUrl,
  noteSupportedPageActivity,
  scheduleOffscreenIdleUnload,
  withOffscreenOperation,
} from "./offscreen-lifecycle";
import { ensureSystemCheckResult } from "./system-check-orchestrator";

let activityWarmupInFlight: Promise<void> | null = null;

export async function persistWarmupOutcome(status: NerStatusResponse["payload"]): Promise<void> {
  if (status.state === "failed" || status.state === "unavailable") {
    const reason = status.message ?? "Local AI failed to load.";
    const settings = await loadSettings();
    if (settings.nerProvider === "transformers") {
      await saveSettings({ nerProvider: "off" });
    }
    await recordLoadFailure(reason);
    return;
  }
  await recordRuntimeState(status.state);
}

async function warmUpLocalAiFromActivity(settings: Settings): Promise<void> {
  if (!settings.autoWarmLocalAiOnActiveSupportedPage || activityWarmupInFlight) return;

  const systemStatus = (await ensureSystemCheckResult()).payload;
  if (!shouldAutoWarmLocalAi(settings, systemStatus, null)) return;

  activityWarmupInFlight = (async () => {
    const config = detectionOptionsFromSettings(settings);
    try {
      await withOffscreenOperation(async () => {
        await chrome.runtime.sendMessage({
          type: "DETECT_PII",
          payload: {
            requestId: `local-ai-active-page-warmup-${Date.now()}`,
            text: "Alice from Acme visited Berlin.",
            config,
          },
        } satisfies DetectPiiRequest);
        const status: NerStatusResponse = await chrome.runtime.sendMessage({ type: "GET_NER_STATUS", payload: { config } });
        await persistWarmupOutcome(status.payload);
      });
    } catch (err) {
      const fallback = fallbackNerStatus(
        config.ner_provider ?? settings.nerProvider,
        err instanceof Error ? err.message : String(err),
      );
      await persistWarmupOutcome(fallback);
    } finally {
      activityWarmupInFlight = null;
    }
  })();

  await activityWarmupInFlight;
}

export async function recordSupportedPageActivity(
  sender: chrome.runtime.MessageSender,
  visible: boolean,
): Promise<void> {
  const tabId = sender.tab?.id;
  if (typeof tabId !== "number") return;

  if (!visible) {
    clearSupportedPageActivity(tabId);
    void scheduleOffscreenIdleUnload();
    return;
  }

  const settings = await loadSettings();
  if (!settings.enabled || settings.nerProvider === "off") return;
  if (!isSupportedPageUrl(sender.tab?.url, settings)) return;

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (activeTab?.id !== tabId) return;

  noteSupportedPageActivity(tabId);
  void scheduleOffscreenIdleUnload();
  void warmUpLocalAiFromActivity(settings);
}
