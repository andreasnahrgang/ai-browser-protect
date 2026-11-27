/** @jest-environment jsdom */

import { get } from 'svelte/store';
import { createVaultModel } from '../../src/options/vault-model';
import type { IdentityVaultData } from '../../src/shared/identity-vault';

const vault: IdentityVaultData = {
  records: [],
  counters: {},
  version: 1,
};

jest.mock('../../src/shared/identity-vault', () => ({
  emptyVaultData: () => ({ records: [], counters: {}, version: 1 }),
  recordsByRecency: (data: any) => data.records,
  loadIdentityVaultState: jest.fn(async () => ({
    data: { records: [], counters: {}, version: 1 },
    encrypted: true,
    locked: false,
    osWrap: null,
  })),
  saveIdentityVault: jest.fn(async () => undefined),
  updateRecord: jest.fn(),
  deleteRecord: jest.fn(),
  setupIdentityVaultEncryption: jest.fn(async () => ({
    data: { records: [], counters: {}, version: 1 },
    encrypted: true,
    locked: false,
    osWrap: null,
  })),
  unlockIdentityVault: jest.fn(async () => ({
    data: { records: [], counters: {}, version: 1 },
    encrypted: true,
    locked: false,
    osWrap: null,
  })),
  unlockIdentityVaultWithOs: jest.fn(async () => ({
    data: { records: [], counters: {}, version: 1 },
    encrypted: true,
    locked: false,
    osWrap: null,
  })),
  enableIdentityVaultOsUnlock: jest.fn(async () => ({
    data: { records: [], counters: {}, version: 1 },
    encrypted: true,
    locked: false,
    osWrap: null,
  })),
  disableIdentityVaultOsUnlock: jest.fn(async () => ({
    data: { records: [], counters: {}, version: 1 },
    encrypted: true,
    locked: false,
    osWrap: null,
  })),
  changeIdentityVaultPassphrase: jest.fn(async () => ({
    data: { records: [], counters: {}, version: 1 },
    encrypted: true,
    locked: false,
    osWrap: null,
  })),
  removeIdentityVaultEncryption: jest.fn(async () => ({
    data: { records: [], counters: {}, version: 1 },
    encrypted: false,
    locked: false,
    osWrap: null,
  })),
  lockIdentityVault: jest.fn(async () => undefined),
  clearIdentityVault: jest.fn(async () => undefined),
  VaultLockedError: class VaultLockedError extends Error {},
}));

jest.mock('../../src/shared/crypto/os-vault-key', () => ({
  getOsVaultKeyStatus: jest.fn(async () => ({ available: false, provider: null })),
}));
jest.mock('../../src/shared/crypto/vault-activity', () => ({
  touchVaultActivity: jest.fn(async () => undefined),
}));
jest.mock('../../src/shared/audit/client', () => ({
  emitAuditEvent: jest.fn(async () => undefined),
}));

const {
  lockIdentityVault,
  updateRecord,
  deleteRecord,
  saveIdentityVault,
  loadIdentityVaultState,
  clearIdentityVault,
  setupIdentityVaultEncryption,
  unlockIdentityVault,
  unlockIdentityVaultWithOs,
  enableIdentityVaultOsUnlock,
  disableIdentityVaultOsUnlock,
  changeIdentityVaultPassphrase,
  removeIdentityVaultEncryption,
} = jest.requireMock('../../src/shared/identity-vault');
const { getOsVaultKeyStatus } = jest.requireMock('../../src/shared/crypto/os-vault-key');

function setup() {
  const saveAndBroadcast = jest.fn(async () => undefined);
  const kit = createVaultModel({ saveAndBroadcast });
  return { kit, saveAndBroadcast };
}

describe('options vault model', () => {
  beforeEach(() => jest.clearAllMocks());

  test('applies vault state and locks the vault', async () => {
    const { kit } = setup();
    kit.applyVault(vault);

    await kit.model.lockVault();

    expect(lockIdentityVault).toHaveBeenCalled();
    expect(get(kit.model.vaultLockState)).toBe('locked');
    expect(get(kit.model.vaultData).records).toEqual([]);
  });

  test('writes vault settings through the shared save path', async () => {
    const { kit, saveAndBroadcast } = setup();

    await kit.model.setVaultEnabled(false);
    await kit.model.setDefaultReplacementMode('synthetic');

    expect(saveAndBroadcast).toHaveBeenCalledWith({ identityVaultEnabled: false });
    expect(saveAndBroadcast).toHaveBeenCalledWith({ defaultReplacementMode: 'synthetic' });
  });

  test('updates records and persists the vault', async () => {
    const { kit } = setup();
    kit.applyVault(vault);

    await kit.model.updateVaultRecord('id', { pinned: true });

    expect(updateRecord).toHaveBeenCalledWith(vault, 'id', { pinned: true });
    expect(saveIdentityVault).toHaveBeenCalledWith(vault);
  });

  test('reports OS keystore unavailable without a native host', async () => {
    const { kit } = setup();
    (globalThis as any).chrome = { runtime: {} };

    await kit.refreshOsKeyStatus();

    expect(get(kit.model.vaultOsAvailable)).toBe(false);
    expect(get(kit.model.vaultOsProvider)).toBeNull();
  });

  test('refreshes encrypted vault state', async () => {
    const { kit } = setup();
    await kit.refreshVaultState();
    expect(loadIdentityVaultState).toHaveBeenCalled();
    expect(get(kit.model.vaultLockState)).toBe('unlocked');
  });

  test('covers passphrase, unlock and reset paths', async () => {
    const { kit } = setup();
    kit.applyVault(vault);

    await kit.model.setVaultPassphrase('secret');
    await kit.model.unlockVault('secret');
    await kit.model.unlockVaultWithOs();
    await kit.model.changeVaultPassphrase('old', 'new');
    await kit.model.removeVaultEncryption('secret');
    await kit.model.resetVault();

    expect(setupIdentityVaultEncryption).toHaveBeenCalledWith('secret');
    expect(unlockIdentityVault).toHaveBeenCalledWith('secret');
    expect(unlockIdentityVaultWithOs).toHaveBeenCalled();
    expect(changeIdentityVaultPassphrase).toHaveBeenCalledWith('old', 'new');
    expect(removeIdentityVaultEncryption).toHaveBeenCalledWith('secret');
    expect(clearIdentityVault).toHaveBeenCalled();
    expect(get(kit.model.vaultLockState)).toBe('unencrypted');
  });

  test('enables and disables OS unlock when the provider is available', async () => {
    const { kit } = setup();
    getOsVaultKeyStatus.mockResolvedValue({ available: true, provider: 'keychain' });

    await kit.model.enableVaultOsUnlock();
    expect(enableIdentityVaultOsUnlock).toHaveBeenCalled();
    expect(get(kit.model.vaultOsAvailable)).toBe(true);
    expect(get(kit.model.vaultOsProvider)).toBe('keychain');

    await kit.model.disableVaultOsUnlock();
    expect(disableIdentityVaultOsUnlock).toHaveBeenCalled();
  });

  test('deletes records, exports, imports and clears unpinned records', async () => {
    const { kit } = setup();
    kit.applyVault(vault);
    (URL as any).createObjectURL = jest.fn(() => 'blob:vault');
    (URL as any).revokeObjectURL = jest.fn();

    await kit.model.deleteVaultRecord('id');
    expect(deleteRecord).toHaveBeenCalledWith(vault, 'id');

    kit.model.exportVault();
    expect(URL.createObjectURL).toHaveBeenCalled();

    const file = { text: async () => JSON.stringify({ records: [], counters: {} }) } as unknown as File;
    await expect(kit.model.importVault(file)).resolves.toEqual({ imported: 0 });
    await expect(kit.model.clearUnpinned()).resolves.toBe(0);
  });

});
