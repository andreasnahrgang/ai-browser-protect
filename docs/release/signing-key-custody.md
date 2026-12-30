<!-- doc-face: evidence -->
# Signing key custody — Company Secrets rules and policy keys

Operational custody for the Ed25519 signing keys behind `PG_RULES_SIGNING_KEY` /
`PG_RULES_PUBLIC_KEY` and `PG_POLICY_SIGNING_KEY` / `PG_POLICY_PUBLIC_KEY`.
The rules key signs Company Secrets pack and rule bytes in the `PG-SIG-1`
format described in [rule-signing.md](../security/rule-signing.md). The policy
key signs Enterprise policy bundles in the same detached format described in
[signed-policy.md](../security/signed-policy.md). Neither is the CI release
key: the extension ZIP and SBOM use keyless Sigstore
([verifying-artifacts.md](verifying-artifacts.md)), and `npm run check:keys`
enforces that release and rule signing never share a key.

## Key

| Field | Value |
|---|---|
| Generated | 2026-12-22 (`openssl genpkey -algorithm ed25519`) |
| Algorithm | Ed25519 (RFC 8032), 32-byte seed / 32-byte raw public key |
| Private key | `release/pg-rules-signing-key.pem` (PKCS#8 PEM, mode `0600`, gitignored via `.gitignore:102` `/release/`) |
| Public key | `release/pg-rules-public-key.pem` (SPKI PEM, gitignored) |
| Key ID (`PG-SIG-1` selector) | `6d3a6b9cef96244a4b8abd812727aefb` (first 16 bytes of SHA-256 over the raw public key, hex) |
| Public key (base64, raw 32 bytes) | `xjkgtCZB97WdIFz7ILx2Mhgo4bZ+MWvByhyMrwhzIGE=` |
| SHA-256 of raw public key | `6d3a6b9cef96244a4b8abd812727aefbd40d3f1e328ed1d3fbe156111bac1118` |
| SHA-256 of SPKI DER | `6eb7d0ffc15db663fad11b6bbd570a66169d8bc116b242cd97f06cb87330a8af` |
| SHA-256 of public key PEM file | `361561ffa09e129bba91c3d3e3c17c889e0ecef48dc5ec4f33d73024820a1f28` |

The private key never leaves the workstation and is never committed. Only the
public fingerprint above is recorded here.

## Using the key

Pack signing (repo signer, PKCS#8 PEM directly):

```bash
node scripts/company-secrets/sign-pack.js <pack.json> release/pg-rules-signing-key.pem
```

Rule signing in CI (`native-messaging-host/cmd/sign-rules` expects the 32-byte
seed as base64, not the PEM):

```bash
export PG_RULES_SIGNING_KEY="$(openssl pkey -in release/pg-rules-signing-key.pem -outform DER | tail -c 32 | base64)"
export PG_RULES_PUBLIC_KEY="xjkgtCZB97WdIFz7ILx2Mhgo4bZ+MWvByhyMrwhzIGE="
go run ./cmd/sign-rules -key "$PG_RULES_SIGNING_KEY" -print-key-id   # 6d3a6b9cef96244a4b8abd812727aefb
```

Deployment state: `release/pg-rules-public-key.pem` is installed as
`native-messaging-host/trusted-keys/6d3a6b9cef96244a4b8abd812727aefb.pub` for
endpoints that must trust release-signed packs (the shipped default starter
key remains unchanged), and the `PG_RULES_SIGNING_KEY` / `PG_RULES_PUBLIC_KEY`
GitHub Actions secrets are configured on
`andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets` for
`.github/workflows/build-company-secrets.yml`.

## Policy bundle key

| Field | Value |
|---|---|
| Generated | 2026-12-30 (`openssl genpkey -algorithm ed25519`) |
| Algorithm | Ed25519 (RFC 8032), 32-byte seed / 32-byte raw public key |
| Private key | `release/pg-policy-signing-key.pem` (PKCS#8 PEM, mode `0600`, gitignored via `.gitignore:102` `/release/`) |
| Public key | `release/pg-policy-public-key.pem` (SPKI PEM, gitignored) |
| Key ID (`PG-SIG-1` selector) | `8b86d88fc09b689942c089fcf5aa6a9a` (first 16 bytes of SHA-256 over the raw public key, hex) |
| Public key (base64, raw 32 bytes) | `hVEU8KNAnpkJMl93Ior6Z3i+bavL+Z86FKI5vtiaCcM=` |
| SHA-256 of raw public key | `8b86d88fc09b689942c089fcf5aa6a9a2319838606598ac377889450dde47584` |
| SHA-256 of public key PEM file | `3a5e1959f51e1aa1c88347be4ff5ff5fc16b1f92f1519ebec1bd2dcdbdef148b` |

Use the seed base64 for the admin CLI (never commit or print the seed):

```bash
export PG_POLICY_SIGNING_KEY="$(openssl pkey -in release/pg-policy-signing-key.pem -outform DER | tail -c 32 | base64)"
export PG_POLICY_PUBLIC_KEY="hVEU8KNAnpkJMl93Ior6Z3i+bavL+Z86FKI5vtiaCcM="
npm run admin -- verify-bundle <bundle-path>.json --last-counter <last-counter>
```

Deployment state: `PG_POLICY_PUBLIC_KEY` is configured as a GitHub Actions
secret on `andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets` so the
production host package embeds the key and fails closed on unsigned policy.
`PG_POLICY_SIGNING_KEY` stays offline on the custodian's workstation; policy
bundles are signed as an operator release step, not in the extension package.
The policy public key is embedded through `-X main.policyPublicKeyBase64` /
`main.policyPublicKeysBase64`; trusted policy key files live in the packaged
host build, not the Chrome Web Store ZIP.

## Proof: sign and verify one test artifact

A throwaway JSON artifact in the gitignored `release/` directory was signed with
the repo signer and verified with OpenSSL:

```bash
# 1. Sign (exit 0)
node scripts/company-secrets/sign-pack.js release/signing-smoke.json release/pg-rules-signing-key.pem
#   Signed release/signing-smoke.json
#   keyId: 6d3a6b9cef96244a4b8abd812727aefb
#   release/signing-smoke.json.sig:
#   PG-SIG-1 6d3a6b9cef96244a4b8abd812727aefb 8PpigDJW+EHAokXminuBknMKOiA7hac/oaQSslUomZ7T8Wh1L3UuWTkeEHcWw6MfqHGaHuqQrVi7DhwBVSlYBw==

# 2. Decode the base64 signature to bytes (exit 0)
node -e "const fs=require('fs');const m=fs.readFileSync('release/signing-smoke.json.sig','utf8').trim().split(' ');fs.writeFileSync('release/signing-smoke.sig.bin',Buffer.from(m[2],'base64'))"

# 3. Verify the exact artifact bytes (exit 0)
openssl pkeyutl -verify -pubin -inkey release/pg-rules-public-key.pem \
  -rawin -in release/signing-smoke.json -sigfile release/signing-smoke.sig.bin
#   Signature Verified Successfully

# Cross-check: the Go rule signer derives the same public key and key ID from the seed (exit 0)
(cd native-messaging-host && go run ./cmd/sign-rules -key "$PG_RULES_SIGNING_KEY" -print-public-key)
#   xjkgtCZB97WdIFz7ILx2Mhgo4bZ+MWvByhyMrwhzIGE=
(cd native-messaging-host && go run ./cmd/sign-rules -key "$PG_RULES_SIGNING_KEY" -print-key-id)
#   6d3a6b9cef96244a4b8abd812727aefb
```

Artifact hashes: `release/signing-smoke.json`
`b66d8f6f09ae63612be20987a558ffd1b7d91650ffe12c0e8ac32b6ec0905701`;
`release/signing-smoke.json.sig`
`af5ad1b1f0926e8e1a4561447c0e6b1d36f27c4da236e941d27bfb28b4332352`.
These are local proof files, not release artifacts.

## Rotation triggers and compromise process

Rotate when: the private key may have been exposed (compromise suspect), the
custodian changes, at the latest after 12 months, or the algorithm changes.
Rotation follows the overlapping key ring in
[rule-signing.md](../security/rule-signing.md): publish the new public key
alongside the old one (`PG_RULES_PUBLIC_KEYS` / multiple `trusted-keys/*.pub`),
re-sign all packs, then narrow trust and retire the old key.

On compromise: stop signing immediately, generate a new pair, extend the trust
ring with the new key, re-sign every pack, add the old key ID to
`trusted-keys/revoked.json`, and redeploy the trust root. There is no online
revocation check — rotation is a build-and-deploy operation. Record the retired
fingerprint in the change record.

## Solo-operation limits

One custodian, no HSM and no dual control today. The private key sits only on
the custodian's workstation under the gitignored `release/` path. Move it into
an HSM/KMS when a production signing service exists; where an offline backup is
kept (and who may access it) is an owner decision 🧭.
