import {
  MIN_PBKDF2_ITERATIONS,
  createVaultEnvelope,
  isVaultEnvelope,
  openVaultEnvelope,
  type VaultEnvelope,
} from '../../src/shared/crypto/vault-crypto';
import type { IdentityVaultData } from '../../src/shared/identity-vault';

const PASSPHRASE = 'correct horse battery';
const ITERATIONS = 1_000;
const DATA = { records: [{ id: 'one' }], version: 1 } as unknown as IdentityVaultData;

describe('vault crypto envelope rejections', () => {
  test('requires a passphrase', async () => {
    await expect(createVaultEnvelope(DATA, '', ITERATIONS)).rejects.toMatchObject({
      code: 'invalid-envelope',
      message: 'A passphrase is required.',
    });
  });

  test('requires the minimum PBKDF2 iterations', async () => {
    await expect(createVaultEnvelope(DATA, PASSPHRASE, MIN_PBKDF2_ITERATIONS - 1)).rejects.toMatchObject({
      code: 'invalid-envelope',
      message: `PBKDF2 needs at least ${MIN_PBKDF2_ITERATIONS} iterations.`,
    });
  });

  test('round-trips a vault envelope at the minimum iteration count', async () => {
    const { envelope, rawDataKey } = await createVaultEnvelope(DATA, PASSPHRASE, ITERATIONS);
    expect(isVaultEnvelope(envelope)).toBe(true);

    const opened = await openVaultEnvelope(envelope, PASSPHRASE);

    expect(opened.data).toEqual(DATA);
    expect(Array.from(opened.rawDataKey)).toEqual(Array.from(rawDataKey));
  });

  test('rejects a wrong passphrase', async () => {
    const { envelope } = await createVaultEnvelope(DATA, PASSPHRASE, ITERATIONS);

    await expect(openVaultEnvelope(envelope, 'wrong passphrase')).rejects.toMatchObject({
      code: 'wrong-passphrase',
      message: 'The passphrase does not unlock this vault.',
    });
  });

  test('rejects a structurally invalid envelope', async () => {
    const { envelope } = await createVaultEnvelope(DATA, PASSPHRASE, ITERATIONS);
    const broken = {
      ...envelope,
      kdf: { ...envelope.kdf, iterations: MIN_PBKDF2_ITERATIONS - 1 },
    } as VaultEnvelope;

    await expect(openVaultEnvelope(broken, PASSPHRASE)).rejects.toMatchObject({
      code: 'invalid-envelope',
      message: 'Stored vault envelope is invalid.',
    });
  });

  test('rejects a vault ciphertext with a corrupted IV', async () => {
    const { envelope } = await createVaultEnvelope(DATA, PASSPHRASE, ITERATIONS);
    const corrupted: VaultEnvelope = { ...envelope, vault: { ...envelope.vault, iv: 'AAAA' } };

    await expect(openVaultEnvelope(corrupted, PASSPHRASE)).rejects.toMatchObject({
      code: 'corrupted-envelope',
      message: 'Ciphertext has an invalid IV.',
    });
  });

  test('rejects a tampered vault ciphertext', async () => {
    const { envelope } = await createVaultEnvelope(DATA, PASSPHRASE, ITERATIONS);
    const ciphertext = envelope.vault.ciphertext;
    const tampered: VaultEnvelope = {
      ...envelope,
      vault: { ...envelope.vault, ciphertext: (ciphertext[0] === 'A' ? 'B' : 'A') + ciphertext.slice(1) },
    };

    await expect(openVaultEnvelope(tampered, PASSPHRASE)).rejects.toMatchObject({
      code: 'corrupted-envelope',
      message: 'Ciphertext could not be authenticated.',
    });
  });

  test('rejects an envelope whose keyId does not match the data key', async () => {
    const { envelope } = await createVaultEnvelope(DATA, PASSPHRASE, ITERATIONS);

    await expect(openVaultEnvelope({ ...envelope, keyId: 'not-the-key' }, PASSPHRASE)).rejects.toMatchObject({
      code: 'corrupted-envelope',
      message: 'Session key does not match this envelope.',
    });
  });
});

describe('isVaultEnvelope', () => {
  const base = {
    version: 2,
    format: 'aes-256-gcm',
    keyId: 'k',
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 1_000, salt: 'c2FsdA==' },
    wrappedKey: { iv: 'aXY=', ciphertext: 'Y3Q=' },
    vault: { iv: 'aXY=', ciphertext: 'Y3Q=' },
    createdAt: 1,
  };

  test('accepts a complete envelope', () => {
    expect(isVaultEnvelope(base)).toBe(true);
  });

  test('rejects missing fields and out-of-range values', () => {
    expect(isVaultEnvelope({ ...base, kdf: { ...base.kdf, iterations: 999 } })).toBe(false);
    expect(isVaultEnvelope({ ...base, keyId: '' })).toBe(false);
    expect(isVaultEnvelope({ ...base, format: 'aes-128-gcm' })).toBe(false);
    expect(isVaultEnvelope({ ...base, vault: { iv: 'aXY=' } })).toBe(false);
    expect(isVaultEnvelope(null)).toBe(false);
    expect(isVaultEnvelope('vault')).toBe(false);
  });
});
