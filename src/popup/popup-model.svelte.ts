import { writable, get, type Readable, type Writable } from 'svelte/store';
import type {
  GroupName,
  Message,
  NerStatusChangedBroadcast,
  Settings,
  SettingsUpdatedMessage,
  SystemCompatibilityStatus,
} from '../shared/message-types';
import { loadIdentityVaultState } from '../shared/identity-vault';
import { VAULT_SESSION_KEY } from '../shared/crypto/vault-key-store';
import { SYSTEM_CHECK_STORAGE_KEY } from '../shared/system-check-storage';
import { getFeedbackLog, loadSettingsWithManaged, saveSettings } from '../shared/storage';
import { EMPTY_MANAGED_POLICY_STATE, type ManagedPolicyState } from '../shared/managed-policy';
import { createNavigationModel, type NavigationModel } from './models/navigation-model';
export { tabs } from './models/navigation-model';
export type { TabDefinition, TabId, NavigationModel } from './models/navigation-model';
import { createCategoriesModel, type DetectionCategory } from './models/categories-model';
import { createVaultModel, type VaultModel } from './models/vault-model';
import { createProtectionModel, type ProtectionModel } from './models/protection-model';
import { createTestModel, type TestModel } from './models/test-model';
import { createSettingsModel, type SettingsModel } from './models/settings-model';
export type { DetectionCategory, DetectionCategoryId } from './models/categories-model';
import { type StatusPill } from './models/status-pill';
export type { StatusPill, StatusTone } from './models/status-pill';
export type { VaultModel } from './models/vault-model';
export type { ProtectionModel } from './models/protection-model';
export type { TestModel } from './models/test-model';
export type { SettingsModel } from './models/settings-model';
export type { FeedbackCounts } from './models/test-model';



export type CategoriesModel = {
  categories: Writable<DetectionCategory[]>;
  enabledCount: Readable<number>;
  sensitivityMode: Writable<Settings['sensitivityMode']>;
  toggleCategory: (categoryId: GroupName) => void;
  setCategoryEnabled: (categoryId: GroupName, enabled: boolean) => Promise<void>;
  restoreDefaults: () => Promise<void>;
};
export type AppModels = {
  navigation: NavigationModel;
  managed: Writable<ManagedPolicyState>;
  protection: ProtectionModel;
  categories: CategoriesModel;
  vault: VaultModel;
  test: TestModel;
  settings: SettingsModel;
};

async function broadcastSettings(settings: Settings): Promise<void> {
  const message: SettingsUpdatedMessage = { type: 'SETTINGS_UPDATED', payload: settings };
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((tab) => tab.id ? chrome.tabs.sendMessage(tab.id, message).catch(() => undefined) : undefined));
}

export function createAppModels(): AppModels {
  let currentSettings: Settings | null = null;

  const navigation = createNavigationModel();
  const categoriesModel = createCategoriesModel({
    getSettings: () => currentSettings,
    saveAndBroadcast,
  });

  const vaultModel = createVaultModel({
    saveAndBroadcast,
    refreshStats,
  });

  const settingsModel = createSettingsModel({
    getSettings: () => currentSettings,
    saveAndBroadcast,
    warmUpNer: (config) => protection.warmUpNer(config),
    refreshNerStatus: (config) => protection.refreshNerStatus(config),
    nerStatus: { set: (value: StatusPill) => protection.model.nerStatus.set(value) } as any,
    cpuFallback: { set: (value: boolean) => protection.model.cpuFallback.set(value) } as any,
  });

  const protection = createProtectionModel({
    getSettings: () => currentSettings,
    getNerModel: () => get(settingsModel.model.nerModel),
    saveAndBroadcast,
    refreshStats,
    onSettingsLoaded: (settings) => { currentSettings = settings; },
  });

  const testModel = createTestModel({
    getSettings: () => currentSettings,
    getNerModel: () => get(settingsModel.model.nerModel),
    applySettings,
    refreshStats,
    fetchNerStatus: (config) => protection.fetchNerStatus(config),
    renderNerStatus: (statusValue) => protection.renderNerStatus(statusValue),
    nerStatus: protection.model.nerStatus,
    cpuFallback: protection.model.cpuFallback,
  });

  const managed = writable<ManagedPolicyState>(EMPTY_MANAGED_POLICY_STATE);



  function applySettings(settings: Settings): void {
    currentSettings = settings;
    protection.applySettings(settings);
    settingsModel.applySettings(settings);
    categoriesModel.applySettings(settings);
    vaultModel.applySettings(settings);
  }

  async function refreshStats(): Promise<void> {
    const [feedback, vault] = await Promise.all([getFeedbackLog(), loadIdentityVaultState()]);
    testModel.setFeedbackCounts({ confirmed: feedback.length, ignored: currentSettings?.allowlist.length ?? 0, pending: 0 });
    vaultModel.setMappingCount(vault.data.records.length);
    vaultModel.setVaultLocked(vault.locked);
  }

  async function saveAndBroadcast(partial: Partial<Settings>): Promise<void> {
    await saveSettings(partial);
    const updated = await refreshSettings();
    await broadcastSettings(updated);
    await refreshStats();
  }

  async function refreshSettings(): Promise<Settings> {
    const { settings: updated, managed: policy } = await loadSettingsWithManaged();
    applySettings(updated);
    managed.set(policy);
    return updated;
  }

  async function init(): Promise<void> {
    const { settings: loaded, managed: policy } = await loadSettingsWithManaged();
    applySettings(loaded);
    managed.set(policy);
    await protection.init();
  }

  const app: AppModels = {
    navigation,
    managed,
    protection: protection.model,
    categories: categoriesModel.model,
    vault: vaultModel.model,
    test: testModel.model,
    settings: settingsModel.model,
  };

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message: Message) => {
      if (message?.type === 'NER_STATUS_CHANGED') {
        protection.renderNerStatus((message as NerStatusChangedBroadcast).payload);
      }
      return false;
    });
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'managed') {
        void refreshSettings();
        return;
      }
      if (areaName === 'session') {
        if (VAULT_SESSION_KEY in changes) void refreshStats();
        return;
      }
      if (areaName !== 'local') return;
      if (changes['pg_settings']) {
        void refreshSettings().then(() => refreshStats());
      }
      if (changes['pg_identity_vault']) void refreshStats();
      if (changes[SYSTEM_CHECK_STORAGE_KEY]) {
        const next = changes[SYSTEM_CHECK_STORAGE_KEY].newValue as SystemCompatibilityStatus | undefined;
        protection.model.systemCompatibility.set(next ?? null);
      }
    });
  }

  void init();
  return app;
}
