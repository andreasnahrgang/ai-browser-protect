# Company Secrets pack deployment

This page is the operator view of a Company Secrets pack: how a signed artifact
reaches a tenant, how the trust root is installed, how revocation is
distributed, and which manual or CLI steps are still missing in this branch.

The contract is [ADR 0010](../adr/0010-company-secret-packs.md); authoring and
signing are covered in
[the pack lifecycle doc](../developer/company-secrets-packs.md). Nothing here
adds a network path: the host reads local files under
`%ProgramData%\PrivacyGuardrail`.

## What a tenant receives

| Artifact | Purpose |
|---|---|
| `company-secrets.json` | Tenant pack, schema v2 |
| `company-secrets.sig` (installed as `company-secrets.json.sig`) | `PG-SIG-1 <fingerprint> <base64>` over the exact pack bytes |
| `packs/active.json` | Pointer `{"pack": "<file name>"}` selecting the pack the host reads |
| `trusted-keys/<fingerprint>.pub` | Ed25519 public key that verifies the pack |
| `trusted-keys/revoked.json` | Optional revocation list (key ids and pack ids) |

The pack's `keyId` is the fingerprint of the public key, not an arbitrary name.
The pack cannot name its own trust beyond that selector: the key must already be
in the endpoint's trust root, and the verifier recomputes the fingerprint from
the key bytes.

## Lifecycle

1. **Author** the tenant pack from
   `packs/starter/company-secrets.json`. Tenant identifiers stay in the tenant
   repository, never in this one.
2. **Validate and sign** in a trusted environment:

   ```sh
   node scripts/checks/check-company-packs.js
   node scripts/company-secrets/sign-pack.js tenant-pack/company-secrets.json /secure/operator-key.pem
   ```

   The signer rewrites `keyId` to the new fingerprint and writes
   `tenant-pack/company-secrets.json.sig`.
3. **Verify before packaging** with the tenant public key:

   ```sh
   node - <<'NODE'
   const fs = require('fs');
   const crypto = require('crypto');
   const pack = fs.readFileSync('tenant-pack/company-secrets.json');
   const [header, keyId, encoded] = fs.readFileSync('tenant-pack/company-secrets.json.sig', 'utf8').trim().split(/\s+/);
   const pem = fs.readFileSync(`tenant-pack/trusted-keys/${keyId}.pub`);
   const ok = header === 'PG-SIG-1'
     && crypto.verify(null, pack, crypto.createPublicKey(pem), Buffer.from(encoded, 'base64'));
   console.log(ok ? 'signature ok' : 'signature invalid');
   NODE
   ```

4. **Package** the host with `build-intune.ps1` (see below) and add the trust
   root directory to the package contents.
5. **Install** with `install.ps1`, then place the trust root and the signed pack
   in the layout the host reads (see below).
6. **Verify on the endpoint**: the extension status must report the pack id,
   version, active rule count, and a verified signature. A failed verification
   reports a code from the table at the end of this page.
7. **Rotate or revoke** by installing a new public key or a new
   `revoked.json`, then re-signing or retiring packs.

## Packaging with `build-intune.ps1`

Current parameters: `-Version`, `-RulesPath`, `-OutputDir`, `-SkipIntunePackage`.
The script builds `CompanySecretsHost.exe`, optionally signs the rules through
`PG_RULES_SIGNING_KEY`, and stages `company-secrets.json` and its signature next
to the host. It embeds trusted keys into the binary from
`PG_RULES_PUBLIC_KEY` / `PG_RULES_PUBLIC_KEYS` and does **not** stage
`trusted-keys/`.

The required parameter is missing:

```powershell
.\build-intune.ps1 -RulesPath .\tenant-pack\company-secrets.json -TrustedKeysPath .\tenant-pack\trusted-keys
```

Until `-TrustedKeysPath` exists, stage the directory by hand:

```powershell
Copy-Item .\tenant-pack\trusted-keys -Destination .\dist\intune\CompanySecretsSyncTool_<version>\trusted-keys -Recurse
```

and add it to the `.intunewin` contents before upload.

## Installing the trust root

`install.ps1` installs the host, the manifest, `company-secrets.json`, and
`company-secrets.json.sig` into `%ProgramData%\PrivacyGuardrail`, applies the
ACL, and writes the detection registry values. It does not yet copy
`trusted-keys/`.

Manual step on each endpoint (elevated PowerShell):

```powershell
$root = Join-Path $env:ProgramData "PrivacyGuardrail"
$keys = Join-Path $root "trusted-keys"
New-Item -ItemType Directory -Path $keys -Force | Out-Null
Copy-Item .\trusted-keys\*.pub $keys -Force
if (Test-Path .\trusted-keys\revoked.json) {
    Copy-Item .\trusted-keys\revoked.json $keys -Force
}
icacls.exe $keys /inheritance:r /grant:r `
    "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-32-545:(OI)(CI)RX"
```

The result is the same ACL model `install.ps1` applies to the install directory:

| Principal | Access |
|---|---|
| `NT AUTHORITY\SYSTEM` (`S-1-5-18`) | Full control |
| `BUILTIN\Administrators` (`S-1-5-32-544`) | Full control |
| `BUILTIN\Users` (`S-1-5-32-545`) | Read + execute |

Users can run the host and read the active pack; they cannot modify the pack,
signature, trust root, or revocation list.

## Installing the signed pack

The host reads a pack from `%ProgramData%\PrivacyGuardrail\packs\`, selected by
`active.json`. If no pointer exists it falls back to the legacy flat
`company-secrets.json` that `install.ps1` writes, which is not the signed pack
path. Install the signed pair explicitly:

```powershell
$root = Join-Path $env:ProgramData "PrivacyGuardrail"
$packs = Join-Path $root "packs"
New-Item -ItemType Directory -Path $packs -Force | Out-Null
Copy-Item .\tenant-pack\company-secrets.json (Join-Path $packs "tenant-pack.json") -Force
Copy-Item .\tenant-pack\company-secrets.json.sig (Join-Path $packs "tenant-pack.json.sig") -Force
'{"pack":"tenant-pack.json"}' | Set-Content -Encoding ascii (Join-Path $packs "active.json")
icacls.exe $packs /inheritance:r /grant:r `
    "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-32-545:(OI)(CI)RX"
```

The pointer names a file inside the packs directory; a name containing a path
separator is rejected. The signature must sit next to the pack under the name
`<pack file>.sig`.

`install.ps1` copies the signature only when `${RulesPath}.sig` exists, and the
host opens `<rulesPath>.sig`. The signer writes the signature next to the pack
under that name, so the two are already in step:

```powershell
.\install.ps1 -ExtensionId <32-character-extension-id> -RulesPath .\tenant-pack\company-secrets.json
```

## Revocation distribution

`revoked.json` is a local, administrator-owned file beside the public keys:

```json
{ "keyIds": ["<retired-fingerprint>"], "packIds": ["tenant-pack-v1"] }
```

- A missing file means nothing is revoked.
- A malformed file fails closed.
- Revoking a key id rejects every pack signed by it. Revoking a pack id rejects
  that pack even when its signature verifies.
- Distribute the file with Intune file replacement or by copying it to
  `%ProgramData%\PrivacyGuardrail\trusted-keys\revoked.json`. There is no remote
  revocation endpoint; a stale file is a deployment risk the operator owns.

## Failure states

| Code | Meaning | Operator action |
|---|---|---|
| `PACK_SIGNATURE_MISSING` | v2 pack has no `.sig` | Redeploy the signature |
| `PACK_SIGNATURE_INVALID` | Bad format, key id mismatch, or bytes changed | Re-sign the exact deployed bytes; do not edit the pack in place |
| `PACK_KEY_UNKNOWN` | `keyId` has no trusted key | Install `<fingerprint>.pub` in the trust root |
| `PACK_REVOKED` | Key id or pack id is in `revoked.json` | Deploy a pack signed by a non-revoked key |
| `PACK_UNSUPPORTED` | Schema version is not 2, or legacy v1 shape | Migrate the pack to schema v2 and sign it |
| `PACK_FEATURE_UNSUPPORTED` | A rule sets reserved `context` or `allowlist` | Remove the field until the matcher enforces it |
| `PACK_MALFORMED` | Bad JSON, schema violation, or limit breach | Re-run the checker and fix the reported rule |

## Manual or CLI steps still missing

These are not implemented in this branch. The artifacts, schema, checker, and
documentation are ready; the host packaging workstream owns the wiring.

1. **`install.ps1` trust-root copy.** It must copy packaged `.pub` files into
   `%ProgramData%\PrivacyGuardrail\trusted-keys\`, validate the Ed25519 SPKI
   shape first, preserve an existing key with the same filename, and never
   delete administrator-added keys.
2. **`build-intune.ps1 -TrustedKeysPath`.** It must stage the trust root and
   `revoked.json` into the package and fail the build when a pack's `keyId` has
   no key in that directory.
3. **Signature filename alignment.** Resolved: the signer writes the signature
   next to the pack under the name the host opens, `<packPath>.sig`.
4. **Host-side standalone verification CLI.** The host verifies a pack when it
   loads it and the Go tests cover the shipped starter pair, but there is no
   `-verify` flag an operator can run against a staged package. Pre-deployment
   verification is the Node checker plus the snippet above.
5. **Revocation tooling.** Adding a key id or pack id is a manual JSON edit.
   There is no command that validates and distributes `revoked.json`.
6. **Installer staging for packs.** `install.ps1` writes the flat legacy
   `company-secrets.json` and does not create `packs\` or `active.json`; the
   pointer layout above is a manual step. There is no rollback command either:
   change the pointer to the previous signed pack file, or reinstall the
   previous pair.
7. **Endpoint lifecycle test.** The Windows VM procedure (tamper, failed
   upgrade, revocation, uninstall) still has to be run and recorded as release
   evidence once the installer wiring exists.
