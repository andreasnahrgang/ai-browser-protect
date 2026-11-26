const mockWrap = jest.fn();
const mockUnwrap = jest.fn();
const mockDelete = jest.fn();

jest.mock('../../src/shared/crypto/os-vault-key', () => ({
  wrapVaultDataKeyWithOs: (...args: unknown[]) => mockWrap(...args),
  unwrapVaultDataKeyWithOs: (...args: unknown[]) => mockUnwrap(...args),
  deleteOsVaultKey: (...args: unknown[]) => mockDelete(...args),
  getOsVaultKeyStatus: jest.fn(),
  OsKeyError: class OsKeyError extends Error {},
}));

import {
  OsUnlockUnavailableError,
  changeIdentityVaultPassphrase,
  clearIdentityVault,
  disableIdentityVaultOsUnlock,
  emptyVaultData,
  enableIdentityVaultOsUnlock,
  loadIdentityVaultState,
  lockIdentityVault,
  removeIdentityVaultEncryption,
  saveIdentityVault,
  setupIdentityVaultEncryption,
  unlockIdentityVault,
  unlockIdentityVaultWithOs,
  upsertEntity,
} from '../../src/shared/identity-vault';
import { isVaultEnvelope } from '../../src/shared/crypto/vault-crypto';
import { resetVaultKeyStoreForTests } from '../../src/shared/crypto/vault-key-store';
import type { PiiSpan } from '../../src/shared/message-types';

const ITERATIONS = 1_000;
const PASSPHRASE = 'correct horse battery';
const OS_KEY_ID = '0123456789abcdef0123456789abcdef';
const OS_KEY_ID_2 = 'fedcba9876543210fedcba9876543210';

function span(entityType: string, text: string): PiiSpan {
  return {
    start: 0,
    end: text.length,
    entity_type: entityType as PiiSpan['entity_type'],
    score: 0.9,
    text,
    source: 'regex',
  };
}

function seedVault() {
  const data = emptyVaultData();
  upsertEntity(data, span('PERSON', 'Alice Example'));
  upsertEntity(data, span('EMAIL', 'alice@example.com'));
  return data;
}

describe('vault OS keystore unlock', () => {
  const local: Record<string, unknown> = {};
  const session: Record<string, unknown> = {};

  beforeEach(() => {
    for (const key of Object.keys(local)) delete local[key];
    for (const key of Object.keys(session)) delete session[key];
    resetVaultKeyStoreForTests();
    jest.clearAllMocks();
    mockWrap.mockReset();
    mockUnwrap.mockReset();
    mockDelete.mockReset();
    mockDelete.mockResolvedValue(true);

    (chrome.storage.local.get as jest.Mock).mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (key in local) result[key] = local[key];
      return result;
    });
    (chrome.storage.local.set as jest.Mock).mockImplementation(async (data: Record<string, unknown>) => {
      Object.assign(local, data);
    });
    (chrome.storage.local.remove as jest.Mock).mockImplementation(async (key: string) => {
      delete local[key];
    });
    (chrome.storage.session.get as jest.Mock).mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (key in session) result[key] = session[key];
      return result;
    });
    (chrome.storage.session.set as jest.Mock).mockImplementation(async (data: Record<string, unknown>) => {
      Object.assign(session, data);
    });
    (chrome.storage.session.remove as jest.Mock).mockImplementation(async (key: string) => {
      delete session[key];
    });
  });

  function currentEnvelope(): Record<string, unknown> {
    return local.pg_identity_vault as Record<string, unknown>;
  }

  function rawSessionKey(): Uint8Array {
    return new Uint8Array(Buffer.from(session.pg_vault_dek as string, 'base64'));
  }

  async function unlockAndEnableOs(): Promise<void> {
    await saveIdentityVault(seedVault());
    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });
    mockWrap.mockResolvedValue({ provider: 'keychain', keyId: OS_KEY_ID });
    await enableIdentityVaultOsUnlock();
  }

  test('stores the OS wrap in the envelope and unlocks without a passphrase', async () => {
    await unlockAndEnableOs();
    expect(currentEnvelope().osWrap).toEqual({ provider: 'keychain', keyId: OS_KEY_ID });

    const key = rawSessionKey();
    await lockIdentityVault();
    resetVaultKeyStoreForTests();
    delete session.pg_vault_dek;
    expect((await loadIdentityVaultState()).locked).toBe(true);

    mockUnwrap.mockResolvedValue(key);
    const state = await unlockIdentityVaultWithOs();

    expect(state.locked).toBe(false);
    expect(state.osWrap).toEqual({ provider: 'keychain', keyId: OS_KEY_ID });
    expect(state.data.records.map((record) => record.originalText)).toEqual([
      'Alice Example',
      'alice@example.com',
    ]);
    expect(session.pg_vault_dek).toBeTruthy();
  });

  test('enabling OS unlock twice is idempotent', async () => {
    await unlockAndEnableOs();
    expect(mockWrap).toHaveBeenCalledTimes(1);

    const state = await enableIdentityVaultOsUnlock();
    expect(mockWrap).toHaveBeenCalledTimes(1);
    expect(state.osWrap).toEqual({ provider: 'keychain', keyId: OS_KEY_ID });
  });

  test('refuses OS unlock when no OS wrap is configured', async () => {
    await saveIdentityVault(seedVault());
    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });
    await lockIdentityVault();
    resetVaultKeyStoreForTests();
    delete session.pg_vault_dek;

    await expect(unlockIdentityVaultWithOs()).rejects.toBeInstanceOf(OsUnlockUnavailableError);
  });

  test('a lost OS entry fails closed and leaves the passphrase path usable', async () => {
    await unlockAndEnableOs();
    await lockIdentityVault();
    resetVaultKeyStoreForTests();
    delete session.pg_vault_dek;

    mockUnwrap.mockRejectedValue(new Error('keychain entry missing'));
    await expect(unlockIdentityVaultWithOs()).rejects.toBeDefined();

    const state = await unlockIdentityVault(PASSPHRASE);
    expect(state.locked).toBe(false);
    expect(state.data.records).toHaveLength(2);
  });

  test('disabling OS unlock removes the wrap and deletes the OS entry', async () => {
    await unlockAndEnableOs();
    const state = await disableIdentityVaultOsUnlock();

    expect(state.osWrap).toBeNull();
    expect(currentEnvelope().osWrap).toBeUndefined();
    expect(mockDelete).toHaveBeenCalledWith({ provider: 'keychain', keyId: OS_KEY_ID });
  });

  test('changing the passphrase re-wraps the new data key and removes the old OS entry', async () => {
    await unlockAndEnableOs();
    mockWrap.mockResolvedValueOnce({ provider: 'keychain', keyId: OS_KEY_ID_2 });

    const state = await changeIdentityVaultPassphrase(PASSPHRASE, 'new passphrase', {
      iterations: ITERATIONS,
    });

    expect(state.osWrap).toEqual({ provider: 'keychain', keyId: OS_KEY_ID_2 });
    expect(currentEnvelope().osWrap).toEqual({ provider: 'keychain', keyId: OS_KEY_ID_2 });
    expect(mockDelete).toHaveBeenCalledWith({ provider: 'keychain', keyId: OS_KEY_ID });
  });

  test('removing encryption deletes the OS entry', async () => {
    await unlockAndEnableOs();
    const state = await removeIdentityVaultEncryption(PASSPHRASE);

    expect(state.osWrap).toBeNull();
    expect(isVaultEnvelope(currentEnvelope())).toBe(false);
    expect(mockDelete).toHaveBeenCalledWith({ provider: 'keychain', keyId: OS_KEY_ID });
  });

  test('clearing the vault deletes the OS entry', async () => {
    await unlockAndEnableOs();
    await clearIdentityVault();

    expect(local.pg_identity_vault).toBeUndefined();
    expect(mockDelete).toHaveBeenCalledWith({ provider: 'keychain', keyId: OS_KEY_ID });
  });
});
