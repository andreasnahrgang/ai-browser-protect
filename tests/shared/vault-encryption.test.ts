import {
  VaultAlreadyEncryptedError,
  VaultLockedError,
  VaultNotEncryptedError,
  changeIdentityVaultPassphrase,
  clearIdentityVault,
  emptyVaultData,
  loadIdentityVault,
  loadIdentityVaultState,
  lockIdentityVault,
  removeIdentityVaultEncryption,
  saveIdentityVault,
  setupIdentityVaultEncryption,
  unlockIdentityVault,
  upsertEntity,
} from '../../src/shared/identity-vault';
import { isVaultEnvelope } from '../../src/shared/crypto/vault-crypto';
import { resetVaultKeyStoreForTests } from '../../src/shared/crypto/vault-key-store';
import type { PiiSpan } from '../../src/shared/message-types';

const ITERATIONS = 1_000;
const PASSPHRASE = 'correct horse battery';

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

describe('identity vault encryption', () => {
  const localBacking: Record<string, unknown> = {};
  const sessionBacking: Record<string, unknown> = {};

  beforeEach(() => {
    for (const key of Object.keys(localBacking)) delete localBacking[key];
    for (const key of Object.keys(sessionBacking)) delete sessionBacking[key];
    resetVaultKeyStoreForTests();

    (chrome.storage.local.get as jest.Mock).mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (key in localBacking) result[key] = localBacking[key];
      return result;
    });
    (chrome.storage.local.set as jest.Mock).mockImplementation(async (data: Record<string, unknown>) => {
      Object.assign(localBacking, data);
    });
    (chrome.storage.local.remove as jest.Mock).mockImplementation(async (key: string) => {
      delete localBacking[key];
    });

    (chrome.storage.session.get as jest.Mock).mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (key in sessionBacking) result[key] = sessionBacking[key];
      return result;
    });
    (chrome.storage.session.set as jest.Mock).mockImplementation(async (data: Record<string, unknown>) => {
      Object.assign(sessionBacking, data);
    });
    (chrome.storage.session.remove as jest.Mock).mockImplementation(async (key: string) => {
      delete sessionBacking[key];
    });
  });

  test('migrates a plaintext vault without losing records', async () => {
    const data = seedVault();
    await saveIdentityVault(data);
    expect(isVaultEnvelope(localBacking['pg_identity_vault'])).toBe(false);

    const state = await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });

    expect(state.encrypted).toBe(true);
    expect(state.locked).toBe(false);
    expect(state.data.records).toHaveLength(2);
    expect(state.data.counters).toEqual(data.counters);
    expect(isVaultEnvelope(localBacking['pg_identity_vault'])).toBe(true);
    expect(JSON.stringify(localBacking['pg_identity_vault'])).not.toContain('Alice Example');
    expect(sessionBacking['pg_vault_dek']).toBeTruthy();
  });

  test('reports a locked vault without key and hides records', async () => {
    await saveIdentityVault(seedVault());
    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });
    await lockIdentityVault();
    resetVaultKeyStoreForTests();
    delete sessionBacking['pg_vault_dek'];

    const state = await loadIdentityVaultState();

    expect(state.encrypted).toBe(true);
    expect(state.locked).toBe(true);
    expect(state.data.records).toEqual([]);
    expect((await loadIdentityVault()).records).toEqual([]);
  });

  test('refuses to save plaintext over an encrypted, locked vault', async () => {
    await saveIdentityVault(seedVault());
    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });
    await lockIdentityVault();
    resetVaultKeyStoreForTests();
    delete sessionBacking['pg_vault_dek'];

    await expect(saveIdentityVault(seedVault())).rejects.toBeInstanceOf(VaultLockedError);
    expect(isVaultEnvelope(localBacking['pg_identity_vault'])).toBe(true);
  });

  test('unlocks with the right passphrase and rejects a wrong one', async () => {
    await saveIdentityVault(seedVault());
    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });
    await lockIdentityVault();
    resetVaultKeyStoreForTests();
    delete sessionBacking['pg_vault_dek'];

    await expect(unlockIdentityVault('wrong passphrase')).rejects.toMatchObject({
      code: 'wrong-passphrase',
    });

    const state = await unlockIdentityVault(PASSPHRASE);
    expect(state.locked).toBe(false);
    expect(state.data.records.map((record) => record.originalText)).toEqual([
      'Alice Example',
      'alice@example.com',
    ]);
  });

  test('saves new records encrypted while unlocked', async () => {
    await saveIdentityVault(seedVault());
    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });

    const data = (await loadIdentityVaultState()).data;
    upsertEntity(data, span('PERSON', 'Bob Example'));
    await saveIdentityVault(data);

    expect(isVaultEnvelope(localBacking['pg_identity_vault'])).toBe(true);
    expect(JSON.stringify(localBacking['pg_identity_vault'])).not.toContain('Bob Example');

    const reopened = await loadIdentityVaultState();
    expect(reopened.locked).toBe(false);
    expect(reopened.data.records.map((record) => record.originalText)).toContain('Bob Example');
  });

  test('changes the passphrase and invalidates the old one', async () => {
    await saveIdentityVault(seedVault());
    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });

    const state = await changeIdentityVaultPassphrase(PASSPHRASE, 'new passphrase', {
      iterations: ITERATIONS,
    });
    expect(state.data.records).toHaveLength(2);

    await lockIdentityVault();
    resetVaultKeyStoreForTests();
    delete sessionBacking['pg_vault_dek'];

    await expect(unlockIdentityVault(PASSPHRASE)).rejects.toMatchObject({
      code: 'wrong-passphrase',
    });
    await expect(unlockIdentityVault('new passphrase')).resolves.toMatchObject({ locked: false });
  });

  test('removes encryption only with the current passphrase', async () => {
    await saveIdentityVault(seedVault());
    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });

    await expect(removeIdentityVaultEncryption('wrong')).rejects.toMatchObject({
      code: 'wrong-passphrase',
    });
    expect(isVaultEnvelope(localBacking['pg_identity_vault'])).toBe(true);

    const state = await removeIdentityVaultEncryption(PASSPHRASE);
    expect(state.encrypted).toBe(false);
    expect(isVaultEnvelope(localBacking['pg_identity_vault'])).toBe(false);
    expect(sessionBacking['pg_vault_dek']).toBeUndefined();
    expect((localBacking['pg_identity_vault'] as { records: unknown[] }).records).toHaveLength(2);
  });

  test('refuses to encrypt twice and to remove encryption from plaintext', async () => {
    await saveIdentityVault(seedVault());
    await expect(removeIdentityVaultEncryption(PASSPHRASE)).rejects.toBeInstanceOf(
      VaultNotEncryptedError,
    );

    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });
    await expect(
      setupIdentityVaultEncryption('another', { iterations: ITERATIONS }),
    ).rejects.toBeInstanceOf(VaultAlreadyEncryptedError);
  });

  test('clears both the vault and the session key', async () => {
    await saveIdentityVault(seedVault());
    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });

    await clearIdentityVault();

    expect(localBacking['pg_identity_vault']).toBeUndefined();
    expect(sessionBacking['pg_vault_dek']).toBeUndefined();
    expect((await loadIdentityVaultState()).locked).toBe(false);
  });

  test('treats a corrupted envelope as locked instead of crashing', async () => {
    await saveIdentityVault(seedVault());
    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });
    const envelope = localBacking['pg_identity_vault'] as Record<string, unknown>;
    localBacking['pg_identity_vault'] = {
      ...envelope,
      vault: { iv: 'AA==', ciphertext: 'AAAA' },
    };

    const state = await loadIdentityVaultState();
    expect(state.encrypted).toBe(true);
    expect(state.locked).toBe(true);
  });

  test('refuses to overwrite a malformed envelope with plaintext', async () => {
    const malformed = { version: 2, format: 'aes-256-gcm', records: [] };
    localBacking['pg_identity_vault'] = malformed;

    const state = await loadIdentityVaultState();
    expect(state.locked).toBe(true);

    await expect(saveIdentityVault(seedVault())).rejects.toMatchObject({
      code: 'invalid-envelope',
    });
    expect(localBacking['pg_identity_vault']).toEqual(malformed);
  });
});
