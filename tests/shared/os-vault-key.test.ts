import {
  OsKeyError,
  deleteOsVaultKey,
  getOsVaultKeyStatus,
  unwrapVaultDataKeyWithOs,
  wrapVaultDataKeyWithOs,
} from '../../src/shared/crypto/os-vault-key';
import type { VaultBytes } from '../../src/shared/crypto/vault-crypto';

const KEY = new Uint8Array(32);
for (let i = 0; i < KEY.length; i += 1) KEY[i] = i;
const KEY_B64 = Buffer.from(KEY).toString('base64');

describe('os vault key client', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('reports provider availability', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      provider: 'keychain',
      osKeystoreAvailable: true,
    });

    await expect(getOsVaultKeyStatus()).resolves.toEqual({
      available: true,
      provider: 'keychain',
    });
  });

  test('reports unavailable when the host is missing', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockRejectedValue(new Error('no host'));

    await expect(getOsVaultKeyStatus()).resolves.toEqual({
      available: false,
      provider: null,
    });
  });

  test('wraps the data key with a fresh key id', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockImplementation(
      async (_host: string, request: { keyId: string }) => ({
        success: true,
        provider: 'keychain',
        keyId: request.keyId,
      }),
    );

    const osWrap = await wrapVaultDataKeyWithOs(KEY as VaultBytes);

    expect(osWrap.provider).toBe('keychain');
    expect(osWrap.keyId).toMatch(/^[a-f0-9]{32}$/);
    expect(osWrap.wrappedKey).toBeUndefined();
    expect(chrome.runtime.sendNativeMessage).toHaveBeenCalledWith(
      'com.privacyguardrail.secrets',
      expect.objectContaining({
        protocolVersion: 3,
        type: 'WRAP_VAULT_KEY',
        keyId: osWrap.keyId,
        dataKey: KEY_B64,
      }),
    );
  });

  test('stores a DPAPI blob when the host returns one', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockImplementation(
      async (_host: string, request: { keyId: string }) => ({
        success: true,
        provider: 'dpapi',
        keyId: request.keyId,
        wrappedKey: 'd3JhcHBlZA==',
      }),
    );

    const osWrap = await wrapVaultDataKeyWithOs(KEY as VaultBytes);
    expect(osWrap).toMatchObject({ provider: 'dpapi', wrappedKey: 'd3JhcHBlZA==' });
  });

  test('rejects an invalid wrap response', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      provider: 'keychain',
      keyId: 'other',
    });

    await expect(wrapVaultDataKeyWithOs(KEY as VaultBytes)).rejects.toBeInstanceOf(OsKeyError);
  });

  test('unwraps the data key', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      provider: 'keychain',
      dataKey: KEY_B64,
    });

    const raw = await unwrapVaultDataKeyWithOs({
      provider: 'keychain',
      keyId: '0123456789abcdef0123456789abcdef',
    });

    expect(Buffer.from(raw).toString('base64')).toBe(KEY_B64);
    expect(chrome.runtime.sendNativeMessage).toHaveBeenCalledWith(
      'com.privacyguardrail.secrets',
      expect.objectContaining({
        type: 'UNWRAP_VAULT_KEY',
        keyId: '0123456789abcdef0123456789abcdef',
        wrappedKey: '',
      }),
    );
  });

  test('rejects a wrong data-key length', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      dataKey: Buffer.from('short').toString('base64'),
    });

    await expect(
      unwrapVaultDataKeyWithOs({ provider: 'keychain', keyId: '0123456789abcdef' }),
    ).rejects.toMatchObject({ code: 'invalid-response' });
  });

  test('deletes the OS key and tolerates an unavailable host', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({ success: true });
    await expect(
      deleteOsVaultKey({ provider: 'keychain', keyId: '0123456789abcdef' }),
    ).resolves.toBe(true);

    (chrome.runtime.sendNativeMessage as jest.Mock).mockRejectedValue(new Error('no host'));
    await expect(
      deleteOsVaultKey({ provider: 'keychain', keyId: '0123456789abcdef' }),
    ).resolves.toBe(false);
  });

  test('rejects a data key of the wrong length before wrapping', async () => {
    await expect(wrapVaultDataKeyWithOs(new Uint8Array(16) as VaultBytes)).rejects.toMatchObject({
      code: 'wrap-failed',
      message: 'The vault data key has the wrong length.',
    });
    expect(chrome.runtime.sendNativeMessage).not.toHaveBeenCalled();
  });

  test('maps an OS keystore wrap failure to wrap-failed', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: false,
      error: 'os keystore wrap failed',
    });

    await expect(wrapVaultDataKeyWithOs(KEY as VaultBytes)).rejects.toMatchObject({
      code: 'wrap-failed',
      message: 'The OS keystore could not protect the vault key.',
    });
  });

  test('reports no provider for an unknown keystore name', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      provider: 'unknown',
      osKeystoreAvailable: true,
    });

    await expect(getOsVaultKeyStatus()).resolves.toEqual({ available: false, provider: null });
  });

  test('reports native messaging as unavailable without the host API', async () => {
    const sendNativeMessage = chrome.runtime.sendNativeMessage;
    (chrome.runtime as { sendNativeMessage?: unknown }).sendNativeMessage = undefined;
    try {
      await expect(wrapVaultDataKeyWithOs(KEY as VaultBytes)).rejects.toMatchObject({
        code: 'nmh-unavailable',
        message: 'Native messaging is unavailable in this context.',
      });
    } finally {
      chrome.runtime.sendNativeMessage = sendNativeMessage;
    }
  });

  test('rejects an unwrap the host reports as failed', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({ success: false });

    await expect(
      unwrapVaultDataKeyWithOs({ provider: 'keychain', keyId: '0123456789abcdef' }),
    ).rejects.toMatchObject({
      code: 'unwrap-failed',
      message: 'The OS keystore could not unlock the vault key.',
    });
  });

  test('rejects an unwrap payload that is not base64', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      dataKey: '***',
    });

    await expect(
      unwrapVaultDataKeyWithOs({ provider: 'keychain', keyId: '0123456789abcdef' }),
    ).rejects.toMatchObject({
      code: 'invalid-response',
      message: 'The native host returned an invalid data key.',
    });
  });

  test('reports a failed delete as false', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({ success: false });
    await expect(
      deleteOsVaultKey({ provider: 'keychain', keyId: '0123456789abcdef' }),
    ).resolves.toBe(false);
  });
});
