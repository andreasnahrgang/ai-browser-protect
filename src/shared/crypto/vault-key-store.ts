/**
 * Session-scoped storage for the vault data key.
 *
 * The key lives in `chrome.storage.session`, which the browser keeps in memory
 * and clears at the end of the browser session. It is never written to
 * `chrome.storage.local`, so at-rest vault ciphertext is useless without a
 * fresh unlock.
 *
 * Content scripts need to read the key to decrypt the vault for a paste.
 * `chrome.storage.session` is restricted to trusted contexts by default, so we
 * raise it to `TRUSTED_AND_UNTRUSTED_CONTEXTS`. The content script runs in an
 * isolated world; page scripts cannot reach `chrome.storage`.
 */

import { base64ToBytes, bytesToBase64, importVaultDataKey, type VaultBytes } from './vault-crypto';

export const VAULT_SESSION_KEY = 'pg_vault_dek';
const ACCESS_LEVEL = 'TRUSTED_AND_UNTRUSTED_CONTEXTS' as const;

/**
 * In-process fallback. Production unlocks happen in the options page and are
 * read by the content script, which is a different context, so the session
 * area is the real transport. The fallback keeps tests and contexts without
 * `chrome.storage.session` working.
 */
let memoryKey: string | null = null;

function sessionArea(): chrome.storage.StorageArea | null {
  if (typeof chrome === 'undefined') return null;
  return chrome.storage?.session ?? null;
}

export async function enableVaultSessionAccess(): Promise<void> {
  const area = sessionArea() as (chrome.storage.StorageArea & {
    setAccessLevel?: (options: { accessLevel: typeof ACCESS_LEVEL }) => Promise<void>;
  }) | null;
  if (!area?.setAccessLevel) return;
  try {
    await area.setAccessLevel({ accessLevel: ACCESS_LEVEL });
  } catch {
    // Older Chrome builds may reject the call. The key still works in the
    // options page; only content-script reads degrade until unlock again.
  }
}

export async function storeVaultDataKey(raw: VaultBytes): Promise<void> {
  const encoded = bytesToBase64(raw);
  memoryKey = encoded;
  await enableVaultSessionAccess();
  const area = sessionArea();
  if (area?.set) await area.set({ [VAULT_SESSION_KEY]: encoded });
}

export async function readVaultDataKeyRaw(): Promise<VaultBytes | null> {
  const area = sessionArea();
  if (area?.get) {
    try {
      const result = await area.get(VAULT_SESSION_KEY);
      const stored = result?.[VAULT_SESSION_KEY];
      if (typeof stored === 'string' && stored.length > 0) {
        memoryKey = stored;
        return base64ToBytes(stored);
      }
      // Session storage is authoritative in production. If another context
      // (the background auto-lock or a lock button) removed the key, an
      // in-process copy must not keep this context unlocked.
      memoryKey = null;
      return null;
    } catch {
      // Access denied or a transient failure: fall back to the in-process copy.
    }
  }
  if (!memoryKey) return null;
  try {
    return base64ToBytes(memoryKey);
  } catch {
    return null;
  }
}

export async function getVaultDataKey(): Promise<CryptoKey | null> {
  const raw = await readVaultDataKeyRaw();
  if (!raw) return null;
  try {
    return await importVaultDataKey(raw);
  } catch {
    return null;
  }
}

export async function hasVaultDataKey(): Promise<boolean> {
  return (await readVaultDataKeyRaw()) !== null;
}

export async function clearVaultDataKey(): Promise<void> {
  memoryKey = null;
  const area = sessionArea();
  if (area?.remove) {
    try {
      await area.remove(VAULT_SESSION_KEY);
    } catch {
      // Nothing else to do; the in-process copy is already gone.
    }
  }
}

/** Test-only reset for module state. */
export function resetVaultKeyStoreForTests(): void {
  memoryKey = null;
}
