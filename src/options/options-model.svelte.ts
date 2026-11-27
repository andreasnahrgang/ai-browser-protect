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
  AuditQueryResponse,
  AuditVerifyResponse,
  AuditExportResponse,
} from '../shared/message-types';
import { GROUP_NAMES } from '../shared/category-groups';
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
import { loadSettings, loadSettingsWithManaged, saveSettings } from '../shared/storage';
import { createAllowlistModel } from './allowlist-model';
import { createLocalAiModel } from './local-ai-model';
import { createSettingsActionsModel } from './settings-actions-model';
import type { DebugSystemCheckScenario } from './debug-fixtures';
import { createBlocklistModel } from './blocklist-model';
import { detectionOptionsFromSettings } from '../shared/detection-config';
import { buildRuleTestMatches, type RuleTestMatch } from '../shared/rule-test-console';
import {
  ADAPTER_HEALTH_STORAGE_KEY,
  parseAdapterHealth,
  type AdapterHealthReport,
} from '../shared/adapter-health';
import { VAULT_SESSION_KEY } from '../shared/crypto/vault-key-store';
import { emitAuditEvent } from '../shared/audit/client';
import { touchVaultActivity } from '../shared/crypto/vault-activity';
import type { OsKeyProvider, OsWrapInfo } from '../shared/crypto/vault-crypto';
import { getOsVaultKeyStatus } from '../shared/crypto/os-vault-key';
import type { AuditEvent, AuditVerificationResult } from '../shared/audit/types';
import { clearAuditLog } from '../shared/audit/audit-log';
import { EMPTY_MANAGED_POLICY_STATE, type ManagedPolicyState } from '../shared/managed-policy';
import { COMPANY_SECRETS_SYNC_LOG_KEY, COMPANY_SECRET_STORAGE_KEYS } from '../shared/company-secrets';
import type { EnforcementMode } from '../shared/message-types';
import {
  RULE_HITS_STORAGE_KEY,
  buildRuleDiagnostics,
  type RuleDiagnosticsSnapshot,
} from '../shared/rule-diagnostics';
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
  const managed = writable<ManagedPolicyState>(EMPTY_MANAGED_POLICY_STATE);
  const vaultData = writable<IdentityVaultData>(emptyVaultData());
  const vaultRecords = writable<IdentityRecord[]>([]);
  const vaultLockState = writable<'unencrypted' | 'locked' | 'unlocked'>('unencrypted');
  const vaultOsWrap = writable<OsWrapInfo | null>(null);
  const vaultOsAvailable = writable(false);
  const vaultOsProvider = writable<OsKeyProvider | null>(null);
  const auditEvents = writable<AuditEvent[]>([]);
  const auditVerification = writable<AuditVerificationResult | null>(null);
  const auditBusy = writable(false);
  const ruleDiagnostics = writable<RuleDiagnosticsSnapshot | null>(null);
  const adapterHealth = writable<Record<string, AdapterHealthReport>>({});

  let currentSettings: Settings | null = null;
  let currentVault: IdentityVaultData = emptyVaultData();
  let vaultStateRequest = 0;

  function applySettings(next: Settings): void {
    currentSettings = next;
    settings.set(next);
  }

  function applyVault(next: IdentityVaultData): void {
    currentVault = next;
    vaultData.set(next);
    vaultRecords.set(recordsByRecency(next));
  }

  function applyVaultState(state: IdentityVaultState): void {
    // Invalidate any older in-flight read so a slow start-up load cannot
    // overwrite a newer unlock, encryption, or storage event.
    vaultStateRequest += 1;
    applyVault(state.data);
    vaultOsWrap.set(state.osWrap);
    vaultLockState.set(state.locked ? 'locked' : state.encrypted ? 'unlocked' : 'unencrypted');
  }

  async function refreshVaultState(): Promise<void> {
    const request = ++vaultStateRequest;
    const state = await loadIdentityVaultState();
    if (request !== vaultStateRequest) return;
    applyVaultState(state);
  }

  async function refreshSettings(): Promise<Settings> {
    const { settings: updated, managed: policy } = await loadSettingsWithManaged();
    applySettings(updated);
    managed.set(policy);
    return updated;
  }

  async function saveAndBroadcast(partial: Partial<Settings>): Promise<void> {
    await saveSettings(partial);
    void emitAuditEvent({
      type: 'policy.changed',
      policyKeys: Object.keys(partial).sort(),
    });
    const updated = await refreshSettings();
    await broadcastSettings(updated);
  }

  const localAi = createLocalAiModel({
    getSettings: () => currentSettings,
    applySettings,
    saveAndBroadcast,
    refreshSettings,
  });

  const settingsActions = createSettingsActionsModel({
    getSettings: () => currentSettings,
    saveAndBroadcast,
  });

  const allowlist = createAllowlistModel({
    getSettings: () => currentSettings,
    saveAndBroadcast,
  });
  const blocklist = createBlocklistModel({
    getSettings: () => currentSettings,
    saveAndBroadcast,
  });

  async function refreshOsKeyStatus(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendNativeMessage) {
      vaultOsAvailable.set(false);
      vaultOsProvider.set(null);
      return;
    }
    // The first status call can race the native host registration right after
    // a browser start. Retry briefly before declaring the provider unavailable.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const status = await getOsVaultKeyStatus();
      if (status.available) {
        vaultOsAvailable.set(true);
        vaultOsProvider.set(status.provider);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    vaultOsAvailable.set(false);
    vaultOsProvider.set(null);
  }

  async function refreshAudit(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'AUDIT_QUERY',
        payload: { limit: 200 },
      }) as AuditQueryResponse;
      if (response?.type === 'AUDIT_QUERY_RESULT') {
        auditEvents.set([...response.payload.events].reverse());
      }
    } catch {
      // The background may be asleep or unavailable; the card keeps its state.
    }
  }

  async function refreshRuleDiagnostics(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) return;
    try {
      const [cacheStored, logStored, hitsStored] = await Promise.all([
        chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE),
        chrome.storage.local.get(COMPANY_SECRETS_SYNC_LOG_KEY),
        chrome.storage.local.get(RULE_HITS_STORAGE_KEY),
      ]);
      ruleDiagnostics.set(buildRuleDiagnostics({
        cache: cacheStored[COMPANY_SECRET_STORAGE_KEYS.CACHE],
        log: logStored[COMPANY_SECRETS_SYNC_LOG_KEY],
        hits: hitsStored[RULE_HITS_STORAGE_KEY],
      }));
    } catch {
      // Diagnostics are optional; the card keeps its last state.
    }
  }

  async function grantCustomSite(host: string): Promise<boolean> {
    if (typeof chrome === 'undefined' || !chrome.permissions?.request) return false;
    const granted = await chrome.permissions.request({ origins: [`https://${host}/*`] });
    if (granted) {
      await chrome.runtime.sendMessage({ type: 'SYNC_CUSTOM_SITES' }).catch(() => undefined);
    }
    return granted;
  }

  async function testRules(text: string): Promise<{ matches: RuleTestMatch[]; error?: string }> {
    const settings = await loadSettings();
    const requestId = `rule-test-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'DETECT_PII',
        payload: { text, requestId, config: detectionOptionsFromSettings(settings), testConsole: true },
      });
      if (response?.type !== 'PII_RESULT') {
        return { matches: [], error: 'Detection returned no result.' };
      }
      if (response.error) {
        return { matches: [], error: response.error };
      }
      return { matches: buildRuleTestMatches(response.payload.spans, text) };
    } catch (error) {
      return {
        matches: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async function refreshAdapterHealth(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) return;
    try {
      const stored = await chrome.storage.local.get(ADAPTER_HEALTH_STORAGE_KEY);
      adapterHealth.set(parseAdapterHealth(stored[ADAPTER_HEALTH_STORAGE_KEY]));
    } catch {
      // Diagnostics are optional.
    }
  }

  async function clearRuleDiagnostics(): Promise<void> {
    if (typeof chrome !== 'undefined' && chrome.storage?.local?.remove) {
      await chrome.storage.local.remove(RULE_HITS_STORAGE_KEY);
    }
    await refreshRuleDiagnostics();
  }

  async function verifyAudit(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    auditBusy.set(true);
    try {
      const response = await chrome.runtime.sendMessage({ type: 'AUDIT_VERIFY' }) as AuditVerifyResponse;
      if (response?.type === 'AUDIT_VERIFY_RESULT') auditVerification.set(response.payload);
    } finally {
      auditBusy.set(false);
    }
  }

  async function exportAudit(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    auditBusy.set(true);
    try {
      const response = await chrome.runtime.sendMessage({ type: 'AUDIT_EXPORT' }) as AuditExportResponse;
      if (response?.type !== 'AUDIT_EXPORT_RESULT') return;
      const blob = new Blob([JSON.stringify(response.payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `privacy-guardrail-audit-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      void emitAuditEvent({ type: 'audit.exported', recordCount: response.payload.events.length });
    } finally {
      auditBusy.set(false);
    }
  }

  async function persistVault(): Promise<void> {
    try {
      await saveIdentityVault(currentVault);
    } catch (error) {
      if (error instanceof VaultLockedError || (error as Error | undefined)?.name === 'VaultLockedError') {
        vaultLockState.set('locked');
        return;
      }
      throw error;
    }
    applyVault(currentVault);
  }

  async function init(): Promise<void> {
    const { settings: loaded, managed: policy } = await loadSettingsWithManaged();
    applySettings(loaded);
    managed.set(policy);
    await refreshVaultState();
    await localAi.loadSystemCompatibility();
    await refreshAudit();
    await refreshRuleDiagnostics();
    await refreshAdapterHealth();
    await refreshOsKeyStatus();
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'managed') {
        void refreshSettings();
        return;
      }
      if (areaName === 'session') {
        if (VAULT_SESSION_KEY in changes) void refreshVaultState();
        return;
      }
      if (areaName !== 'local') return;
      if (changes['pg_settings']) {
        void refreshSettings();
      }
      if (changes['pg_identity_vault']) {
        void refreshVaultState();
      }
      if (changes[ADAPTER_HEALTH_STORAGE_KEY]) {
        void refreshAdapterHealth();
      }
      if (
        changes[RULE_HITS_STORAGE_KEY]
        || changes[COMPANY_SECRET_STORAGE_KEYS.CACHE]
        || changes[COMPANY_SECRETS_SYNC_LOG_KEY]
      ) {
        void refreshRuleDiagnostics();
      }
    });
  }

  void init();

  return {
    settings,
    managed,
    vaultData,
    vaultRecords,
    vaultLockState,
    vaultOsWrap,
    vaultOsAvailable,
    vaultOsProvider,
    auditEvents,
    auditVerification,
    auditBusy,
    ruleDiagnostics,
    adapterHealth,
    groupNames: GROUP_NAMES,

    ...localAi.model,
    ...settingsActions,

    ...allowlist,
    ...blocklist,

    setVaultEnabled: (enabled) => saveAndBroadcast({ identityVaultEnabled: enabled }),
    setDefaultReplacementMode: (mode) => saveAndBroadcast({ defaultReplacementMode: mode }),
    setVaultPassphrase: async (passphrase) => {
      applyVaultState(await setupIdentityVaultEncryption(passphrase));
      void emitAuditEvent({ type: 'vault.encrypted' });
    },
    unlockVault: async (passphrase) => {
      applyVaultState(await unlockIdentityVault(passphrase));
      void touchVaultActivity();
      void emitAuditEvent({ type: 'vault.unlocked' });
    },
    unlockVaultWithOs: async () => {
      applyVaultState(await unlockIdentityVaultWithOs());
      void touchVaultActivity();
      void emitAuditEvent({ type: 'vault.unlocked', reasonCode: 'os-keystore' });
    },
    enableVaultOsUnlock: async () => {
      const status = await getOsVaultKeyStatus();
      if (!status.available) {
        throw new Error('OS keystore unlock is not available on this device.');
      }
      applyVaultState(await enableIdentityVaultOsUnlock());
      vaultOsAvailable.set(true);
      vaultOsProvider.set(status.provider);
      void emitAuditEvent({ type: 'vault.encrypted', reasonCode: 'os-unlock-enabled' });
    },
    disableVaultOsUnlock: async () => {
      applyVaultState(await disableIdentityVaultOsUnlock());
      void emitAuditEvent({ type: 'vault.encrypted', severity: 'warning', reasonCode: 'os-unlock-disabled' });
    },
    lockVault: async () => {
      await lockIdentityVault();
      vaultLockState.set('locked');
      applyVault(emptyVaultData());
      void emitAuditEvent({ type: 'vault.locked' });
    },
    changeVaultPassphrase: async (currentPassphrase, nextPassphrase) => {
      applyVaultState(await changeIdentityVaultPassphrase(currentPassphrase, nextPassphrase));
      void emitAuditEvent({ type: 'vault.encrypted', reasonCode: 'passphrase-changed' });
    },
    removeVaultEncryption: async (passphrase) => {
      applyVaultState(await removeIdentityVaultEncryption(passphrase));
      void emitAuditEvent({ type: 'vault.encryption-removed', severity: 'warning' });
    },
    resetVault: async () => {
      await clearIdentityVault();
      vaultLockState.set('unencrypted');
      applyVault(emptyVaultData());
      void emitAuditEvent({ type: 'vault.reset', severity: 'warning' });
    },
    refreshAudit,
    refreshRuleDiagnostics,
    refreshAdapterHealth,
    clearRuleDiagnostics,
    testRules,
    grantCustomSite,
    verifyAudit,
    exportAudit,
    clearAudit: async () => {
      await clearAuditLog();
      auditVerification.set(null);
      await refreshAudit();
    },
    setAuditEnabled: (enabled) => saveAndBroadcast({ auditEnabled: enabled }),
    setAuditRetentionDays: (days) => saveAndBroadcast({ auditRetentionDays: days }),
    setAuditMaxEntries: (entries) => saveAndBroadcast({ auditMaxEntries: entries }),
    setVaultAutoLockMinutes: (minutes) => saveAndBroadcast({ vaultAutoLockMinutes: minutes }),
    updateVaultRecord: async (id, patch) => {
      updateRecord(currentVault, id, patch);
      await persistVault();
    },
    deleteVaultRecord: async (id) => {
      deleteRecord(currentVault, id);
      await persistVault();
    },
    exportVault: () => {
      void touchVaultActivity();
      void emitAuditEvent({ type: 'vault.exported', recordCount: currentVault.records.length });
      const blob = new Blob([JSON.stringify(currentVault, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `privacy-guardrail-vault-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    },
    importVault: async (file) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || !Array.isArray(parsed.records)) {
          return { error: 'Invalid vault file: missing records array.' };
        }
        const existingKeys = new Set(currentVault.records.map((r) => `${r.entityType}::${r.normalizedKey}`));
        let imported = 0;
        for (const r of parsed.records) {
          const key = `${r.entityType}::${r.normalizedKey}`;
          if (!existingKeys.has(key)) {
            currentVault.records.push(r);
            existingKeys.add(key);
            imported += 1;
          }
        }
        if (parsed.counters && typeof parsed.counters === 'object') {
          for (const [type, count] of Object.entries(parsed.counters)) {
            if (typeof count === 'number') {
              const current = currentVault.counters[type as EntityType] ?? 0;
              if (count > current) currentVault.counters[type as EntityType] = count;
            }
          }
        }
        await persistVault();
        return { imported };
      } catch (error) {
        return { error: `Failed to import vault: ${error}` };
      }
    },
    clearUnpinned: async () => {
      const unpinned = currentVault.records.filter((r) => !r.pinned).length;
      if (unpinned === 0) return 0;
      currentVault.records = currentVault.records.filter((r) => r.pinned);
      await persistVault();
      return unpinned;
    },

    setEnforcementMode: (value) => saveAndBroadcast({ enforcementMode: value }),
  };
}
