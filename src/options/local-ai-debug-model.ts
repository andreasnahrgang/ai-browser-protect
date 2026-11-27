import type { Settings, SystemCompatibilityStatus } from '../shared/message-types';
import { broadcastSettings } from '../shared/settings-broadcast';
import { loadSettings, saveSettings } from '../shared/storage';
import {
  loadSystemCheckResult,
  saveSystemCheckResult,
  SYSTEM_CHECK_STORAGE_KEY,
} from '../shared/system-check-storage';
import {
  buildDebugSystemCheckResult,
  debugScenarioSettingsPatch,
  type DebugSystemCheckScenario,
} from './debug-fixtures';

export type DebugSystemCheckDeps = {
  setSystemCompatibility: (value: SystemCompatibilityStatus | null) => void;
  applySettings: (settings: Settings) => void;
  loadSystemCompatibility: () => Promise<void>;
  refreshSettings?: () => Promise<Settings>;
};

export async function applyDebugSystemCheckScenario(
  scenario: DebugSystemCheckScenario,
  deps: DebugSystemCheckDeps,
): Promise<void> {
  const result = buildDebugSystemCheckResult(scenario, await loadSystemCheckResult());
  await saveSystemCheckResult(result);
  deps.setSystemCompatibility(result);
  const partial = debugScenarioSettingsPatch(scenario);
  if (partial) {
    await saveSettings(partial);
    const updated = deps.refreshSettings
      ? await deps.refreshSettings()
      : await loadSettings();
    if (!deps.refreshSettings) deps.applySettings(updated);
    await broadcastSettings(updated);
  }
}

export async function clearDebugSystemCheck(deps: DebugSystemCheckDeps): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local?.remove) return;
  await chrome.storage.local.remove(SYSTEM_CHECK_STORAGE_KEY);
  deps.setSystemCompatibility(null);
  await deps.loadSystemCompatibility();
}
