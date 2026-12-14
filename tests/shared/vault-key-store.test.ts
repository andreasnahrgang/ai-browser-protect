import {
  VAULT_SESSION_KEY,
  clearVaultDataKey,
  enableVaultSessionAccess,
  hasVaultDataKey,
  readVaultDataKeyRaw,
  resetVaultKeyStoreForTests,
  storeVaultDataKey,
} from '../../src/shared/crypto/vault-key-store';

const KEY_BYTES = new Uint8Array([1, 2, 3]);
const KEY_BASE64 = 'AQID';

describe('vault key store', () => {
  const sessionBacking: Record<string, unknown> = {};
  const session = chrome.storage.session as unknown as {
    get: jest.Mock;
    set: jest.Mock;
    remove: jest.Mock;
    setAccessLevel: jest.Mock;
  };

  beforeEach(() => {
    for (const key of Object.keys(sessionBacking)) delete sessionBacking[key];
    resetVaultKeyStoreForTests();

    session.get.mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (key in sessionBacking) result[key] = sessionBacking[key];
      return result;
    });
    session.set.mockImplementation(async (data: Record<string, unknown>) => {
      Object.assign(sessionBacking, data);
    });
    session.remove.mockImplementation(async (key: string) => {
      delete sessionBacking[key];
    });
    session.setAccessLevel.mockResolvedValue(undefined);
  });

  test('stores the key as base64 in session storage and raises its access level', async () => {
    await storeVaultDataKey(KEY_BYTES);

    expect(sessionBacking[VAULT_SESSION_KEY]).toBe(KEY_BASE64);
    expect(session.setAccessLevel).toHaveBeenCalledWith({
      accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS',
    });
    await expect(readVaultDataKeyRaw()).resolves.toEqual(KEY_BYTES);
  });

  test('treats session storage as authoritative over the in-process copy', async () => {
    await storeVaultDataKey(KEY_BYTES);
    delete sessionBacking[VAULT_SESSION_KEY];

    await expect(readVaultDataKeyRaw()).resolves.toBeNull();
    await expect(hasVaultDataKey()).resolves.toBe(false);
  });

  test('falls back to the in-process copy when session storage fails', async () => {
    await storeVaultDataKey(KEY_BYTES);
    session.get.mockRejectedValue(new Error('access denied'));

    await expect(readVaultDataKeyRaw()).resolves.toEqual(KEY_BYTES);
  });

  test('returns null for a malformed stored key', async () => {
    sessionBacking[VAULT_SESSION_KEY] = '*** not base64 ***';

    await expect(readVaultDataKeyRaw()).resolves.toBeNull();
    await expect(hasVaultDataKey()).resolves.toBe(false);
  });

  test('ignores empty and non-string session values', async () => {
    await storeVaultDataKey(KEY_BYTES);

    sessionBacking[VAULT_SESSION_KEY] = '';
    await expect(readVaultDataKeyRaw()).resolves.toBeNull();

    sessionBacking[VAULT_SESSION_KEY] = 42;
    await expect(readVaultDataKeyRaw()).resolves.toBeNull();
  });

  test('clears both the session key and the in-process copy', async () => {
    await storeVaultDataKey(KEY_BYTES);

    await clearVaultDataKey();

    expect(sessionBacking[VAULT_SESSION_KEY]).toBeUndefined();
    await expect(readVaultDataKeyRaw()).resolves.toBeNull();
  });

  test('still clears the in-process copy when session removal fails', async () => {
    await storeVaultDataKey(KEY_BYTES);
    session.remove.mockRejectedValue(new Error('remove failed'));
    session.get.mockRejectedValue(new Error('access denied'));

    await clearVaultDataKey();

    await expect(readVaultDataKeyRaw()).resolves.toBeNull();
  });

  test('keeps working when setAccessLevel is unsupported or rejected', async () => {
    session.setAccessLevel.mockRejectedValue(new Error('unsupported'));

    await expect(enableVaultSessionAccess()).resolves.toBeUndefined();
    expect(session.setAccessLevel).toHaveBeenCalled();

    delete (session as { setAccessLevel?: unknown }).setAccessLevel;
    await expect(enableVaultSessionAccess()).resolves.toBeUndefined();
    (session as { setAccessLevel?: unknown }).setAccessLevel = jest.fn().mockResolvedValue(undefined);
  });

  test('uses the in-process copy when the session area is unavailable', async () => {
    const storage = chrome.storage as unknown as Record<string, unknown>;
    const savedSession = storage.session;
    delete storage.session;
    try {
      await storeVaultDataKey(KEY_BYTES);
      await expect(readVaultDataKeyRaw()).resolves.toEqual(KEY_BYTES);

      await clearVaultDataKey();
      await expect(readVaultDataKeyRaw()).resolves.toBeNull();
    } finally {
      storage.session = savedSession;
    }
  });
});
