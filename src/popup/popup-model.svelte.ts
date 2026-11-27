import { derived, writable, get, type Readable, type Writable } from 'svelte/store';
import type {
  ComposerMatchState,
  DetectionOptions,
  DetectPiiRequest,
  GetPageProtectionStateRequest,
  PageProtectionStateResponse,
  GetNerStatusRequest,
  GetSystemCompatibilityStatusRequest,
  GroupName,
  Message,
  NerModelKey,
  NerStatus,
  NerStatusChangedBroadcast,
  NerStatusResponse,
  PiiResultResponse,
  PiiSpan,
  ReplacementModeSetting,
  Settings,
  SettingsUpdatedMessage,
  SystemCompatibilityStatus,
  SystemCompatibilityStatusResponse,
} from '../shared/message-types';
import {
  ACTIVE_NER_MODELS,
  nerModelChoices,
  nerModelChoiceValue,
  parseNerModelChoice,
  runtimeNerModelKey,
  type NerModelChoice,
} from '../shared/constants';
import { GROUP_NAMES, GROUP_DEFAULT_ON, filterByGroup } from '../shared/category-groups';
import { applyAllowlistToText } from '../shared/feedback';
import { loadIdentityVaultState } from '../shared/identity-vault';
import { VAULT_SESSION_KEY } from '../shared/crypto/vault-key-store';
import { shouldAutoWarmLocalAi } from '../shared/local-ai-warmup-gate';
import { deriveResourceSummary, type ResourceSummary } from '../shared/popup-resource-summary';
import { packagedTermsUrl, PUBLIC_PROJECT_LINKS } from '../shared/project-links';
import { minResolvedThreshold, resolveThreshold } from '../shared/sensitivity-resolver';
import { SYSTEM_CHECK_STORAGE_KEY } from '../shared/system-check-storage';
import { clearEntityMaps, clearFeedback as clearFeedbackLog, getFeedbackLog, loadSettings, loadSettingsWithManaged, saveSettings } from '../shared/storage';
import { EMPTY_MANAGED_POLICY_STATE, type ManagedPolicyState } from '../shared/managed-policy';
import { createNavigationModel, type NavigationModel } from './models/navigation-model';
export { tabs } from './models/navigation-model';
export type { TabDefinition, TabId, NavigationModel } from './models/navigation-model';
import { createCategoriesModel, type DetectionCategory, type DetectionCategoryId } from './models/categories-model';
import { createVaultModel, type VaultModel } from './models/vault-model';
import { createProtectionModel, type ProtectionModel } from './models/protection-model';
import { createTestModel, type TestModel } from './models/test-model';
import { createSettingsModel, type SettingsModel } from './models/settings-model';
import { currentDetectionConfig } from './models/detection-config';
export type { DetectionCategory, DetectionCategoryId } from './models/categories-model';
import { status, type StatusPill, type StatusTone } from './models/status-pill';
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

function modelLabelFor(key: NerModelKey): string {
  return ACTIVE_NER_MODELS.find((model) => model.key === key)?.label ?? key;
}


function openExternalUrl(url: string): void {
  void chrome.tabs.create({ url });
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

type Timings = NonNullable<PiiResultResponse['payload']['timings']>;

function formatTimings(timings?: Timings): string {
  if (!timings) return '';
  if (timings.nerMs !== undefined) return ` in ${timings.totalMs}ms (NER ${timings.nerMs}ms)`;
  return ` in ${timings.totalMs}ms`;
}
function formatNoPii(timings?: Timings): string { return `No obvious PII detected${formatTimings(timings)}. Review before sending — detection can miss things.`; }
function formatResults(spans: PiiSpan[], timings?: Timings): string {
  let output = `Found ${spans.length} PII span(s)${formatTimings(timings)}:\n\n`;
  for (const span of spans) {
    output += `  "${span.text}"\n`;
    output += `    Type: ${span.entity_type}\n`;
    output += `    Score: ${(span.score * 100).toFixed(1)}%\n`;
    output += `    Position: ${span.start}-${span.end}\n`;
    output += `    Source: ${span.source}\n`;
    if (span.nerRawLabel) output += `    Raw label: ${span.nerRawLabel}\n`;
    output += `\n`;
  }
  return output;
}
function formatNerStatusLine(statusValue: NerStatus): string {
  const model = statusValue.modelLabel ? `${statusValue.modelLabel}: ` : '';
  const label = statusValue.state === 'ready' ? 'NER ready'
    : statusValue.state === 'idle' ? 'NER not loaded'
    : statusValue.state === 'loading' ? 'NER loading'
    : statusValue.state === 'failed' ? 'NER failed'
    : 'NER unavailable';
  return statusValue.message ? `${model}${label}: ${statusValue.message}` : `${model}${label}`;
}
function shortModelLabel(label: string): string {
  if (label.startsWith('AI4Privacy')) return 'AI4Privacy';
  if (label.startsWith('BardsAI')) return 'BardsAI';
  if (label.startsWith('HikmaAI')) return 'HikmaAI';
  return label;
}
