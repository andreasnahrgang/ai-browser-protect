# Company Secrets native host deployment

This page covers the Windows/Intune deployment path for the Company Secrets
native messaging host: package contents, ACLs, versioned pack storage, upgrade
and rollback, Intune detection, and the lifecycle test procedure an operator
runs on a Windows VM before rollout.

The extension never fetches a pack or key over the network. The host reads
local files and returns rules to the extension; the trust root and the active
pack live under `%ProgramData%\PrivacyGuardrail`.

## Package contents

`build-intune.ps1` stages:

| File | Purpose |
|------|---------|
| `CompanySecretsHost.exe` | Native messaging host |
| `com.privacyguardrail.secrets.json` | Manifest template with `<EXTENSION_ID>` and `%ProgramData%` placeholders |
| `company-secrets.json` + `.sig` | Selected pack (starter by default) and detached Ed25519 signature |
| `starter/` | Starter pack reference and signature |
| `company-secrets.schema.json` | Pack JSON schema |
| `trusted-keys/` | Trusted public key(s) and optional `revoked.json` |
| `install.ps1`, `uninstall.ps1`, `detection.ps1` | Lifecycle scripts |
| `checksums.txt` | SHA-256 of every other staged file |

The build runs `CompanySecretsHost.exe -verify` against the staged pack before
wrapping, so a package whose signature does not verify fails the build instead
of the endpoint.

## Install (Intune or elevated PowerShell)

```powershell
.\install.ps1 -ExtensionId <32-character-chrome-extension-id>
```

Intune Win32 app:

- **Install command:** `powershell.exe -NoProfile -ExecutionPolicy Bypass -File install.ps1 -ExtensionId <id>`
- **Uninstall command:** `powershell.exe -NoProfile -ExecutionPolicy Bypass -File uninstall.ps1`
- **Install behavior:** System
- **Return codes:** `0` success, `1` failure. A failure before the pointer
  moves (checksum, identity, key, or host verification) leaves the previous
  active pack in place.

The installer fails when:

- the extension ID is not 32 characters from `a`–`p`;
- a checksum in `checksums.txt` does not match;
- a v2 pack has no `.sig`, its `keyId` has no trusted key, or the host's
  `-verify` rejects the staged bytes (including revocation);
- a pack id or version is not in the contract's charset.

## Layout and ACL model

```
%ProgramData%\PrivacyGuardrail\
  CompanySecretsHost.exe
  com.privacyguardrail.secrets.json
  trusted-keys\
    privacy-guardrail-default.pub
    revoked.json                  (optional, administrator-owned)
  packs\
    current.json                  { "packId": "...", "version": "..." }
    <packId>\<version>\
      company-secrets.json
      company-secrets.sig
  company-secrets.json            legacy flat layout only
```

The installer removes inherited permissions and grants:

| Principal | Access |
|-----------|--------|
| `NT AUTHORITY\SYSTEM` (`S-1-5-18`) | Full control |
| `BUILTIN\Administrators` (`S-1-5-32-544`) | Full control |
| `BUILTIN\Users` (`S-1-5-32-545`) | Read + execute |

Users can launch the host and read the active pack; they cannot modify the
pack, signature, pointer, trust root, or revocation list. The ACLs are applied
with language-neutral SIDs through `icacls /inheritance:r ... /T`, so German or
other localized Windows installs behave the same.

## Upgrade

1. Package the new version with a higher `packVersion` in the pack JSON.
2. Run the install command.

The installer copies the pack to `packs\<packId>\<version>\`, asks the host to
verify it, and only then rewrites `current.json` through a temp-file rename.
If verification fails, the pointer is untouched and the previous version stays
active. Same-version reinstall replaces the staged files, so a corrupted
version directory can be repaired by reinstalling it.

## Rollback

Any version still present under `packs\<packId>\` can be reactivated:

```powershell
.\install.ps1 -RollbackPackId tenant-pack -RollbackVersion 1.2.2
```

Rollback verifies the target with the host before rewriting `current.json` and
the detection registry. The staged pack must declare schema v2, and its
`packId`/`packVersion` must match the directory named on the command line.
Rollback does not need the original package.

## Intune detection rule

Use a custom detection script (`detection.ps1`) rather than a file-existence
rule. It returns `0` only when:

- the detection registry values exist and match the active pack;
- `current.json` (or the legacy flat file) resolves to a readable pack;
- a v2 pack's version matches its pointer directory;
- the detached signature is base64 for exactly 64 bytes, its `keyId` has a
  trusted public key, and the registry records `verified`;
- a legacy flat pack is only detected while the registry records
  `unsigned-legacy`;
- the host itself re-runs Ed25519 verification of a v2 pack (`-verify`)
  successfully.

Registry values written by the installer:

```
HKLM\SOFTWARE\Policies\PrivacyGuardrail
  CompanySecretsVersion        e.g. 1.2.3 (or 0.0.0 for legacy)
  CompanySecretsPath           resolved active pack path
  CompanySecretsSignatureState verified | unsigned-legacy
  NativeMessagingHostPath      full path to CompanySecretsHost.exe
```

Detection output begins with `DETECTED:` or `NOT_DETECTED:` and a reason, which
is useful in the Intune agent log. The script is intentionally read-only.

## Host error codes

The extension branches on these codes; they are stable.

| Code | Meaning |
|------|---------|
| `PACK_MISSING` | Active pack (or pointer target) does not exist |
| `PACK_MALFORMED` | Unreadable JSON, limit violation, bad pointer, bad revocation list |
| `PACK_UNSUPPORTED` | Schema version other than 2, or the extension is older than the pack's `minExtensionVersion` (reported by the extension, not the host) |
| `PACK_SIGNATURE_MISSING` | v2 pack has no `.sig` |
| `PACK_SIGNATURE_INVALID` | Signature is not Ed25519 or does not match the bytes |
| `PACK_KEY_UNKNOWN` | `keyId` has no trusted public key |
| `PACK_KEY_MALFORMED` | Trusted key is not a readable Ed25519 PKIX key |
| `PACK_REVOKED` | Pack id or key id is in `revoked.json` |

## Lifecycle test procedure (Windows VM)

Run these on a clean Windows 10/11 VM with Chrome (or Edge) and an enrolled
extension ID. Record the results in the release evidence.

1. **Install**
   - Run `install.ps1 -ExtensionId <id>` as SYSTEM/Administrator.
   - Expect exit `0`, `packs\current.json` pointing at the packaged version,
     and the extension's options card showing the pack version and rule count.
2. **Non-admin write denial**
   - As a standard user, try
     `Set-Content "$env:ProgramData\PrivacyGuardrail\packs\current.json" x`.
   - Expect access denied; the user can still read the active pack.
3. **Tampered pack rejected**
   - As an administrator, append a byte to the active
     `company-secrets.json`.
   - Run `detection.ps1`: expect exit `1` with a signature/verification reason.
   - Open the extension options page: expect `signature invalid` or
     `pack rejected`, never a silently empty healthy state.
4. **Failed upgrade preserves the previous pack**
   - Stage a higher version whose `.sig` does not match.
   - Run the install command: expect exit `1`.
   - Confirm `current.json` still names the previous version and detection
     still returns `0`.
5. **Rollback**
   - Run `install.ps1 -RollbackPackId <id> -RollbackVersion <previous>`.
   - Expect exit `0`, the pointer and registry on the previous version, and the
     extension reporting that version after its next sync.
6. **Uninstall**
   - Run `uninstall.ps1`.
   - Expect exit `0`, both native-messaging registry keys gone, the detection
     key gone, `%ProgramData%\PrivacyGuardrail` gone, and `detection.ps1`
     returning `1`.

The versioned-pointer resolver, malformed-pointer rejection, failed-upgrade
preservation, tampered-pack rejection, and revocations are covered by
`go test ./...`. ACL enforcement and Intune registration require a Windows VM
and are verified by this procedure.
