# Trusted keys

The native host verifies the detached signature of every v2 Company Secrets pack
against a public key in this directory. Installed as
`%ProgramData%\PrivacyGuardrail\trusted-keys\`, it is the primary and only trust
root for packs. A pack cannot declare its own trust, and no key is fetched over
the network.

## Contract

- **One key per file:** `<fingerprint>.pub`, PEM-encoded SubjectPublicKeyInfo
  (PKIX, `-----BEGIN PUBLIC KEY-----`). Only Ed25519 keys are accepted; RSA and
  EC keys are rejected.
- **The file name equals the pack's `keyId`.** The key id is the fingerprint of
  the public key: the first 16 bytes of SHA-256 over the raw 32-byte Ed25519 key,
  lowercase hex, exactly 32 characters (see `rules.KeyID` in
  `native-messaging-host/rules/signature.go`). A name such as `fixture-1` is not
  a key id.
- **The default key** ships under its fingerprint name,
  `8c5693fbc5e36679624d2c36c5e5a559.pub` (verify with
  `crypto.createHash('sha256')` over the raw key before replacing it). Its
  private key is **not** in the repository; release custody is documented in
  [the pack lifecycle doc](../../docs/developer/company-secrets-packs.md).
  The release rules key `6d3a6b9cef96244a4b8abd812727aefb.pub` is also present
  for packs and flat rules signed by the release custodian; its private key is
  not in the repository either — see
  [signing-key-custody.md](../../docs/release/signing-key-custody.md).
- **`revoked.json`** is optional. A missing file means nothing is revoked. Its
  shape is `{"keyIds": [], "packIds": []}`. A malformed file fails closed rather
  than being ignored.

## Install and upgrade

`install.ps1` copies the packaged keys into
`%ProgramData%\PrivacyGuardrail\trusted-keys\`, validates the Ed25519 SPKI shape
before copying, and preserves an existing key with the same filename so an
administrator can pin a replacement. Keys an administrator added under other
names are never deleted. The revocation list is installed only when no local
list exists. `build-intune.ps1` needs a `-TrustedKeysPath` parameter to select
the directory that is staged into the package. The host rejects a `.pub` file
whose name is not the key's fingerprint, so a renamed key cannot be used.

**Implementation status:** the trust-root directory, default key, revocation
list, and `install.ps1` / `build-intune.ps1` wiring are present. On a signed
build (`build-intune.ps1 -RequireSigned`), the packaging job requires
`-TrustedKeysPath`, embeds the configured public keys, and fails closed when
the required keys are missing. See
[the deployment doc](../../docs/release/company-secrets-deployment.md) for
operator commands.

## Rotation and revocation

1. Generate a new Ed25519 key pair in a trusted environment. Keep the private
   key off the endpoint and out of version control.
2. Add the public key as `<fingerprint>.pub` here (or directly in the endpoint's
   trust root).
3. Sign packs with the new key; the signer writes the new fingerprint into each
   pack's `keyId`.
4. Keep the old public key until every pack signed with it is retired, then
   remove it or revoke it.
5. To revoke, add the retired key id or a specific pack id to `revoked.json` on
   the endpoint. A revoked key cannot verify new packs; a revoked pack id is
   rejected even if its signature is valid.

A pack signed by an unknown key, a tampered pack, or a pack whose signature is
missing is rejected with `PACK_KEY_UNKNOWN`, `PACK_SIGNATURE_INVALID`, or
`PACK_SIGNATURE_MISSING`. A revoked key id or pack id is rejected with
`PACK_REVOKED`.
