import { writable, type Writable } from 'svelte/store';
import type { ReplacementModeSetting, Settings } from '../../shared/message-types';
import { clearEntityMaps } from '../../shared/storage';

export type VaultModel = {
  memoryEnabled: Writable<boolean>;
  consistentReplacementMode: Writable<boolean>;
  mappingCount: Writable<number>;
  vaultLocked: Writable<boolean>;
  clearMappings: () => Promise<void>;
  openVaultOptions: () => void;
  setMemoryEnabled: (enabled: boolean) => Promise<void>;
  setReplacementMode: (mode: ReplacementModeSetting) => Promise<void>;
};

export type VaultModelKit = {
  model: VaultModel;
  applySettings: (settings: Settings) => void;
  setMappingCount: (count: number) => void;
  setVaultLocked: (locked: boolean) => void;
};

export function createVaultModel(deps: {
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
  refreshStats: () => Promise<void>;
}): VaultModelKit {
  const memoryEnabled = writable(true);
  const consistentReplacementMode = writable(true);
  const mappingCount = writable(0);
  const vaultLocked = writable(false);

  function applySettings(settings: Settings): void {
    memoryEnabled.set(settings.identityVaultEnabled);
    consistentReplacementMode.set(settings.defaultReplacementMode === 'placeholder');
  }

  const model: VaultModel = {
    memoryEnabled,
    consistentReplacementMode,
    mappingCount,
    vaultLocked,
    clearMappings: async () => { await clearEntityMaps(); await deps.refreshStats(); },
    openVaultOptions: () => chrome.tabs.create({ url: `${chrome.runtime.getURL('options/options.html')}#vault-section` }),
    setMemoryEnabled: (value) => deps.saveAndBroadcast({ identityVaultEnabled: value }),
    setReplacementMode: (mode) => deps.saveAndBroadcast({ defaultReplacementMode: mode }),
  };

  return {
    model,
    applySettings,
    setMappingCount: mappingCount.set,
    setVaultLocked: vaultLocked.set,
  };
}
