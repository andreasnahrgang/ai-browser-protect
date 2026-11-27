import type {
  SystemCompatibilityStatusResponse,
  SystemSignalsResponse,
} from "../shared/message-types";
import { loadSettings, saveSettings } from "../shared/storage";
import {
  buildSystemCheckResult,
  loadSystemCheckResult,
  recordLowMemoryAutoDisable,
  recordUserLocalAiOff,
  saveSystemCheckResult,
  type SystemCheckResult,
} from "../shared/system-check-storage";
import { closeOffscreenBestEffort } from "./offscreen-lifecycle";

const SYSTEM_CHECK_OFFSCREEN_URL = "system-check/system-check-offscreen.html";

export async function collectPassiveSignals(): Promise<SystemSignalsResponse["payload"]> {
  await closeOffscreenBestEffort();
  try {
    await (chrome.offscreen as any).createDocument({
      url: SYSTEM_CHECK_OFFSCREEN_URL,
      reasons: ["WORKERS"],
      justification: "Passive browser memory and WebGPU compatibility check",
    });
    const signalsResponse: SystemSignalsResponse = await chrome.runtime.sendMessage({ type: "COLLECT_SYSTEM_SIGNALS" });
    return signalsResponse.payload;
  } finally {
    await closeOffscreenBestEffort();
  }
}

export async function ensureSystemCheckResult(): Promise<SystemCompatibilityStatusResponse> {
  const existing = await loadSystemCheckResult();
  if (existing) {
    return { type: "SYSTEM_COMPATIBILITY_STATUS", payload: await reconcileSystemCheckWithSettings(existing) };
  }
  return runPassiveSystemCheck();
}

async function runPassiveSystemCheck(): Promise<SystemCompatibilityStatusResponse> {
  const previous = await loadSystemCheckResult();
  if (previous) {
    return { type: "SYSTEM_COMPATIBILITY_STATUS", payload: await reconcileSystemCheckWithSettings(previous) };
  }

  const signals = await collectPassiveSignals();
  const result = await applyCriticalLocalAiRecommendation(buildSystemCheckResult(signals));
  await saveSystemCheckResult(result);
  return { type: "SYSTEM_COMPATIBILITY_STATUS", payload: result };
}

export async function reconcileSystemCheckWithSettings(result: SystemCheckResult): Promise<SystemCheckResult> {
  if (result.localAiState !== "off-low-memory-auto" || result.tier === "critical") {
    return result;
  }

  const settings = await loadSettings();
  if (settings.nerProvider !== "off") return result;

  const next: SystemCheckResult = {
    ...result,
    localAiState: "enabled",
    criticalModal: "none",
    lowMemoryOverride: false,
    recommendationDeclinedAt: undefined,
    loadFailure: undefined,
  };
  await saveSettings({ nerProvider: "transformers" });
  await saveSystemCheckResult(next);
  return next;
}

async function applyCriticalLocalAiRecommendation(result: SystemCheckResult): Promise<SystemCheckResult> {
  if (result.recommendation !== "auto-disable-local-ai" || result.lowMemoryOverride) {
    return result;
  }

  const settings = await loadSettings();
  if (settings.nerProvider === "transformers") {
    await saveSettings({ nerProvider: "off" });
    await closeOffscreenBestEffort();
    return recordLowMemoryAutoDisable(result);
  }

  if (settings.nerProvider === "off" && result.localAiState === "enabled") {
    return recordUserLocalAiOff(result);
  }

  return result;
}
