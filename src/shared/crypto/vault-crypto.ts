/**
 * Vault encryption primitives.
 *
 * Stage 1 of ADR 0006: AES-256-GCM with a random data key that is wrapped by a
 * key derived from a user passphrase (PBKDF2-SHA-256). The OS keystore wrap via
 * the native messaging host is stage 2 and is deliberately not assumed here.
 *
 * Envelope shape:
 *   {
 *     version: 2,
 *     format: "aes-256-gcm",
 *     keyId: "<fingerprint>",
 *     kdf: { name, hash, iterations, salt },
 *     wrappedKey: { iv, ciphertext },
 *     vault: { iv, ciphertext },
 *     createdAt
 *   }
 *
 * WebCrypto appends the 16-byte GCM tag to `ciphertext`; there is no separate
 * tag field to keep in sync.
 */

import type { IdentityVaultData } from '../identity-vault';

export const VAULT_ENVELOPE_VERSION = 2;
export const VAULT_ENVELOPE_FORMAT = 'aes-256-gcm';
export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PBKDF2_ITERATIONS = 1_000;
export const DEFAULT_VAULT_AUTO_LOCK_MINUTES = 30;
export const NO_AUTO_LOCK = 0;

/** Typed array backed by a plain ArrayBuffer, as WebCrypto requires. */
export type VaultBytes = Uint8Array<ArrayBuffer>;

export type OsKeyProvider = 'dpapi' | 'keychain' | 'libsecret';

export interface OsWrapInfo {
  provider: OsKeyProvider;
  keyId: string;
  /** Base64 DPAPI blob. Keychain and libsecret keep the key in the OS store. */
  wrappedKey?: string;
}

const SALT_BYTES = 16;
const IV_BYTES = 12;
const DATA_KEY_BYTES = 32;

export interface VaultKdfParameters {
  name: 'PBKDF2';
  hash: 'SHA-256';
  iterations: number;
  /** Base64-encoded salt. */
  salt: string;
}

export interface VaultCiphertext {
  /** Base64-encoded 12-byte IV. */
  iv: string;
  /** Base64-encoded ciphertext with the GCM tag appended. */
  ciphertext: string;
}

export interface VaultEnvelope {
  version: typeof VAULT_ENVELOPE_VERSION;
  format: typeof VAULT_ENVELOPE_FORMAT;
  keyId: string;
  kdf: VaultKdfParameters;
  wrappedKey: VaultCiphertext;
  vault: VaultCiphertext;
  createdAt: number;
  /** Optional OS-keystore unlock path. The passphrase still works. */
  osWrap?: OsWrapInfo;
}

export class VaultCryptoError extends Error {
  constructor(
    message: string,
    readonly code: 'wrong-passphrase' | 'corrupted-envelope' | 'invalid-envelope' | 'unsupported-crypto',
  ) {
    super(message);
    this.name = 'VaultCryptoError';
  }
}

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new VaultCryptoError('Web Crypto is unavailable in this context.', 'unsupported-crypto');
  }
  return subtle;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): VaultBytes {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKek(
  passphrase: string,
  salt: VaultBytes,
  iterations: number,
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const base = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function generateVaultDataKey(): Promise<CryptoKey> {
  return getSubtle().generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
}

export async function exportVaultDataKey(key: CryptoKey): Promise<VaultBytes> {
  return new Uint8Array(await getSubtle().exportKey('raw', key));
}

export async function importVaultDataKey(raw: VaultBytes): Promise<CryptoKey> {
  if (raw.length !== DATA_KEY_BYTES) {
    throw new VaultCryptoError('Data key has the wrong length.', 'corrupted-envelope');
  }
  return getSubtle().importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}

async function fingerprintDataKey(raw: VaultBytes): Promise<string> {
  const digest = new Uint8Array(await getSubtle().digest('SHA-256', raw));
  return Array.from(digest.subarray(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function encryptBytes(
  key: CryptoKey,
  plaintext: VaultBytes,
): Promise<VaultCiphertext> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await getSubtle().encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

async function decryptBytes(key: CryptoKey, payload: VaultCiphertext): Promise<VaultBytes> {
  const iv = base64ToBytes(payload.iv);
  if (iv.length !== IV_BYTES) {
    throw new VaultCryptoError('Ciphertext has an invalid IV.', 'corrupted-envelope');
  }
  try {
    const plaintext = await getSubtle().decrypt(
      { name: 'AES-GCM', iv },
      key,
      base64ToBytes(payload.ciphertext),
    );
    return new Uint8Array(plaintext);
  } catch (error) {
    if (error instanceof VaultCryptoError) throw error;
    throw new VaultCryptoError('Ciphertext could not be authenticated.', 'corrupted-envelope');
  }
}

export function isVaultEnvelope(value: unknown): value is VaultEnvelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<VaultEnvelope>;
  return (
    candidate.version === VAULT_ENVELOPE_VERSION
    && candidate.format === VAULT_ENVELOPE_FORMAT
    && typeof candidate.keyId === 'string'
    && candidate.keyId.length > 0
    && !!candidate.kdf
    && candidate.kdf.name === 'PBKDF2'
    && candidate.kdf.hash === 'SHA-256'
    && typeof candidate.kdf.iterations === 'number'
    && candidate.kdf.iterations >= MIN_PBKDF2_ITERATIONS
    && typeof candidate.kdf.salt === 'string'
    && candidate.kdf.salt.length > 0
    && !!candidate.wrappedKey
    && typeof candidate.wrappedKey.iv === 'string'
    && typeof candidate.wrappedKey.ciphertext === 'string'
    && !!candidate.vault
    && typeof candidate.vault.iv === 'string'
    && typeof candidate.vault.ciphertext === 'string'
    && typeof candidate.createdAt === 'number'
  );
}

/**
 * True for anything that claims to be a vault envelope, even when it fails
 * full validation. Callers use this to refuse overwriting a corrupted
 * encrypted vault with plaintext.
 */
export function looksLikeVaultEnvelope(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  return (value as { version?: unknown }).version === VAULT_ENVELOPE_VERSION;
}

function parseVaultJson(bytes: VaultBytes): IdentityVaultData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new VaultCryptoError('Vault plaintext is not valid JSON.', 'corrupted-envelope');
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as IdentityVaultData).records)) {
    throw new VaultCryptoError('Vault plaintext has an unexpected shape.', 'corrupted-envelope');
  }
  return parsed as IdentityVaultData;
}

async function encryptVaultWithDataKey(
  data: IdentityVaultData,
  key: CryptoKey,
): Promise<VaultCiphertext> {
  return encryptBytes(key, new TextEncoder().encode(JSON.stringify(data)));
}

/**
 * Encrypt vault data with an existing data key and envelope metadata. The
 * wrapped key and KDF parameters are preserved: saving a record must not
 * require the passphrase again.
 */
export async function resealVaultEnvelope(
  data: IdentityVaultData,
  envelope: VaultEnvelope,
  rawDataKey: VaultBytes,
): Promise<VaultEnvelope> {
  if (envelope.keyId !== (await fingerprintDataKey(rawDataKey))) {
    throw new VaultCryptoError('Session key does not match this envelope.', 'corrupted-envelope');
  }
  const key = await importVaultDataKey(rawDataKey);
  return {
    ...envelope,
    vault: await encryptVaultWithDataKey(data, key),
  };
}

/** Decrypt the vault portion only, for an already unlocked session key. */
export async function decryptVaultEnvelope(
  envelope: VaultEnvelope,
  rawDataKey: VaultBytes,
): Promise<IdentityVaultData> {
  if (envelope.keyId !== (await fingerprintDataKey(rawDataKey))) {
    throw new VaultCryptoError('Session key does not match this envelope.', 'corrupted-envelope');
  }
  const key = await importVaultDataKey(rawDataKey);
  return parseVaultJson(await decryptBytes(key, envelope.vault));
}

/**
 * Create a new envelope and data key from a passphrase. The returned data key
 * is raw so the caller can keep it in session storage after verifying that the
 * envelope decrypts.
 */
export async function createVaultEnvelope(
  data: IdentityVaultData,
  passphrase: string,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<{ envelope: VaultEnvelope; rawDataKey: VaultBytes }> {
  if (!passphrase) {
    throw new VaultCryptoError('A passphrase is required.', 'invalid-envelope');
  }
  if (iterations < MIN_PBKDF2_ITERATIONS) {
    throw new VaultCryptoError(
      `PBKDF2 needs at least ${MIN_PBKDF2_ITERATIONS} iterations.`,
      'invalid-envelope',
    );
  }

  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const kek = await deriveKek(passphrase, salt, iterations);
  const dataKey = await generateVaultDataKey();
  const rawDataKey = await exportVaultDataKey(dataKey);

  const envelope: VaultEnvelope = {
    version: VAULT_ENVELOPE_VERSION,
    format: VAULT_ENVELOPE_FORMAT,
    keyId: await fingerprintDataKey(rawDataKey),
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations,
      salt: bytesToBase64(salt),
    },
    wrappedKey: await encryptBytes(kek, rawDataKey),
    vault: await encryptVaultWithDataKey(data, dataKey),
    createdAt: Date.now(),
  };

  return { envelope, rawDataKey };
}

/**
 * Verify a passphrase and return the decrypted vault plus the raw data key.
 * A wrong passphrase fails on the wrapped key; a corrupted vault fails on the
 * vault ciphertext. The two are reported separately.
 */
export async function openVaultEnvelope(
  envelope: VaultEnvelope,
  passphrase: string,
): Promise<{ data: IdentityVaultData; rawDataKey: VaultBytes }> {
  if (!isVaultEnvelope(envelope)) {
    throw new VaultCryptoError('Stored vault envelope is invalid.', 'invalid-envelope');
  }

  const kek = await deriveKek(
    passphrase,
    base64ToBytes(envelope.kdf.salt),
    envelope.kdf.iterations,
  );

  let rawDataKey: VaultBytes;
  try {
    rawDataKey = await decryptBytes(kek, envelope.wrappedKey);
  } catch {
    throw new VaultCryptoError(
      'The passphrase does not unlock this vault.',
      'wrong-passphrase',
    );
  }

  const data = await decryptVaultEnvelope(envelope, rawDataKey);
  return { data, rawDataKey };
}
