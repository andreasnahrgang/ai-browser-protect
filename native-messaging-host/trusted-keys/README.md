# Trusted keys

The host verifies every v2 pack against a detached Ed25519 signature. The
public key that may verify a pack is named by the pack's `keyId`:
`<keyId>.pub` in this directory.

## Contract

- One key per file: `<keyId>.pub`, PEM-encoded SubjectPublicKeyInfo (PKIX).
  The key must be Ed25519; RSA and EC keys are rejected.
- `keyId` is the filename without `.pub` and must match the pack's `keyId`.
  It is 1–64 characters from `[A-Za-z0-9._-]`.
- The default key shipped with this repository is
  `privacy-guardrail-default.pub`. The matching private key is **not** in the
  repository; release custody is documented in
  `docs/developer/company-secrets-packs.md`.
- `revoked.json` is optional. A missing file means nothing is revoked. Its
  shape is `{"keyIds": ["..."], "packIds": ["..."]}`. A malformed file fails
  closed rather than being ignored.

## Install and upgrade

`install.ps1` copies packaged keys into
`%ProgramData%\PrivacyGuardrail\trusted-keys\`. It validates the Ed25519 SPKI
shape first. Existing keys with the same filename are preserved, so an
administrator can pin a replacement; keys an administrator added under other
names are never deleted. The revocation list is installed only when none exists
locally.

## Rotation and revocation

1. Generate a new Ed25519 key pair somewhere trusted. Keep the private key off
   the endpoint and out of version control.
2. Add the public key as `<new-keyId>.pub` in this directory (or directly on
   the endpoint).
3. Sign tenant packs with the new key and set their `keyId` accordingly.
4. Keep the old public key while old packs are still in use.
5. To revoke, add the retired `keyId` or a specific `packId` to
   `revoked.json` on the endpoint. The next sync clears the active rules for a
   revoked pack instead of serving it.

A pack signed by an unknown key, a tampered pack, or a pack whose signature is
missing is rejected. The host keeps the last known good pack and reports a
structured error code (`PACK_KEY_UNKNOWN`, `PACK_SIGNATURE_INVALID`,
`PACK_SIGNATURE_MISSING`, `PACK_REVOKED`).
