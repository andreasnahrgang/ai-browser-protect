import { writable, type Writable } from 'svelte/store';
import type {
  AllowlistEntry,
  BlocklistEntry,
  CancelDetectionBehavior,
  EntityType,
  GroupName,
  LocalAiUnloadTimeoutMs,
  ReplacementModeSetting,
  Settings,
  SettingsUpdatedMessage,
  SystemCompatibilityStatus,
} from '../shared/message-types';
import { GROUP_NAMES } from '../shared/category-groups';
import type { CompanySecretsPackStatus } from '../shared/company-secrets';
import {
  type IdentityRecord,
  type IdentityVaultData,
  type IdentityVaultState,
  VaultLockedError,
  changeIdentityVaultPassphrase,
  clearIdentityVault,
  deleteRecord,
  disableIdentityVaultOsUnlock,
  emptyVaultData,
  enableIdentityVaultOsUnlock,
  loadIdentityVaultState,
  lockIdentityVault,
  recordsByRecency,
  removeIdentityVaultEncryption,
  saveIdentityVault,
  setupIdentityVaultEncryption,
  unlockIdentityVault,
  unlockIdentityVaultWithOs,
  updateRecord,
} from '../shared/identity-vault';
import { loadSettings, saveSettings } from '../shared/storage';
import {
  ADAPTER_HEALTH_STORAGE_KEY,
  type AdapterHealthReport,
} from '../shared/adapter-health';
import {
  RULE_HITS_STORAGE_KEY,
  type RuleDiagnosticsSnapshot,
} from '../shared/rule-diagnostics';
import { COMPANY_SECRETS_SYNC_LOG_KEY, COMPANY_SECRET_STORAGE_KEYS } from '../shared/company-secrets';
import type { RuleTestMatch } from '../shared/rule-test-console';

import { createAllowlistModel } from './allowlist-model';
import { createLocalAiModel } from './local-ai-model';
import { createSettingsActionsModel } from './settings-actions-model';
import { createVaultModel } from './vault-model';
import { createAuditModel } from './audit-model';
import { createPolicyModel } from './policy-model';
import { createRulesModel } from './rules-model';
import { createEnforcementModel } from './enforcement-model';
import type { DebugSystemCheckScenario } from './debug-fixtures';
import { createBlocklistModel } from './blocklist-model';
import { VAULT_SESSION_KEY } from '../shared/crypto/vault-key-store';
import { emitAuditEvent } from '../shared/audit/client';
import { touchVaultActivity } from '../shared/crypto/vault-activity';
import type { OsKeyProvider, OsWrapInfo } from '../shared/crypto/vault-crypto';
import { getOsVaultKeyStatus } from '../shared/crypto/os-vault-key';
import type { AuditEvent, AuditVerificationResult } from '../shared/audit/types';
import type { ManagedPolicyState } from '../shared/managed-policy';
import type { EnforcementMode } from '../shared/message-types';
export type ListError = string | null;

export type OptionsModel = {
  settings: Writable<Settings | null>;
  managed: Writable<ManagedPolicyState>;
  vaultData: Writable<IdentityVaultData>;
  vaultRecords: Writable<IdentityRecord[]>;
  vaultLockState: Writable<'unencrypted' | 'locked' | 'unlocked'>;
  vaultOsWrap: Writable<OsWrapInfo | null>;
  vaultOsAvailable: Writable<boolean>;
  vaultOsProvider: Writable<OsKeyProvider | null>;
  auditEvents: Writable<AuditEvent[]>;
  auditVerification: Writable<AuditVerificationResult | null>;
  auditBusy: Writable<boolean>;
  ruleDiagnostics: Writable<RuleDiagnosticsSnapshot | null>;
  adapterHealth: Writable<Record<string, AdapterHealthReport>>;
  packStatus: Writable<CompanySecretsPackStatus | null>;
  allowlistError: Writable<ListError>;
  blocklistError: Writable<ListError>;
  systemCompatibility: Writable<SystemCompatibilityStatus | null>;
  localAiWarmupState: Writable<'idle' | 'loading' | 'ready' | 'failed'>;
  groupNames: readonly GroupName[];

  setLocalAiDetection: (enabled: boolean) => Promise<void>;
  retryLocalAi: () => Promise<void>;
  rerunSystemCheck: () => Promise<void>;
  setNerModelChoice: (value: string) => Promise<void>;
  setLocalAiUnloadTimeoutMs: (value: LocalAiUnloadTimeoutMs) => Promise<void>;
  setKeepLocalAiLoadedWhileActive: (enabled: boolean) => Promise<void>;
  setAutoWarmLocalAiOnActiveSupportedPage: (enabled: boolean) => Promise<void>;
  setSensitivityMode: (mode: Settings['sensitivityMode']) => Promise<void>;
  setGlobalThreshold: (value: number) => Promise<void>;
  setGroupThreshold: (group: GroupName, value: number) => Promise<void>;

  addAllowlistEntry: (pattern: string) => Promise<boolean>;
  removeAllowlistEntry: (index: number) => Promise<void>;
  clearAllowlistError: () => void;

  addBlocklistEntry: (pattern: string, scope: EntityType) => Promise<boolean>;
  removeBlocklistEntry: (index: number) => Promise<void>;
  updateBlocklistCategory: (index: number, scope: EntityType) => Promise<void>;
  clearBlocklistError: () => void;

  setVaultEnabled: (enabled: boolean) => Promise<void>;
  setDefaultReplacementMode: (mode: ReplacementModeSetting) => Promise<void>;
  updateVaultRecord: (id: string, patch: Parameters<typeof updateRecord>[2]) => Promise<void>;
  deleteVaultRecord: (id: string) => Promise<void>;
  exportVault: () => void;
  importVault: (file: File) => Promise<{ imported: number } | { error: string }>;
  clearUnpinned: () => Promise<number>;
  setVaultPassphrase: (passphrase: string) => Promise<void>;
  unlockVault: (passphrase: string) => Promise<void>;
  unlockVaultWithOs: () => Promise<void>;
  enableVaultOsUnlock: () => Promise<void>;
  disableVaultOsUnlock: () => Promise<void>;
  lockVault: () => Promise<void>;
  changeVaultPassphrase: (currentPassphrase: string, nextPassphrase: string) => Promise<void>;
  removeVaultEncryption: (passphrase: string) => Promise<void>;
  resetVault: () => Promise<void>;
  refreshAudit: () => Promise<void>;
  refreshRuleDiagnostics: () => Promise<void>;
  refreshAdapterHealth: () => Promise<void>;
  refreshPackStatus: () => Promise<void>;
  clearRuleDiagnostics: () => Promise<void>;
  testRules: (text: string) => Promise<{ matches: RuleTestMatch[]; error?: string }>;
  grantCustomSite: (host: string) => Promise<boolean>;
  verifyAudit: () => Promise<void>;
  exportAudit: () => Promise<void>;
  clearAudit: () => Promise<void>;
  setAuditEnabled: (enabled: boolean) => Promise<void>;
  setAuditRetentionDays: (days: number) => Promise<void>;
  setAuditMaxEntries: (entries: number) => Promise<void>;
  setVaultAutoLockMinutes: (minutes: number) => Promise<void>;

  setCancelDetectionBehavior: (value: CancelDetectionBehavior) => Promise<void>;
  setEnforcementMode: (value: EnforcementMode) => Promise<void>;
  setSkipCodeBlocks: (value: boolean) => Promise<void>;

  setDebug: (value: boolean) => Promise<void>;
  applyDebugSystemCheckScenario: (scenario: DebugSystemCheckScenario) => Promise<void>;
  clearDebugSystemCheck: () => Promise<void>;
};

export type { DebugSystemCheckScenario } from './debug-fixtures';

async function broadcastSettings(settings: Settings): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.query) return;
  const message: SettingsUpdatedMessage = { type: 'SETTINGS_UPDATED', payload: settings };
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map((tab) => (tab.id ? chrome.tabs.sendMessage(tab.id, message).catch(() => undefined) : undefined)),
  );
}

export function createOptionsModel(): OptionsModel {
  const settings = writable<Settings | null>(null);

  let currentSettings: Settings | null = null;

  function applySettings(next: Settings): void {
    currentSettings = next;
    settings.set(next);
  }

  const policy = createPolicyModel({ applySettings });

  async function saveAndBroadcast(partial: Partial<Settings>): Promise<void> {
    await saveSettings(partial);
    void emitAuditEvent({
      type: 'policy.changed',
      policyKeys: Object.keys(partial).sort(),
    });
    const updated = await policy.refresh();
    await broadcastSettings(updated);
  }

  const localAi = createLocalAiModel({
    getSettings: () => currentSettings,
    applySettings,
    saveAndBroadcast,
    refreshSettings: policy.refresh,
  });

  const settingsActions = createSettingsActionsModel({
    getSettings: () => currentSettings,
    saveAndBroadcast,
  });

  const vault = createVaultModel({ saveAndBroadcast });

  const allowlist = createAllowlistModel({
    getSettings: () => currentSettings,
    saveAndBroadcast,
  });
  const blocklist = createBlocklistModel({
    getSettings: () => currentSettings,
    saveAndBroadcast,
  });

  const audit = createAuditModel({ saveAndBroadcast });
  const rules = createRulesModel();
  const enforcement = createEnforcementModel({ saveAndBroadcast });

  async function init(): Promise<void> {
    await policy.refresh();
    await vault.refreshVaultState();
    await localAi.loadSystemCompatibility();
    await audit.refreshAudit();
    await rules.refreshRuleDiagnostics();
    await rules.refreshAdapterHealth();
    await rules.refreshPackStatus();
    await vault.refreshOsKeyStatus();
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'managed') {
        void policy.refresh();
        return;
      }
      if (areaName === 'session') {
        if (VAULT_SESSION_KEY in changes) void vault.refreshVaultState();
        return;
      }
      if (areaName !== 'local') return;
      if (changes['pg_settings']) {
        void policy.refresh();
      }
      if (changes['pg_identity_vault']) {
        void vault.refreshVaultState();
      }
      if (changes[ADAPTER_HEALTH_STORAGE_KEY]) {
        void rules.refreshAdapterHealth();
      }
      if (changes[COMPANY_SECRET_STORAGE_KEYS.STATUS]) {
        void rules.refreshPackStatus();
      }
      if (
        changes[RULE_HITS_STORAGE_KEY]
        || changes[COMPANY_SECRET_STORAGE_KEYS.CACHE]
        || changes[COMPANY_SECRETS_SYNC_LOG_KEY]
      ) {
        void rules.refreshRuleDiagnostics();
      }
    });
  }

  void init();

  return {
    settings,
    managed: policy.managed,
    groupNames: GROUP_NAMES,

    ...localAi.model,
    ...settingsActions,

    ...allowlist,
    ...blocklist,

    ...vault.model,

    ...audit,

    ...rules,

    setVaultAutoLockMinutes: (minutes) => saveAndBroadcast({ vaultAutoLockMinutes: minutes }),
    ...enforcement,
  };
}
