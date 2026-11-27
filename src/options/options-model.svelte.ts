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
  NerStatusResponse,
  ReRunSystemCheckResponse,
  SettingsUpdatedMessage,
  SystemCompatibilityStatus,
  SystemCompatibilityStatusResponse,
  AuditQueryResponse,
  AuditVerifyResponse,
  AuditExportResponse,
} from '../shared/message-types';
import { GROUP_NAMES } from '../shared/category-groups';
import { findConflictingPattern } from '../shared/list-conflicts';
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
import { parseNerModelChoice, runtimeNerModelKey } from '../shared/constants';
import { loadSettings, loadSettingsWithManaged, saveSettings } from '../shared/storage';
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
import {
  buildSystemCheckResult,
  loadSystemCheckResult,
  saveSystemCheckResult,
  SYSTEM_CHECK_STORAGE_KEY,
  type SystemCheckResult,
} from '../shared/system-check-storage';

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

export type DebugSystemCheckScenario =
  | 'ok-enabled'
  | 'warning-enabled'
  | 'unknown-enabled'
  | 'critical-auto-disabled'
  | 'critical-override'
  | 'cpu-fallback'
  | 'load-failure'
  | 'user-off';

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
  const allowlistError = writable<ListError>(null);
  const blocklistError = writable<ListError>(null);
  const systemCompatibility = writable<SystemCompatibilityStatus | null>(null);
  const localAiWarmupState = writable<'idle' | 'loading' | 'ready' | 'failed'>('idle');

  let currentSettings: Settings | null = null;
  let currentSystemCompatibility: SystemCompatibilityStatus | null = null;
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

  async function loadSystemCompatibility(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    const response: SystemCompatibilityStatusResponse = await chrome.runtime.sendMessage({ type: 'GET_SYSTEM_COMPATIBILITY_STATUS' });
    if (response?.type === 'SYSTEM_COMPATIBILITY_STATUS') {
      currentSystemCompatibility = response.payload;
      systemCompatibility.set(response.payload);
    }
  }

  async function warmUpLocalAi(): Promise<void> {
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
    await refreshSettings();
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
      const updated = await refreshSettings();
      await broadcastSettings(updated);
    } else {
      await saveAndBroadcast({ nerProvider: enabled ? 'transformers' : 'off' });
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
        const updated = await refreshSettings();
        await broadcastSettings(updated);
      }
    }
  }

  async function init(): Promise<void> {
    const { settings: loaded, managed: policy } = await loadSettingsWithManaged();
    applySettings(loaded);
    managed.set(policy);
    await refreshVaultState();
    await loadSystemCompatibility();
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
    allowlistError,
    blocklistError,
    systemCompatibility,
    localAiWarmupState,
    groupNames: GROUP_NAMES,

    setLocalAiDetection,
    retryLocalAi,
    rerunSystemCheck,
    setNerModelChoice: async (value) => {
      const parsed = parseNerModelChoice(value);
      const patch: Partial<Settings> = { nerModel: runtimeNerModelKey(parsed.nerModel) };
      if (parsed.nerWebGpuDtype) patch.nerWebGpuDtype = parsed.nerWebGpuDtype;
      await saveAndBroadcast(patch);
      // Match the popup: switching the artifact reloads the model right away
      // so load progress and failures surface here, not on the next paste.
      if (currentSettings?.nerProvider !== 'off') await warmUpLocalAi();
    },
    setLocalAiUnloadTimeoutMs: (value) => saveAndBroadcast({ localAiUnloadTimeoutMs: value }),
    setKeepLocalAiLoadedWhileActive: (enabled) => saveAndBroadcast({ keepLocalAiLoadedWhileActive: enabled }),
    setAutoWarmLocalAiOnActiveSupportedPage: (enabled) => saveAndBroadcast({ autoWarmLocalAiOnActiveSupportedPage: enabled }),
    setSensitivityMode: (mode) => saveAndBroadcast({ sensitivityMode: mode }),
    setGlobalThreshold: (value) => saveAndBroadcast({ minConfidence: value }),
    setGroupThreshold: async (group, value) => {
      const base = currentSettings?.groupThresholds ?? {};
      await saveAndBroadcast({ groupThresholds: { ...base, [group]: value } });
    },

    addAllowlistEntry: async (raw) => {
      const pattern = raw.trim();
      if (!pattern || !currentSettings) return false;
      const conflict = findConflictingPattern(pattern, currentSettings.blocklist);
      if (conflict) {
        allowlistError.set(`"${conflict}" is already on the blocklist. Remove it there before adding it to the allowlist.`);
        return false;
      }
      const entry: AllowlistEntry = { pattern, scope: 'any', addedAt: Date.now(), source: 'manual' };
      await saveAndBroadcast({ allowlist: [...currentSettings.allowlist, entry] });
      allowlistError.set(null);
      return true;
    },
    removeAllowlistEntry: async (index) => {
      if (!currentSettings) return;
      const next = currentSettings.allowlist.filter((_, i) => i !== index);
      await saveAndBroadcast({ allowlist: next });
    },
    clearAllowlistError: () => allowlistError.set(null),

    addBlocklistEntry: async (raw, scope) => {
      const pattern = raw.trim();
      if (!pattern || !currentSettings) return false;
      const conflict = findConflictingPattern(pattern, currentSettings.allowlist);
      if (conflict) {
        blocklistError.set(`"${conflict}" is already on the allowlist. Remove it there before adding it to the blocklist.`);
        return false;
      }
      const entry: BlocklistEntry = { pattern, scope, addedAt: Date.now(), source: 'manual' };
      await saveAndBroadcast({ blocklist: [...currentSettings.blocklist, entry] });
      blocklistError.set(null);
      return true;
    },
    removeBlocklistEntry: async (index) => {
      if (!currentSettings) return;
      const next = currentSettings.blocklist.filter((_, i) => i !== index);
      await saveAndBroadcast({ blocklist: next });
    },
    updateBlocklistCategory: async (index, scope) => {
      if (!currentSettings) return;
      const next = currentSettings.blocklist.map((entry, i) =>
        i === index ? { ...entry, scope } : entry,
      );
      await saveAndBroadcast({ blocklist: next });
    },
    clearBlocklistError: () => blocklistError.set(null),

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

    setCancelDetectionBehavior: (value) => saveAndBroadcast({ cancelDetectionBehavior: value }),
    setEnforcementMode: (value) => saveAndBroadcast({ enforcementMode: value }),
    setSkipCodeBlocks: (value) => saveAndBroadcast({ skipCodeBlocks: value }),

    setDebug: (value) => saveAndBroadcast({ debug: value }),
    applyDebugSystemCheckScenario: async (scenario) => {
      const result = buildDebugSystemCheckResult(scenario, await loadSystemCheckResult());
      await saveSystemCheckResult(result);
      currentSystemCompatibility = result;
      systemCompatibility.set(result);
      const partial = debugScenarioSettingsPatch(scenario);
      if (partial) {
        await saveSettings(partial);
        const updated = await refreshSettings();
        await broadcastSettings(updated);
      }
    },
    clearDebugSystemCheck: async () => {
      if (typeof chrome === 'undefined' || !chrome.storage?.local?.remove) return;
      await chrome.storage.local.remove(SYSTEM_CHECK_STORAGE_KEY);
      currentSystemCompatibility = null;
      systemCompatibility.set(null);
      await loadSystemCompatibility();
    },
  };
}

function buildDebugSystemCheckResult(
  scenario: DebugSystemCheckScenario,
  previous: SystemCheckResult | null,
): SystemCheckResult {
  const now = Date.now();
  switch (scenario) {
    case 'ok-enabled':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, now, previous),
        localAiState: 'enabled',
        runtimeState: previous?.runtimeState ?? 'not-loaded',
        criticalModal: 'none',
        lowMemoryOverride: false,
        recommendationDeclinedAt: undefined,
        loadFailure: undefined,
      };
    case 'warning-enabled':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 4, webGpu: 'available' }, now, previous),
        localAiState: 'enabled',
        criticalModal: 'none',
        lowMemoryOverride: false,
        recommendationDeclinedAt: undefined,
        loadFailure: undefined,
      };
    case 'unknown-enabled':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: undefined, webGpu: 'unknown' }, now, previous),
        localAiState: 'enabled',
        criticalModal: 'none',
        lowMemoryOverride: false,
        recommendationDeclinedAt: undefined,
        loadFailure: undefined,
      };
    case 'critical-auto-disabled':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, now, previous),
        localAiState: 'off-low-memory-auto',
        criticalModal: 'pending',
        lowMemoryOverride: false,
        loadFailure: undefined,
      };
    case 'critical-override':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, now, previous),
        localAiState: 'enabled-low-memory-override',
        criticalModal: 'dismissed',
        lowMemoryOverride: true,
        loadFailure: undefined,
      };
    case 'cpu-fallback':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'unavailable' }, now, previous),
        localAiState: 'enabled',
        criticalModal: 'none',
        lowMemoryOverride: false,
        loadFailure: undefined,
      };
    case 'load-failure':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, now, previous),
        localAiState: 'off-load-failure',
        runtimeState: 'failed',
        criticalModal: 'none',
        lowMemoryOverride: false,
        loadFailure: { message: 'Debug-injected load failure', at: now },
      };
    case 'user-off':
      return {
        ...buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, now, previous),
        localAiState: 'off-user-choice',
        criticalModal: 'none',
        lowMemoryOverride: false,
        loadFailure: undefined,
      };
  }
}

function debugScenarioSettingsPatch(scenario: DebugSystemCheckScenario): Partial<Settings> | null {
  switch (scenario) {
    case 'critical-auto-disabled':
    case 'load-failure':
    case 'user-off':
      return { nerProvider: 'off' };
    case 'ok-enabled':
    case 'warning-enabled':
    case 'unknown-enabled':
    case 'critical-override':
    case 'cpu-fallback':
      return { nerProvider: 'transformers' };
    default:
      return null;
  }
}
