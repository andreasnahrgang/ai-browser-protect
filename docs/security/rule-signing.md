<!-- doc-face: evidence -->
# Company rule signing and key rotation

Company rules decide what a tenant treats as sensitive. A local attacker who can
replace the rules file could silence detections or create false positives. The
native host therefore verifies a detached Ed25519 signature over the exact file
bytes before it returns any rule.

This page covers the signature format, the trusted key ring, and the rotation
runbook.

## Trust model

- The public keys are compiled into the host binary. They are not read from
  the rules directory, the registry, or the extension.
- The private seed never leaves the signing environment. It is supplied through
  `PG_RULES_SIGNING_KEY` or `-key`.
- A build without a public key is a development build. It accepts unsigned
  rules and reports `signatureRequired: false`. Production packages must embed
  at least one key.
- A missing, malformed, unknown-key, or invalid signature rejects the whole
  file. The host returns an error; the extension falls back to the last known
  good bundle, as described in `docs/security/company-rule-bundles.md`.
- The signature covers the file bytes, so there is no canonicalization step
  that could disagree between signer and verifier.

## Signature formats

The current format is key-aware:

```
PG-SIG-1 <keyId> <base64 Ed25519 signature>
```

`keyId` is the first 16 bytes of SHA-256(public key), hex encoded (32
characters). It is a fingerprint, not a secret. The host selects exactly that
trusted key and rejects the file if the ID is unknown. This makes rotation
deterministic: a signature names the key that must verify it.

The legacy format is a bare base64 signature. It carries no key ID, so the host
verifies it against every trusted key in a stable order. It stays accepted
during migration, but new signatures should use `PG-SIG-1`.

Hosts built before the key-aware format only accept the legacy bytes. Deploy
the key-aware host first, then switch the signer; `-legacy` keeps the old output
while a fleet is being updated.

The response includes `rulesKeyId` next to `signatureValid` and
`signatureRequired`, so an administrator can audit which key signed the active
rules.

## Trusted key ring

The host supports one or more public keys:

| Build input | Meaning |
|---|---|
| `rulesPublicKeyBase64` | Legacy single key (`PG_RULES_PUBLIC_KEY`) |
| `rulesPublicKeysBase64` | Comma-separated key ring (`PG_RULES_PUBLIC_KEYS`) |

Both can be combined; duplicate keys collapse to one entry. If any supplied key
is malformed, the host fails closed rather than ignoring it.

Build examples:

```powershell
# one key
$env:PG_RULES_PUBLIC_KEY = "<base64 public key>"
./build-intune.ps1 -Version 1.2.0

# rotation overlap
$env:PG_RULES_PUBLIC_KEYS = "<old base64>,<new base64>"
./build-intune.ps1 -Version 1.2.0
```

```bash
go build -ldflags "-X main.rulesPublicKeysBase64=<old>,<new>" .
```

## Rotation runbook

Generate the new key pair offline and keep the old private key available until
the last step. The order matters: the fleet must trust the new key before any
rule is signed with it, and the old key must stay trusted until every rule file
has been re-signed.

1. **Prepare.** Generate the new Ed25519 key pair. Record the new key ID:
   `go run ./cmd/sign-rules -key <seed> -print-key-id`.
2. **Widen trust.** Build and deploy a host with both keys:
   `PG_RULES_PUBLIC_KEYS=<old>,<new>`. Existing rules signed with the old key
   keep working. Verify `rulesKeyId` in `GET_RULES` for a sample endpoint.
3. **Re-sign rules.** Sign the bundle with the new key:
   `go run ./cmd/sign-rules -in company-secrets.json`. The default output is
   `PG-SIG-1 <newKeyId> <signature>`. Deploy the rules and signature together.
   Verify that `rulesKeyId` now reports the new key ID.
4. **Narrow trust.** Once all deployments use the new signature, rebuild and
   deploy the host with `<new>` only. Old signatures are now rejected with
   `unknown key id`.
5. **Retire.** Destroy the old private seed according to the key-management
   policy. Keep the old public key fingerprint in the change record.

If a step fails, do not remove the old key. A host that trusts both keys is
safe; a host that trusts only a key that has not signed the active rules is not.

## Signing commands

```powershell
# print the public key and its fingerprint
go run ./cmd/sign-rules -key $env:PG_RULES_SIGNING_KEY -print-public-key
go run ./cmd/sign-rules -key $env:PG_RULES_SIGNING_KEY -print-key-id

# sign with the current key-aware format (default)
go run ./cmd/sign-rules -in company-secrets.json

# sign the legacy bare-base64 format during migration
go run ./cmd/sign-rules -in company-secrets.json -legacy
```

`-out` overrides the signature path; the default is `<in>.sig`.

## Failure behavior

| Condition | Result |
|---|---|
| No public key in the build | Unsigned rules accepted; `signatureRequired: false` |
| Key configured, signature file missing | Error: `signature required but missing` |
| Malformed header or base64 | Error; whole file rejected |
| Unknown `keyId` | Error: `unknown key id`; no fallback to another key |
| Signature does not verify | Error: `signature is invalid` |
| Valid signature | `signatureValid: true`, `rulesKeyId: <id>` |

## Limits

- **No revocation list or online check.** Rotation is a build-and-deploy
  operation. There is no OCSP or CRL.
- **One signature per file.** During overlap, either trusted key may sign. There
  is no threshold or multi-signature requirement.
- **A compromised signing key is an incident.** Rotate immediately with the
  runbook; the ACL and bundle validation do not compensate for a valid
  signature by an attacker.
- **The signing key stays outside the repository.** CI release builds consume it
  from a secret; local builds without it produce development hosts.
- **The extension trusts the host result.** Signature verification happens in
  the native host, not in the browser. A compromised host binary is outside this
  control; the host itself is covered by release signing and the ProgramData ACL
  (`docs/security/least-privilege.md`).

## Tests

- `native-messaging-host/rules/signature_test.go` — key ID stability and length,
  key-aware and legacy parsing, malformed headers, short signatures.
- `native-messaging-host/rules_test.go` — valid key-aware signature, rotation
  overlap, retired key rejection, unknown key ID, legacy signature against a key
  ring, tampered file, malformed key ring, `rulesKeyId` in `GET_RULES`.
- `native-messaging-host/cmd/sign-rules/main_test.go` — key-aware and legacy
  output, key ID printing, missing key.
