/**
 * Privacy Guardrail — Identity Vault
 *
 * Global, cross-session, cross-provider mapping between detected PII and
 * the values used to anonymise it. The vault gives three properties that a
 * conversation-scoped EntityMap cannot:
 *
 *   1. **Consistency** — pasting "John Doe" today in ChatGPT and tomorrow in
 *      Claude resolves to the same placeholder/synthetic, so the LLM sees a
 *      stable identity across sessions and the de-anonymisation step never
 *      ambiguates.
 *   2. **User control** — every record is inspectable and editable from the
 *      options page. The user owns the table; pinned records are immune
 *      to automatic mutation.
 *   3. **Synthetic substitution** — each record carries both a typed
 *      placeholder (`[PERSON_3]`) and a realistic synthetic
 *      (`Jordan Park`). Either may be the active replacement, switchable
 *      per record, and the de-anonymiser knows how to reverse both.
 *
 * Storage uses a single `chrome.storage.local` key (`pg_identity_vault`).
 * Records are looked up by both exact original text and a normalised key
 * (lowercase + collapsed whitespace) so that "John Doe" and "john doe"
 * resolve to the same identity.
 *
 * The stored value is either the legacy plaintext object or an AES-256-GCM
 * envelope. Encryption is opt-in: the user sets a passphrase, a random data
 * key is wrapped with a PBKDF2-derived key, and the data key is kept in
 * `chrome.storage.session` for the browser session. A locked vault is never
 * overwritten with plaintext.
 *
 * The vault is intentionally NOT placed in `chrome.storage.sync` — it must not
 * be replicated across devices without an explicit user action (export/import).
 */

import type { EntityType } from './message-types';
import {
  createVaultEnvelope,
  decryptVaultEnvelope,
  isVaultEnvelope,
  looksLikeVaultEnvelope,
  openVaultEnvelope,
  resealVaultEnvelope,
  VaultCryptoError,
  type OsWrapInfo,
} from './crypto/vault-crypto';
import {
  deleteOsVaultKey,
  unwrapVaultDataKeyWithOs,
  wrapVaultDataKeyWithOs,
} from './crypto/os-vault-key';
import {
  clearVaultDataKey,
  readVaultDataKeyRaw,
  storeVaultDataKey,
} from './crypto/vault-key-store';

/** Active replacement strategy for an individual vault record. */
export type ReplacementMode = 'placeholder' | 'synthetic';

/** A single identity stored in the vault. */
export interface IdentityRecord {
  /** Stable identifier (UUIDv4-ish) — used by UI to address the record. */
  id: string;
  /** Original text exactly as first observed. Whitespace preserved. */
  originalText: string;
  /** Normalised form used for lookup: lowercase, collapsed whitespace. */
  normalizedKey: string;
  /** Entity type assigned at creation; user can edit later. */
  entityType: EntityType;
  /** Typed placeholder (e.g. `[PERSON_3]`). Always present. */
  placeholder: string;
  /** Realistic synthetic replacement, pre-generated at creation. May be
   *  empty string for types where no safe synthetic is available; in that
   *  case `replacementMode` is forced back to 'placeholder'. */
  syntheticValue: string;
  /** Which value is currently emitted by the anonymiser. */
  replacementMode: ReplacementMode;
  /** When pinned, automated logic must not mutate this record. The user
   *  is the only writer. Pinned records survive "Clear unused" actions. */
  pinned: boolean;
  /** Free-text note set by the user. Optional. */
  notes?: string;
  /** Wall-clock millis. */
  createdAt: number;
  updatedAt: number;
  lastSeenAt: number;
  /** How often the record has been hit by the anonymiser. */
  usageCount: number;
}

/** Persisted shape of the entire vault. */
export interface IdentityVaultData {
  records: IdentityRecord[];
  /** Monotonic per-type counters used to generate placeholders + synthetic
   *  pool indices. Lives at vault scope so numbering is consistent across
   *  conversations and providers. */
  counters: Partial<Record<EntityType, number>>;
  /** Schema version for future migrations. */
  version: number;
}

const VAULT_STORAGE_KEY = 'pg_identity_vault';
const CURRENT_SCHEMA_VERSION = 1;

/** Fresh, empty vault state. */
export function emptyVaultData(): IdentityVaultData {
  return { records: [], counters: {}, version: CURRENT_SCHEMA_VERSION };
}

/** Validate that a parsed value is a usable record. Used during load to
 *  drop malformed entries instead of crashing the extension. */
function isIdentityRecord(value: unknown): value is IdentityRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<IdentityRecord>;
  return (
    typeof r.id === 'string' &&
    typeof r.originalText === 'string' &&
    typeof r.normalizedKey === 'string' &&
    typeof r.entityType === 'string' &&
    typeof r.placeholder === 'string' &&
    typeof r.syntheticValue === 'string' &&
    (r.replacementMode === 'placeholder' || r.replacementMode === 'synthetic') &&
    typeof r.pinned === 'boolean' &&
    typeof r.createdAt === 'number' &&
    typeof r.updatedAt === 'number' &&
    typeof r.lastSeenAt === 'number' &&
    typeof r.usageCount === 'number'
  );
}

export class VaultLockedError extends Error {
  constructor() {
    super('The identity vault is locked. Unlock it to read or save records.');
    this.name = 'VaultLockedError';
  }
}

export class VaultNotEncryptedError extends Error {
  constructor() {
    super('The identity vault is not encrypted.');
    this.name = 'VaultNotEncryptedError';
  }
}

export class VaultAlreadyEncryptedError extends Error {
  constructor() {
    super('The identity vault is already encrypted.');
    this.name = 'VaultAlreadyEncryptedError';
  }
}

export class OsUnlockUnavailableError extends Error {
  constructor() {
    super('OS keystore unlock is not configured for this vault.');
    this.name = 'OsUnlockUnavailableError';
  }
}

export interface IdentityVaultState {
  data: IdentityVaultData;
  /** True when the stored value is an AES-GCM envelope. */
  encrypted: boolean;
  /** True when the vault is encrypted and no session key is available. */
  locked: boolean;
  /** Optional OS-keystore unlock path stored in the envelope. */
  osWrap: OsWrapInfo | null;
}

function storageArea(): chrome.storage.StorageArea | null {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return null;
  return chrome.storage.local;
}

function parsePlainVault(stored: unknown): IdentityVaultData {
  if (!stored || typeof stored !== 'object') return emptyVaultData();
  const candidate = stored as Partial<IdentityVaultData>;

  const records = Array.isArray(candidate.records)
    ? candidate.records.filter(isIdentityRecord)
    : [];
  const counters: Partial<Record<EntityType, number>> = {};
  if (candidate.counters && typeof candidate.counters === 'object') {
    for (const [k, v] of Object.entries(candidate.counters)) {
      if (typeof v === 'number' && v >= 0 && Number.isFinite(v)) {
        counters[k as EntityType] = v;
      }
    }
  }
  return {
    records,
    counters,
    version: typeof candidate.version === 'number' ? candidate.version : CURRENT_SCHEMA_VERSION,
  };
}

async function readStoredVault(): Promise<unknown> {
  const area = storageArea();
  if (!area) return undefined;
  const result = await area.get(VAULT_STORAGE_KEY);
  return result[VAULT_STORAGE_KEY];
}

/**
 * Load the vault together with its lock state.
 *
 * A plaintext legacy vault is returned as `encrypted: false`. An encrypted
 * envelope without a session key is reported as `locked: true` with empty
 * data, so callers can avoid showing a misleading empty vault.
 */
export async function loadIdentityVaultState(): Promise<IdentityVaultState> {
  const stored = await readStoredVault();

  if (isVaultEnvelope(stored)) {
    const osWrap = stored.osWrap ?? null;
    const rawKey = await readVaultDataKeyRaw();
    if (!rawKey) {
      return { data: emptyVaultData(), encrypted: true, locked: true, osWrap };
    }
    try {
      const data = await decryptVaultEnvelope(stored, rawKey);
      return { data, encrypted: true, locked: false, osWrap };
    } catch {
      // A stale session key from an earlier envelope must not unlock this one.
      await clearVaultDataKey();
      return { data: emptyVaultData(), encrypted: true, locked: true, osWrap };
    }
  }

  if (looksLikeVaultEnvelope(stored)) {
    // A malformed envelope is not plaintext. Reporting it as locked keeps the
    // save path from replacing it with a plaintext vault.
    return { data: emptyVaultData(), encrypted: true, locked: true, osWrap: null };
  }

  return { data: parsePlainVault(stored), encrypted: false, locked: false, osWrap: null };
}

/**
 * Load the vault data. Returns an empty vault when the stored envelope is
 * locked; callers that must distinguish that case use
 * `loadIdentityVaultState`.
 */
export async function loadIdentityVault(): Promise<IdentityVaultData> {
  return (await loadIdentityVaultState()).data;
}

/**
 * Persist the vault. If the stored value is an envelope, the data is sealed
 * with the session key and the KDF/wrapped key are preserved. A locked vault
 * throws instead of overwriting the ciphertext with plaintext.
 */
export async function saveIdentityVault(data: IdentityVaultData): Promise<void> {
  const area = storageArea();
  if (!area) return;

  const stored = await readStoredVault();
  if (isVaultEnvelope(stored)) {
    const rawKey = await readVaultDataKeyRaw();
    if (!rawKey) throw new VaultLockedError();
    const envelope = await resealVaultEnvelope(data, stored, rawKey);
    await area.set({ [VAULT_STORAGE_KEY]: envelope });
    return;
  }

  if (looksLikeVaultEnvelope(stored)) {
    throw new VaultCryptoError('Stored vault envelope is invalid.', 'invalid-envelope');
  }

  await area.set({ [VAULT_STORAGE_KEY]: data });
}

/**
 * Encrypt a plaintext vault with a passphrase.
 *
 * The envelope is decrypted again in memory before it replaces the plaintext,
 * so a failure in the crypto path leaves the original records untouched. The
 * plaintext is removed only after the write succeeds; the rollback copy is the
 * pre-write value read at the start of this function, not an on-disk plaintext
 * duplicate.
 */
export async function setupIdentityVaultEncryption(
  passphrase: string,
  options: { iterations?: number } = {},
): Promise<IdentityVaultState> {
  const area = storageArea();
  if (!area) throw new Error('Extension storage is unavailable.');

  const stored = await readStoredVault();
  if (isVaultEnvelope(stored)) throw new VaultAlreadyEncryptedError();
  if (looksLikeVaultEnvelope(stored)) {
    throw new VaultCryptoError('Stored vault envelope is invalid.', 'invalid-envelope');
  }

  const data = parsePlainVault(stored);
  const { envelope, rawDataKey } = await createVaultEnvelope(
    data,
    passphrase,
    options.iterations,
  );

  // Verify before replacing anything.
  const verified = await openVaultEnvelope(envelope, passphrase);
  if (verified.data.records.length !== data.records.length) {
    throw new VaultCryptoError('Vault verification failed.', 'corrupted-envelope');
  }

  await area.set({ [VAULT_STORAGE_KEY]: envelope });
  await storeVaultDataKey(rawDataKey);
  return { data: verified.data, encrypted: true, locked: false, osWrap: null };
}

/** Unlock an encrypted vault and keep the data key for the browser session. */
export async function unlockIdentityVault(passphrase: string): Promise<IdentityVaultState> {
  const stored = await readStoredVault();
  if (!isVaultEnvelope(stored)) {
    if (looksLikeVaultEnvelope(stored)) {
      throw new VaultCryptoError('Stored vault envelope is invalid.', 'invalid-envelope');
    }
    return { data: parsePlainVault(stored), encrypted: false, locked: false, osWrap: null };
  }

  const { data, rawDataKey } = await openVaultEnvelope(stored, passphrase);
  await storeVaultDataKey(rawDataKey);
  return { data, encrypted: true, locked: false, osWrap: stored.osWrap ?? null };
}

/** Drop the session key. Ciphertext stays in storage. */
export async function lockIdentityVault(): Promise<void> {
  await clearVaultDataKey();
}

/** Re-key an unlocked or unlockable vault. */
export async function changeIdentityVaultPassphrase(
  currentPassphrase: string,
  nextPassphrase: string,
  options: { iterations?: number } = {},
): Promise<IdentityVaultState> {
  const area = storageArea();
  if (!area) throw new Error('Extension storage is unavailable.');

  const stored = await readStoredVault();
  if (!isVaultEnvelope(stored)) throw new VaultNotEncryptedError();

  const { data } = await openVaultEnvelope(stored, currentPassphrase);
  const { envelope, rawDataKey } = await createVaultEnvelope(
    data,
    nextPassphrase,
    options.iterations,
  );

  let osWrap: OsWrapInfo | null = null;
  if (stored.osWrap) {
    try {
      osWrap = await wrapVaultDataKeyWithOs(rawDataKey);
    } catch {
      // The passphrase path still works; a failed re-wrap just omits OS unlock.
      osWrap = null;
    }
  }
  const nextEnvelope = osWrap ? { ...envelope, osWrap } : envelope;
  const verified = await openVaultEnvelope(nextEnvelope, nextPassphrase);

  await area.set({ [VAULT_STORAGE_KEY]: nextEnvelope });
  await storeVaultDataKey(rawDataKey);
  if (stored.osWrap) await deleteOsVaultKey(stored.osWrap);
  return { data: verified.data, encrypted: true, locked: false, osWrap };
}

/**
 * Remove encryption and store the vault as plaintext again. This is a
 * deliberate downgrade; the UI warns before calling it.
 */
export async function removeIdentityVaultEncryption(
  passphrase: string,
): Promise<IdentityVaultState> {
  const area = storageArea();
  if (!area) throw new Error('Extension storage is unavailable.');

  const stored = await readStoredVault();
  if (!isVaultEnvelope(stored)) throw new VaultNotEncryptedError();

  const { data } = await openVaultEnvelope(stored, passphrase);
  await area.set({ [VAULT_STORAGE_KEY]: data });
  if (stored.osWrap) await deleteOsVaultKey(stored.osWrap);
  await clearVaultDataKey();
  return { data, encrypted: false, locked: false, osWrap: null };
}

/**
 * Enable the OS-keystore unlock path for an unlocked encrypted vault. The
 * passphrase remains a fallback. Throws when the vault is locked or the
 * native host/keystore is unavailable.
 */
export async function enableIdentityVaultOsUnlock(): Promise<IdentityVaultState> {
  const area = storageArea();
  if (!area) throw new Error('Extension storage is unavailable.');

  const stored = await readStoredVault();
  if (!isVaultEnvelope(stored)) throw new VaultNotEncryptedError();
  const rawDataKey = await readVaultDataKeyRaw();
  if (!rawDataKey) throw new VaultLockedError();
  if (stored.osWrap) {
    const data = await decryptVaultEnvelope(stored, rawDataKey);
    return { data, encrypted: true, locked: false, osWrap: stored.osWrap };
  }

  const osWrap = await wrapVaultDataKeyWithOs(rawDataKey);
  const envelope = { ...stored, osWrap };
  await area.set({ [VAULT_STORAGE_KEY]: envelope });
  const data = await decryptVaultEnvelope(envelope, rawDataKey);
  return { data, encrypted: true, locked: false, osWrap };
}

/** Remove the OS-keystore path. The passphrase remains required. */
export async function disableIdentityVaultOsUnlock(): Promise<IdentityVaultState> {
  const area = storageArea();
  if (!area) throw new Error('Extension storage is unavailable.');

  const stored = await readStoredVault();
  if (!isVaultEnvelope(stored)) throw new VaultNotEncryptedError();
  const rawDataKey = await readVaultDataKeyRaw();
  if (!rawDataKey) throw new VaultLockedError();

  const { osWrap: _osWrap, ...envelope } = stored;
  await area.set({ [VAULT_STORAGE_KEY]: envelope });
  if (stored.osWrap) await deleteOsVaultKey(stored.osWrap);
  const data = await decryptVaultEnvelope(envelope, rawDataKey);
  return { data, encrypted: true, locked: false, osWrap: null };
}

/** Unlock through the OS keystore without a passphrase. */
export async function unlockIdentityVaultWithOs(): Promise<IdentityVaultState> {
  const stored = await readStoredVault();
  if (!isVaultEnvelope(stored)) throw new VaultNotEncryptedError();
  if (!stored.osWrap) throw new OsUnlockUnavailableError();

  const rawDataKey = await unwrapVaultDataKeyWithOs(stored.osWrap);
  const data = await decryptVaultEnvelope(stored, rawDataKey);
  await storeVaultDataKey(rawDataKey);
  return { data, encrypted: true, locked: false, osWrap: stored.osWrap };
}

/** Clear all vault contents and the session key. Used by reset paths. */
export async function clearIdentityVault(): Promise<void> {
  const area = storageArea();
  const stored = await readStoredVault();
  if (isVaultEnvelope(stored) && stored.osWrap) {
    await deleteOsVaultKey(stored.osWrap);
  }
  await clearVaultDataKey();
  if (!area) return;
  await area.remove(VAULT_STORAGE_KEY);
}

export * from './identity-vault-records';
