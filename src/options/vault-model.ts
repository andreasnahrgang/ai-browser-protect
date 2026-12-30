import { writable, type Writable } from 'svelte/store';
import { PRODUCT_SLUG } from '../shared/build-flags';
import type { EntityType, ReplacementModeSetting, Settings } from '../shared/message-types';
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
import type { OsKeyProvider, OsWrapInfo } from '../shared/crypto/vault-crypto';
import { getOsVaultKeyStatus } from '../shared/crypto/os-vault-key';
import { touchVaultActivity } from '../shared/crypto/vault-activity';
import { emitAuditEvent } from '../shared/audit/client';

export type VaultModel = {
  vaultData: Writable<IdentityVaultData>;
  vaultRecords: Writable<IdentityRecord[]>;
  vaultLockState: Writable<'unencrypted' | 'locked' | 'unlocked'>;
  vaultOsWrap: Writable<OsWrapInfo | null>;
  vaultOsAvailable: Writable<boolean>;
  vaultOsProvider: Writable<OsKeyProvider | null>;
  setVaultEnabled: (enabled: boolean) => Promise<void>;
  setDefaultReplacementMode: (mode: ReplacementModeSetting) => Promise<void>;
  setVaultPassphrase: (passphrase: string) => Promise<void>;
  unlockVault: (passphrase: string) => Promise<void>;
  unlockVaultWithOs: () => Promise<void>;
  enableVaultOsUnlock: () => Promise<void>;
  disableVaultOsUnlock: () => Promise<void>;
  lockVault: () => Promise<void>;
  changeVaultPassphrase: (currentPassphrase: string, nextPassphrase: string) => Promise<void>;
  removeVaultEncryption: (passphrase: string) => Promise<void>;
  resetVault: () => Promise<void>;
  updateVaultRecord: (id: string, patch: Parameters<typeof updateRecord>[2]) => Promise<void>;
  deleteVaultRecord: (id: string) => Promise<void>;
  exportVault: () => void;
  importVault: (file: File) => Promise<{ imported: number } | { error: string }>;
  clearUnpinned: () => Promise<number>;
};

export type VaultModelKit = {
  model: VaultModel;
  applyVault: (next: IdentityVaultData) => void;
  refreshVaultState: () => Promise<void>;
  refreshOsKeyStatus: () => Promise<void>;
};

export function createVaultModel(deps: {
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
}): VaultModelKit {
  const vaultData = writable<IdentityVaultData>(emptyVaultData());
  const vaultRecords = writable<IdentityRecord[]>([]);
  const vaultLockState = writable<'unencrypted' | 'locked' | 'unlocked'>('unencrypted');
  const vaultOsWrap = writable<OsWrapInfo | null>(null);
  const vaultOsAvailable = writable(false);
  const vaultOsProvider = writable<OsKeyProvider | null>(null);

  let currentVault: IdentityVaultData = emptyVaultData();
  let vaultStateRequest = 0;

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

  const model: VaultModel = {
    vaultData,
    vaultRecords,
    vaultLockState,
    vaultOsWrap,
    vaultOsAvailable,
    vaultOsProvider,
    setVaultEnabled: (enabled) => deps.saveAndBroadcast({ identityVaultEnabled: enabled }),
    setDefaultReplacementMode: (mode) => deps.saveAndBroadcast({ defaultReplacementMode: mode }),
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
      a.download = `${PRODUCT_SLUG}-vault-${new Date().toISOString().slice(0, 10)}.json`;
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
  };

  return { model, applyVault, refreshVaultState, refreshOsKeyStatus };
}
