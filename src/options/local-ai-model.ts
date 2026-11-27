import { writable, type Writable } from 'svelte/store';
import type {
  LocalAiUnloadTimeoutMs,
  NerStatusResponse,
  ReRunSystemCheckResponse,
  Settings,
  SystemCompatibilityStatus,
  SystemCompatibilityStatusResponse,
} from '../shared/message-types';
import { parseNerModelChoice, runtimeNerModelKey } from '../shared/constants';
import { broadcastSettings } from '../shared/settings-broadcast';
import { loadSettings } from '../shared/storage';
import type { DebugSystemCheckScenario } from './debug-fixtures';
import {
  applyDebugSystemCheckScenario,
  clearDebugSystemCheck,
  type DebugSystemCheckDeps,
} from './local-ai-debug-model';

export type LocalAiModel = {
  systemCompatibility: Writable<SystemCompatibilityStatus | null>;
  localAiWarmupState: Writable<'idle' | 'loading' | 'ready' | 'failed'>;
  setLocalAiDetection: (enabled: boolean) => Promise<void>;
  retryLocalAi: () => Promise<void>;
  rerunSystemCheck: () => Promise<void>;
  setNerModelChoice: (value: string) => Promise<void>;
  setLocalAiUnloadTimeoutMs: (value: LocalAiUnloadTimeoutMs) => Promise<void>;
  setKeepLocalAiLoadedWhileActive: (enabled: boolean) => Promise<void>;
  setAutoWarmLocalAiOnActiveSupportedPage: (enabled: boolean) => Promise<void>;
  applyDebugSystemCheckScenario: (scenario: DebugSystemCheckScenario) => Promise<void>;
  clearDebugSystemCheck: () => Promise<void>;
};

export type LocalAiModelKit = {
  model: LocalAiModel;
  loadSystemCompatibility: () => Promise<void>;
};

export function createLocalAiModel(deps: {
  getSettings: () => Settings | null;
  applySettings: (settings: Settings) => void;
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
  refreshSettings?: () => Promise<Settings>;
}): LocalAiModelKit {
  const systemCompatibility = writable<SystemCompatibilityStatus | null>(null);
  const localAiWarmupState = writable<'idle' | 'loading' | 'ready' | 'failed'>('idle');

  let currentSystemCompatibility: SystemCompatibilityStatus | null = null;

  async function loadFreshSettings(): Promise<Settings> {
    if (deps.refreshSettings) return deps.refreshSettings();
    const updated = await loadSettings();
    deps.applySettings(updated);
    return updated;
  }

  async function loadSystemCompatibility(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    const response: SystemCompatibilityStatusResponse = await chrome.runtime.sendMessage({ type: 'GET_SYSTEM_COMPATIBILITY_STATUS' });
    if (response?.type === 'SYSTEM_COMPATIBILITY_STATUS') {
      currentSystemCompatibility = response.payload;
      systemCompatibility.set(response.payload);
    }
  }

  function setSystemCompatibility(value: SystemCompatibilityStatus | null): void {
    currentSystemCompatibility = value;
    systemCompatibility.set(value);
  }

  async function warmUpLocalAi(): Promise<void> {
    const currentSettings = deps.getSettings();
    if (!currentSettings || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    localAiWarmupState.set('loading');
    try {
      const response: NerStatusResponse = await chrome.runtime.sendMessage({
        type: 'WARM_UP_LOCAL_AI',
        payload: { config: { ner_provider: 'transformers', ner_model: currentSettings.nerModel } },
      });
      const failed = response?.payload?.state === 'failed' || response?.payload?.state === 'unavailable';
      localAiWarmupState.set(failed ? 'failed' : 'ready');
    } catch {
      localAiWarmupState.set('failed');
    }
    // Background may have flipped nerProvider to 'off' and recorded a load
    // failure; reflect that here so the retry path becomes visible.
    await loadSystemCompatibility();
    await loadFreshSettings();
  }

  async function setLocalAiDetection(enabled: boolean): Promise<void> {
    if (enabled && currentSystemCompatibility?.tier === 'critical') {
      const confirmed = window.confirm(
        'Local AI detection can consume substantial memory on systems with critical browser-reported memory. Re-enable it only if you accept the risk of browser slowdown or instability.',
      );
      if (!confirmed) return;
    }

    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      const response: SystemCompatibilityStatusResponse = await chrome.runtime.sendMessage({
        type: 'SET_LOCAL_AI_DETECTION',
        payload: { enabled },
      });
      if (response?.type === 'SYSTEM_COMPATIBILITY_STATUS') {
        currentSystemCompatibility = response.payload;
        systemCompatibility.set(response.payload);
      }
      const updated = await loadFreshSettings();
      await broadcastSettings(updated);
    } else {
      await deps.saveAndBroadcast({ nerProvider: enabled ? 'transformers' : 'off' });
    }

    localAiWarmupState.set('idle');
    if (enabled) await warmUpLocalAi();
  }

  async function retryLocalAi(): Promise<void> {
    await setLocalAiDetection(true);
  }

  async function rerunSystemCheck(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    const response: ReRunSystemCheckResponse = await chrome.runtime.sendMessage({ type: 'RE_RUN_SYSTEM_CHECK' });
    if (response?.type !== 'SYSTEM_COMPATIBILITY_STATUS') return;
    currentSystemCompatibility = response.payload;
    systemCompatibility.set(response.payload);

    if (response.pendingCriticalRecommendation) {
      const confirmed = window.confirm(
        'The system check now reports critical browser-reported memory. Turning Local AI detection off keeps pattern detection active and avoids exhausting browser resources. Disable Local AI now?',
      );
      const applied: SystemCompatibilityStatusResponse = await chrome.runtime.sendMessage({
        type: 'APPLY_CRITICAL_RECOMMENDATION',
        payload: { accepted: confirmed },
      });
      if (applied?.type === 'SYSTEM_COMPATIBILITY_STATUS') {
        currentSystemCompatibility = applied.payload;
        systemCompatibility.set(applied.payload);
      }
      if (confirmed) {
        const updated = await loadFreshSettings();
        await broadcastSettings(updated);
      }
    }
  }

  const debugDeps: DebugSystemCheckDeps = {
    setSystemCompatibility,
    applySettings: deps.applySettings,
    loadSystemCompatibility,
  };

  const model: LocalAiModel = {
    systemCompatibility,
    localAiWarmupState,
    setLocalAiDetection,
    retryLocalAi,
    rerunSystemCheck,
    setNerModelChoice: async (value) => {
      const parsed = parseNerModelChoice(value);
      const patch: Partial<Settings> = { nerModel: runtimeNerModelKey(parsed.nerModel) };
      if (parsed.nerWebGpuDtype) patch.nerWebGpuDtype = parsed.nerWebGpuDtype;
      await deps.saveAndBroadcast(patch);
      // Match the popup: switching the artifact reloads the model right away
      // so load progress and failures surface here, not on the next paste.
      if (deps.getSettings()?.nerProvider !== 'off') await warmUpLocalAi();
    },
    setLocalAiUnloadTimeoutMs: (value) => deps.saveAndBroadcast({ localAiUnloadTimeoutMs: value }),
    setKeepLocalAiLoadedWhileActive: (enabled) => deps.saveAndBroadcast({ keepLocalAiLoadedWhileActive: enabled }),
    setAutoWarmLocalAiOnActiveSupportedPage: (enabled) => deps.saveAndBroadcast({ autoWarmLocalAiOnActiveSupportedPage: enabled }),
    applyDebugSystemCheckScenario: (scenario) => applyDebugSystemCheckScenario(scenario, debugDeps),
    clearDebugSystemCheck: () => clearDebugSystemCheck(debugDeps),
  };

  return { model, loadSystemCompatibility };
}
