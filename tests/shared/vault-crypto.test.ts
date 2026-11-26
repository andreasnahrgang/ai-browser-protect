import {
  PBKDF2_ITERATIONS,
  base64ToBytes,
  bytesToBase64,
  createVaultEnvelope,
  decryptVaultEnvelope,
  importVaultDataKey,
  isVaultEnvelope,
  openVaultEnvelope,
  resealVaultEnvelope,
  VaultCryptoError,
} from '../../src/shared/crypto/vault-crypto';
import { emptyVaultData, upsertEntity } from '../../src/shared/identity-vault';
import type { PiiSpan } from '../../src/shared/message-types';

const ITERATIONS = 1_000;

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

function sampleVault() {
  const data = emptyVaultData();
  upsertEntity(data, span('PERSON', 'Alice Example'));
  upsertEntity(data, span('EMAIL', 'alice@example.com'));
  return data;
}

describe('vault crypto', () => {
  test('base64 round-trips a large byte array', () => {
    const bytes = new Uint8Array(100_000);
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = i % 256;

    const decoded = base64ToBytes(bytesToBase64(bytes));

    expect(decoded).toEqual(bytes);
  });

  test('encrypts and decrypts the vault with a passphrase', async () => {
    const data = sampleVault();
    const { envelope, rawDataKey } = await createVaultEnvelope(data, 'correct horse battery', ITERATIONS);

    expect(envelope.version).toBe(2);
    expect(envelope.format).toBe('aes-256-gcm');
    expect(envelope.kdf.iterations).toBe(ITERATIONS);
    expect(envelope.keyId).toHaveLength(16);
    expect(envelope.vault.ciphertext).not.toContain('Alice');
    expect(rawDataKey).toHaveLength(32);

    const opened = await openVaultEnvelope(envelope, 'correct horse battery');
    expect(opened.data.records).toHaveLength(2);
    expect(opened.data.records[0].originalText).toBe('Alice Example');
    expect(opened.rawDataKey).toEqual(rawDataKey);
  });

  test('uses a different salt and ciphertext for every envelope', async () => {
    const data = sampleVault();
    const first = await createVaultEnvelope(data, 'same passphrase', ITERATIONS);
    const second = await createVaultEnvelope(data, 'same passphrase', ITERATIONS);

    expect(first.envelope.kdf.salt).not.toBe(second.envelope.kdf.salt);
    expect(first.envelope.vault.ciphertext).not.toBe(second.envelope.vault.ciphertext);
    expect(first.envelope.keyId).not.toBe(second.envelope.keyId);
  });

  test('rejects a wrong passphrase with a precise error code', async () => {
    const { envelope } = await createVaultEnvelope(sampleVault(), 'right passphrase', ITERATIONS);

    await expect(openVaultEnvelope(envelope, 'wrong passphrase')).rejects.toMatchObject({
      name: 'VaultCryptoError',
      code: 'wrong-passphrase',
    } satisfies Partial<VaultCryptoError>);
  });

  test('rejects corrupted vault ciphertext', async () => {
    const { envelope } = await createVaultEnvelope(sampleVault(), 'passphrase', ITERATIONS);
    const corrupted = {
      ...envelope,
      vault: { ...envelope.vault, ciphertext: `${envelope.vault.ciphertext.slice(0, -4)}AAAA` },
    };

    await expect(openVaultEnvelope(corrupted, 'passphrase')).rejects.toBeInstanceOf(VaultCryptoError);
  });

  test('reseals new data with the same key and envelope metadata', async () => {
    const { envelope, rawDataKey } = await createVaultEnvelope(
      sampleVault(),
      'passphrase',
      ITERATIONS,
    );
    const updated = sampleVault();
    upsertEntity(updated, span('PERSON', 'Bob Example'));

    const resealed = await resealVaultEnvelope(updated, envelope, rawDataKey);

    expect(resealed.keyId).toBe(envelope.keyId);
    expect(resealed.wrappedKey).toEqual(envelope.wrappedKey);
    expect(resealed.vault.ciphertext).not.toBe(envelope.vault.ciphertext);

    const opened = await openVaultEnvelope(resealed, 'passphrase');
    expect(opened.data.records.map((record) => record.originalText)).toContain('Bob Example');
  });

  test('refuses a session key that does not match the envelope', async () => {
    const { envelope } = await createVaultEnvelope(sampleVault(), 'passphrase', ITERATIONS);
    const other = await createVaultEnvelope(sampleVault(), 'other passphrase', ITERATIONS);

    await expect(decryptVaultEnvelope(envelope, other.rawDataKey)).rejects.toMatchObject({
      code: 'corrupted-envelope',
    });
    await expect(
      resealVaultEnvelope(sampleVault(), envelope, other.rawDataKey),
    ).rejects.toMatchObject({
      code: 'corrupted-envelope',
    });
  });

  test('imports a data key only at the expected length', async () => {
    await expect(importVaultDataKey(new Uint8Array(16))).rejects.toMatchObject({
      code: 'corrupted-envelope',
    });
  });

  test('recognizes only well-formed envelopes', () => {
    expect(isVaultEnvelope({})).toBe(false);
    expect(isVaultEnvelope({ version: 1, records: [] })).toBe(false);
    expect(
      isVaultEnvelope({
        version: 2,
        format: 'aes-256-gcm',
        keyId: 'abc',
        kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 1000, salt: 'AA==' },
        wrappedKey: { iv: 'AA==', ciphertext: 'AA==' },
        vault: { iv: 'AA==', ciphertext: 'AA==' },
        createdAt: 0,
      }),
    ).toBe(true);
    expect(
      isVaultEnvelope({
        version: 2,
        format: 'aes-256-gcm',
        keyId: 'abc',
        kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 10, salt: 'AA==' },
        wrappedKey: { iv: 'AA==', ciphertext: 'AA==' },
        vault: { iv: 'AA==', ciphertext: 'AA==' },
        createdAt: 0,
      }),
    ).toBe(false);
  });

  test('defaults to the production PBKDF2 cost', () => {
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(600_000);
  });
});
