<!-- doc-face: evidence -->
# Vault encryption: AES-256-GCM with an OS-wrapped data key and passphrase fallback

- **Status:** Accepted — 2026-11-26
- **Accepted with:** Two-stage rollout: AES-256-GCM envelope with passphrase fallback first; OS-wrapped key via the NMH second.
- **Date:** 2026-11-26
- **Feature:** E1, E2, E3, E4
- **Supersedes:** none

## Context

`src/shared/identity-vault.ts` stores the mapping from placeholders to original PII in plaintext in
`chrome.storage.local` under `pg_identity_vault`. The documentation claims OS-level encryption
(DPAPI/Keychain), which the extension does not implement.

Chrome extensions cannot call DPAPI or Keychain directly. Options:

1. **Passphrase-derived key** (PBKDF2/Argon2) held only in memory.
2. **OS keystore via the native messaging host** — the NMH wraps/unwraps a data key.
3. **Hybrid:** a random data key encrypted with an OS-wrapped key, with a passphrase fallback.

## Decision (proposed)

- Encrypt the vault with **AES-256-GCM**.
- Generate a random 256-bit data key per profile.
- Wrap the data key with an OS-protected key through the NMH (DPAPI on Windows, Keychain on macOS,
  libsecret on Linux).
- Offer a **passphrase fallback** for browser-only or air-gapped installs where no NMH exists.
- Store an envelope: `{ version, keyId, iv, ciphertext, tag }`.
- Auto-lock after a configurable idle period; explicit lock/unlock in the UI.
- Migrate the existing plaintext vault on first unlock; keep a rollback copy until migration is
  verified.

## Considered options

**Passphrase only.** Rejected as default: every user must invent and remember a secret, which drives
support load and password reuse.

**OS keystore only.** Rejected: breaks browser-only installs and adds a hard NMH dependency for a
core privacy feature.

**Leave storage to the OS/browser.** Rejected: `chrome.storage.local` is not encrypted at rest by
the extension, and the current documentation claim would remain false.

## Consequences

- Losing the key means losing the vault; recovery must be documented and tested.
- Key rotation needs a versioned envelope and a migration path.
- The privacy policy must describe what is encrypted, where keys live, and what is not protected.
- Tests must cover migration, wrong key, corrupted ciphertext, lock/unlock, and rotation.

## Implementation note (2026-11-26)

Stage 1 landed in #23: AES-256-GCM envelope, random data key wrapped with a
PBKDF2-SHA-256 passphrase key, session-only data-key storage, manual
lock/unlock, passphrase change, encryption removal, migration, and the
privacy/DPIA documentation. Idle auto-lock and OS keystore wrapping landed in
#185: DPAPI on Windows, Keychain on macOS, libsecret on Linux, with the
passphrase as a fallback. "OS-level encryption" now describes the optional OS
unlock path accurately; it is not a claim about every stored field.
