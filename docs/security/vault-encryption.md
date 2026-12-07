<!-- doc-face: evidence -->
# Identity vault encryption

| Field | Value |
|---|---|
| Status | Implemented (passphrase + optional OS keystore) |
| Date | 2026-11-26 |
| ADR | [0006](../adr/0006-vault-crypto.md) |
| Issue | #23, #185 |
| Scope | AES-256-GCM envelope, passphrase-wrapped data key, optional OS-keystore unlock through the NMH |

## What is protected

The identity vault maps placeholders and synthetic values back to the original
PII. It is the most sensitive store in the extension. In a profile with
encryption enabled, the value under `pg_identity_vault` in
`chrome.storage.local` is an AES-256-GCM envelope instead of a plaintext
`IdentityVaultData` object.

Encryption covers:

- `originalText`, `normalizedKey`, notes, counters, and timestamps
- the placeholder-to-original mapping as a whole

Encryption does **not** cover:

- the fact that a vault exists,
- record counts or usage metadata outside the envelope (none are stored
  outside), or
- an exported JSON file. Export writes plaintext by design and is a deliberate
  user action.

## Envelope and algorithms

```json
{
  "version": 2,
  "format": "aes-256-gcm",
  "keyId": "<first 8 bytes of SHA-256(data key), hex>",
  "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "<base64>" },
  "wrappedKey": { "iv": "<base64>", "ciphertext": "<base64>" },
  "vault": { "iv": "<base64>", "ciphertext": "<base64>" },
  "createdAt": 0,
  "osWrap": {
    "provider": "keychain",
    "keyId": "<random hex>",
    "wrappedKey": "<base64 DPAPI blob, Windows only>"
  }
}
```

- A random 256-bit data key (DEK) is generated per vault.
- The DEK is wrapped with a key-encryption key (KEK) derived from the user
  passphrase with PBKDF2-SHA-256 and a random 16-byte salt.
- The vault is encrypted with the DEK using AES-256-GCM and a fresh 12-byte IV.
- WebCrypto appends the 16-byte GCM tag to `ciphertext`; there is no separate
  tag field.
- `keyId` detects a stale session key after a passphrase change. A mismatched
  key is rejected before decrypting.
- `osWrap` is optional. It identifies the OS-keystore path: DPAPI stores an
  encrypted blob in the envelope; Keychain and libsecret store the raw data key
  under the `keyId` and return only a handle.

Implementation: `src/shared/crypto/vault-crypto.ts`. Tests:
`tests/shared/vault-crypto.test.ts`.

## Key custody

| Stage | Key | Where it lives |
|---|---|---|
| Unlock | Passphrase | Never stored; entered by the user |
| Unlock | KEK | Derived in memory, discarded after unwrap |
| Session | DEK | `chrome.storage.session` under `pg_vault_dek` (memory only) |
| At rest | Wrapped DEK | Envelope in `chrome.storage.local` |
| At rest | Vault ciphertext | Envelope in `chrome.storage.local` |
| Session lifetime | DEK | Cleared by manual lock, idle auto-lock, or browser-session end |
| OS unlock | DEK / wrap | DPAPI blob in the envelope (Windows); Keychain entry (macOS); libsecret entry (Linux) |

`chrome.storage.session` is cleared by the browser at the end of the browser
session. It is not written to disk. Content scripts need the DEK to decrypt the
vault for a paste, so the service worker raises the session area to
`TRUSTED_AND_UNTRUSTED_CONTEXTS`; the content script runs in an isolated world
and page scripts cannot reach `chrome.storage`.

The passphrase is never persisted. There is no recovery key and no backdoor.

## Lock, unlock, and change

The options page, Vault card, owns the controls:

- **Encrypt vault** — sets a passphrase and migrates a plaintext vault.
- **Unlock** — derives the KEK, unwraps the DEK, verifies the vault, and stores
  the DEK in session storage.
- **Lock now** — clears the session DEK. Ciphertext stays on disk.
- **Idle auto-lock** — clears the session DEK after `vaultAutoLockMinutes`
  (default 15, 0 disables). Unlock, a saved replacement, an export, and an
  explicit reveal reset the timer.
- **Change passphrase** — verifies the current passphrase, re-wraps the same
  DEK under a new KEK, and stores the new envelope.
- **Remove encryption** — verifies the passphrase and writes plaintext again.
  The UI warns first.
- **Unlock with OS keystore** — asks the NMH to unwrap the DEK from DPAPI,
  Keychain, or libsecret. No passphrase is needed on the same user/profile.
- **Enable / disable OS unlock** — adds or removes the `osWrap` path. The
  passphrase remains a fallback.
- **Reset vault** — deletes the locked vault and its records, including the OS
  entry when one exists.

When the vault is locked:

- the records table is hidden,
- edits and imports are disabled,
- `saveIdentityVault` throws `VaultLockedError` instead of overwriting
  ciphertext with plaintext,
- the content script falls back to the per-conversation map for the current
  page and does not persist new vault records.

## Migration

`setupIdentityVaultEncryption` reads the current plaintext value, builds and
verifies the envelope in memory, writes the envelope, and only then stores the
session key. If any step fails, the plaintext value remains in place and no
records are lost. The "rollback copy" is the pre-write value held by the
function, not a second plaintext artifact on disk.

Migration is covered by `tests/shared/vault-encryption.test.ts`.

## Recovery after a lost passphrase

There is no recovery key. If the passphrase is lost:

- **OS unlock enabled and the same OS user/profile/device:** **Unlock with OS
  keystore** may still work.
- **Another machine, another OS user, or no OS entry:** the DEK cannot be
  unwrapped and the records are unrecoverable.

The only remaining path is **Reset vault**, which deletes the ciphertext and the
OS entry. Users must be told this before they enable encryption. Export a
plaintext JSON backup before enabling encryption if the records matter.

## Retention and secure delete

- Records remain until the user deletes them or resets the vault.
- `clearIdentityVault` removes `pg_identity_vault`, clears the session DEK, and
  deletes the OS-keystore entry (DPAPI blob by dropping the envelope; Keychain
  and libsecret by deleting the key ID).
- Removing encryption and disabling OS unlock also delete the OS entry.
- Chrome storage does not guarantee a physical overwrite. Deletion removes the
  extension's reference; filesystem-level remanence is outside the extension's
  control. This is stated in the privacy policy.
- An exported JSON file is outside the extension's retention control.

## Limits

- Encryption protects data at rest. While unlocked, the DEK is in session
  memory and any code running in an extension context can use it.
- A compromised browser profile, a malicious extension with storage access, or
  a compromised OS can read the DEK while the vault is unlocked.
- Idle auto-lock is implemented: the background owns one one-shot alarm and
  clears the session key when it fires. The UI flips to locked through the
  existing session-storage listeners, without a reload.
- OS keystore unlock requires the native messaging host and an unlocked OS
  keystore session. On macOS the `security` CLI receives the key as an argv
  value during the call; on Linux `secret-tool` needs a working D-Bus session.
  If the provider is unavailable, the vault falls back to the passphrase.
- The DPAPI blob is stored in the vault envelope, but it is only decryptable by
  the same Windows user/profile. Copying the envelope to another user fails.
- Keychain/libsecret entries are tied to the OS user and are not portable.
- The OS path protects the key at rest; while the vault is unlocked, the DEK is
  still in extension session memory.
- Export is plaintext. Treat exported files as sensitive.

## Downgrade to 0.5.0

Downgrading an extension profile from a current build to 0.5.0 after encryption
was enabled is **not supported and loses access to the encrypted records**.
0.5.0 expects a plaintext `IdentityVaultData` object (schema version 1) under
`pg_identity_vault` and cannot read the AES-256-GCM envelope (version 2): its
vault appears empty. The envelope itself survives a read, but the first vault
write under 0.5.0 (adding a record, a save) overwrites the stored value with
plaintext 0.5.0 data, and the encrypted records are gone.

This is a deliberate non-guarantee, not a silent data-loss path: an operator
who must downgrade removes encryption first. `removeIdentityVaultEncryption`
writes the vault back as plaintext before the downgrade, and a plaintext JSON
export serves the same purpose. No code exists to unwrap an envelope in 0.5.0,
and none will be added to a released tag.

## Tests

- `tests/shared/vault-crypto.test.ts` — round-trip, wrong passphrase, corrupted
  ciphertext, stale key, envelope validation, large base64 payloads.
- `tests/shared/vault-encryption.test.ts` — migration, lock/unlock, save while
  locked, passphrase change, encryption removal, clear, corrupted envelope.
- `tests/migration/v0.5.0-storage.test.ts` — a full 0.5.0 storage state (23-field
  settings, plaintext vault with schema version 1, feedback, conversation
  records) loads with no field loss, and the plaintext vault migrates into the
  envelope with all records, counters, and metadata preserved.
- `tests/shared/vault-os-wrap.test.ts` — enable/disable OS unlock, OS unlock,
  lost OS entry with passphrase fallback, passphrase change re-wrap, remove/clear
  deletion.
- `tests/shared/os-vault-key.test.ts` — native-messaging request/response
  handling, invalid data keys, unavailable host.
- Go tests: `oswrap_test.go` protocol validation; `oswrap_windows_test.go`
  DPAPI round-trip; `oswrap_darwin_test.go` Keychain round-trip;
  `oswrap_linux_test.go` libsecret when available.
- Real Chrome for Testing on macOS: enable OS unlock with the NMH installed,
  confirm the Keychain entry holds a 32-byte key, lock, and unlock with the OS
  keystore without the passphrase.
- Real-browser check (Chrome for Testing, built `dist/`): encrypt from the
  options page, confirm `chrome.storage.local` holds only the envelope and
  `chrome.storage.session` holds the data key, lock, confirm the session key is
  gone and the envelope remains, unlock with the right passphrase, and confirm a
  wrong passphrase does not create a session key.
