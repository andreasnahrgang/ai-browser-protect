# Company Secrets pack deployment

This page is the operator view of a Company Secrets pack: how a signed artifact
reaches a tenant, how the trust root is installed, how revocation is
distributed, and which steps remain manual.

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

## Baseline concept rules (inline policy)

The Company Secrets baseline is a managed-policy selector, not a pack:
`companySecrets.baseline` is `none`, `core10` (default), or `extended20`. The
filter applies only to rules whose id starts with `cs-`; identifier rules such
as `project-code` and customer rules without that prefix are always kept.
Filtering happens at apply time, so the cache keeps the full set and a baseline
change re-applies the cached rules without a new sync.

The 20 concept rules ship as inline managed-policy examples under
`examples/company-secrets/` (`concepts-core10.rules.json`,
`concepts-extended20.rules.json`, `corpus.json`). There is no signed concept
pack yet: it needs release engineering's offline signing key, a pack version
bump, and a CI gate decision. The signed starter pack is unchanged at exactly
10 identifier rules.

Operators set the baseline through managed policy; the options page selector is
locked while the policy is active. Without managed policy, the demo selector
stores the choice in `chrome.storage.sync` under `companySecretsConfig`, and the
background re-applies the cached rules on that change. Open points are tracked
in [the baseline review](company-secrets-baseline-review.md).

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

Current parameters: `-Version`, `-RulesPath`, `-OutputDir`, `-TrustedKeysPath`,
`-SkipIntunePackage`. The script builds `CompanySecretsHost.exe`, optionally
signs the rules through `PG_RULES_SIGNING_KEY`, stages `company-secrets.json`
and its signature next to the host, and stages the trust root directory into
the package. It embeds trusted keys into the binary from
`PG_RULES_PUBLIC_KEY` / `PG_RULES_PUBLIC_KEYS`.

When `-RulesPath` is a signed pack, the build fails unless the trust root holds
the pack's verifying key, so a package can never carry a pack the installed
host would reject with `PACK_KEY_UNKNOWN`:

```powershell
.\build-intune.ps1 -RulesPath .\tenant-pack\company-secrets.json -TrustedKeysPath .\tenant-pack\trusted-keys
```

The package also ships `install-pack.ps1` for later pack rotation and rollback.

## MSI deployment (SCCM and GPO)

`build-msi.ps1` packages the same signed staging into an MSI for
deployment systems that install software directly:

```powershell
./build-msi.ps1 -Version 1.1.0 -StagingDir .\dist\intune\CompanySecretsSyncTool_1.1.0 `
  [-ExtensionId kbjpjdaankeccmhcpkcleimcmhlahhlk] [-CwsExtensionId <CWS_ITEM_ID>]
```

The MSI mirrors `install.ps1` for the standard case: files under
`%ProgramData%\PrivacyGuardrail`, the packs staging with the `active.json`
pointer, the trust root, all eight native-messaging registry keys, the
`Policies\PrivacyGuardrail` detection values, and the least-privilege ACL
model. Silent install, upgrade, and uninstall:

```powershell
msiexec /i PrivacyGuardrailHost_1.1.0.msi /qn /norestart
msiexec /x PrivacyGuardrailHost_1.1.0.msi /qn /norestart
```

Scope limits, deliberate: the NMH manifest is baked at build time with the
legacy keyed local/development extension id as its default
(`kbjpjdaankeccmhcpkcleimcmhlahhlk`, retained for backward compatibility), an
optional Chrome Web Store item id (`-CwsExtensionId` or `PG_CWS_EXTENSION_ID`)
and the standard ProgramData path, so deployments that need a custom extension
id at install time or `-RulesServiceAccount` grants use the intunewin path. The
current Enterprise manifest is keyless (`manifest.enterprise.json` has no
`key`), so a CWS-installed copy gets the store-assigned item ID (existing draft
`ebpchenpepepljlgohbjljiiaddmhkbm`) and an unpacked keyless build gets a
path-derived ID; pass the store-assigned ID to `build-msi.ps1` or `install.ps1`
after upload before relying on native-messaging features from a CWS-installed
copy. The build requires a
signed schema v2 pack whose keyId has a staged trusted key — it fails
closed exactly like `build-intune.ps1`. Windows Installer removes only what
it installed: trusted keys an administrator added by hand survive an
uninstall. Directory ACLs use the MSI 5.0 native `PermissionEx` with an SDDL
string (`BA`/`SY`/`BU` aliases are language-independent); the WiX
`util:PermissionEx` with a SID in `User` is avoided because it resolves
account names at install time and fails with `0x80070534`. The build pins
WiX 6.x on purpose: WiX 7 requires accepting the Open Source Maintenance Fee
EULA, a licensing decision this project has not made. The CI verify job
exercises the silent install, same-version reinstall, and uninstall
(`test-msi.ps1`); MSIX is a separate decision that waits for MSI field
experience, because the MSIX AppContainer would re-negotiate the
ProgramData ACL model and the native-messaging path conventions.

## Installing the trust root

`install.ps1` installs the host, the manifest, `company-secrets.json`, and
`company-secrets.json.sig` into `%ProgramData%\PrivacyGuardrail`, applies the
ACL, writes the detection registry values, and installs the packaged trust
root: every `.pub` file is shape-checked (an Ed25519 SubjectPublicKeyInfo)
before it is copied, a key already present is kept, `revoked.json` is replaced
when the package carries one, and keys an administrator added by hand are
never removed.

Manual repair, for a package built before the trust root travelled with it
(elevated PowerShell):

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
`company-secrets.json` that `install.ps1` writes.

`install.ps1` stages the pack automatically when `-RulesPath` is a signed pack
(a file with `packId`, `keyId`, and a `.sig` next to it): the flat copy remains
the legacy fallback, and `packs\active.json` points at the pack.

For later rotations and rollback there is `install-pack.ps1`:

```powershell
.\install-pack.ps1 -PackPath .\tenant-pack\company-secrets.json
```

It copies the pair into `packs\`, writes the pointer, and applies the same ACL
model as the trust root. Rollback is the same command with the previous pack
file; removing `packs\active.json` returns the host to the flat legacy file.
The pointer names a file inside the packs directory; a name containing a path
separator is rejected. The signature must sit next to the pack under the name
`<pack file>.sig`. The pack's bytes are not re-verified here (Windows
PowerShell has no Ed25519); the host verifies them when it loads the pack.

`install.ps1` copies the signature only when `${RulesPath}.sig` exists, and the
host opens `<rulesPath>.sig`. The signer writes the signature next to the pack
under that name, so the two are already in step:

```powershell
.\install.ps1 -ExtensionId kbjpjdaankeccmhcpkcleimcmhlahhlk -RulesPath .\tenant-pack\company-secrets.json
```

(`-ExtensionId` here is the legacy keyed local/development ID kept as the
reference default; for a keyless Enterprise copy, pass the store-assigned CWS
item ID as `-CwsExtensionId` or the unpacked build's path-derived ID.)

For a Chrome Web Store-installed Enterprise copy, pass the store-assigned item
ID with `-CwsExtensionId <CWS_ITEM_ID>` or set `PG_CWS_EXTENSION_ID`; the
installer appends `chrome-extension://<CWS_ITEM_ID>/` to `allowed_origins` in
addition to the legacy keyed local/development origin
`kbjpjdaankeccmhcpkcleimcmhlahhlk` retained for backward compatibility. If
the item ID is not known at install time, add that origin to the installed
`%ProgramData%\PrivacyGuardrail\com.privacyguardrail.secrets.json` and
reinstall/repackage the host before relying on native-messaging features.

## Rollback in under one hour

The endpoint-side rollback is one pointer swap: `install-pack.ps1` with the
previous pack file. The CI integration test times it (it runs in seconds)
and asserts the one-hour budget. The full rollback time is distribution,
not the endpoint:

1. **Stop the bleeding (minutes).** Publish `killSwitch: true` through the
   managed-policy channel; the extension locks, the matcher clears, and a
   critical audit event records it. The switch is documented in
   [the kill switch doc](../security/kill-switch.md).
2. **Keep the previous pack (operator duty).** Retain the last pack file
   and its signature per tenant in the package share; a rollback deploys
   exactly those bytes, never a re-authored file.
3. **Roll back per ring.** Republish the previous pack through the same
   Intune assignment the broken ring used. The endpoint command is
   `install-pack.ps1` with the previous pack; the pack card must show the
   old pack id, version, and a verified signature.
4. **Verify.** The fleet status reader (`mdm/Get-PrivacyGuardrailStatus.ps1
   -FailOnStale`) reports rulesKeyId, sync state, and signature validity per
   device; the tamper drill in the rollout checklist rehearses the failure
   path.

The one-hour budget is therefore a distribution commitment: keep the
previous pack on the share, configure the ring's check-in interval so a
required assignment reaches it within the hour, and rehearse the pointer
swap once per tenant before an incident has to rely on it. Removing
`packs\active.json` entirely falls back to the flat legacy rules file —
the last resort when even the previous pack is untrusted.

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

## Two-track Intune deployment

The Chrome extension and the native messaging host deploy through **two
separate Intune entries**. Uploading only the `.intunewin` gives
endpoints a host that no extension contacts.

**Track 1 — Native messaging host (Win32 App):** upload the
`CompanySecretsSyncTool_<version>.intunewin` built with `build-intune.ps1`
(see `native-messaging-host/README.md`) from the GitHub release. The
detection script reports the app as installed when the host, the rules
file, and the registry keys exist. This installs `CompanySecretsHost.exe` under
`%ProgramData%\PrivacyGuardrail\` and registers the Chrome native
messaging manifest.

**Track 2 — Chrome extension force-install (Registry/ADMX Policy):** the
Enterprise extension itself must be force-installed via Chrome Enterprise
policy, not via the Win32 app. Use the extension ID assigned to the deployed
copy — the store-assigned CWS item ID for a store install (existing draft
`ebpchenpepepljlgohbjljiiaddmhkbm`) or the legacy keyed ID
`kbjpjdaankeccmhcpkcleimcmhlahhlk` only for older keyed builds. Create a second
Intune entry (Registry or ADMX) that writes:

```text
HKLM\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist
Value: <EXTENSION_ID>;https://clients2.google.com/service/update2/crx
```

Without Track 2, the extension never reaches the managed devices and the
native messaging host sits idle.

## Offline (air-gap) bundle

For tenants whose endpoints cannot reach the Chrome Web Store path or whose
installation must be verifiable offline, `scripts/package-offline-bundle.js`
assembles one folder from an already-built staging directory:

```bash
npm run package:offline-bundle -- \
  --out <output-dir> \
  --nmh-dir native-messaging-host/dist/intune/CompanySecretsSyncTool_<version> \
  --extension-zip <reviewed-extension-build.zip> \
  --version <version> \
  --mdm-dir native-messaging-host/mdm
```

The bundle contains `host/` (installer scripts, host binary, signed pack,
signature, trust root, MDM status reader), `extension/` (the reviewed build
ZIP including the packaged detection model), a generated
`README-offline-install.md`, and `SHA256SUMS` over every file — the ZIP
checksum thereby also proves model integrity. The assembler fails closed like
`build-intune.ps1`: no bundle ships an unsigned pack, a non-v2 pack, or a pack
whose `keyId` has no staged trusted key. It verifies presence and pairing, not
the cryptography; the host verifies the signature when it loads the pack.

The `Build Company Secrets` workflow can assemble the same bundle on dispatch:
run it with a version and an `extension_zip_url`, and the job uploads the
`OfflineBundle-<version>` artifact next to the `.intunewin`.

The extension normally arrives through the force-install policy above. In a
network-isolated environment, use your Chrome update proxy or the self-hosted
CRX path; the bundled ZIP is the reviewed build artifact for offline
inspection, not a CRX.

## Staged rollout rings

Rings are Intune assignment configuration, not code: each ring is an
assignment of the same Win32 app to a device group, with a dwell time and an
exit gate. The model a rollout follows:

| Ring | Devices | Intune assignment | Dwell | Exit criteria |
|---|---|---|---|---|
| Pilot | 1–5, IT and security volunteers | required | 24–48 h | pack card shows the pack id, version, and a verified signature on every device; kill-switch and tamper drills run once; fleet status reader green |
| Ring 1 | ~5–10 %, one department or site | required | ≥ 24 h | no `PACK_` errors in the fleet status; sync success on every reporting device |
| Ring 2 | one complete site or department | required | 24–72 h | same as Ring 1 plus a support-ticket review |
| Broad | the whole fleet | required (available only for opt-in teams) | — | fleet reader monitored on a schedule |

Rules that keep the rings honest:

- **A ring advances by version, never by editing a pack in place.** Each
  ring deploys the next named package (`CompanySecretsSyncTool_<version>`)
  and its named pack; the pack card and the `-verify` output name what a
  device runs.
- **Pinning:** a pack may declare `minExtensionVersion`; an older host refuses
  it (`PACK_FEATURE_UNSUPPORTED`). A ring with outdated hosts stays on its
  current pack until the host updates — that is the pin, and it is deliberate.
- **The check-in interval is the rollback lever.** The rollback runbook's
  one-hour budget holds per ring only when the ring's assignment check-in is
  configured at an hour or less; a ring that checks in daily has a daily
  rollback, not an hourly one.

Dwell times are operator guidance, not enforced by the tooling.

## Rollout checklist

1. **Pre-flight**: `npm run check:company-packs`, sign the pack, verify the
   signature with the snippet under *Lifecycle*, and run the host verifier
   against the staged package:

   ```powershell
   .\CompanySecretsHost.exe -verify .\company-secrets.json -keys .\trusted-keys
   ```

   Exit 0 prints the verified summary (pack id, version, rule counts, key id,
   hash); exit 1 names the rejection code from the table below.
2. **Package**: `build-intune.ps1 -RulesPath <tenant pack> -TrustedKeysPath
   <tenant keys>`; the build fails when the pack's `keyId` has no staged key.
3. **Install**: the `.intunewin` runs `install.ps1`; a signed `-RulesPath` is
   staged as the active pack automatically, and Intune's `detection.ps1` must
   report the app as installed.
4. **Verify on the endpoint**: the extension's options page (Company rules
   pack card) must show the pack id, version, enabled rule count, and a
   *Verified* signature. A rejection shows a code from the table below.
5. **Fleet**: schedule `mdm/Get-PrivacyGuardrailStatus.ps1 -FailOnStale` from
   your MDM to read the fleet status file the host writes.
6. **Kill-switch drill** ([kill switch doc](../security/kill-switch.md)):
   publish `killSwitch: true`, confirm the UI locks and the critical audit
   event appears, then remove it. Run the drill once per tenant before an
   incident has to rely on it.
7. **Tamper drill**: change one byte of the deployed pack, wait for the next
   sync, confirm the status shows `PACK_SIGNATURE_INVALID`, then redeploy.

## Failure states

| Code | Meaning | Operator action |
|---|---|---|
| `PACK_SIGNATURE_MISSING` | v2 pack has no `.sig` | Redeploy the signature |
| `PACK_SIGNATURE_INVALID` | Bad format, key id mismatch, or bytes changed | Re-sign the exact deployed bytes; do not edit the pack in place |
| `PACK_KEY_UNKNOWN` | `keyId` has no trusted key | Install `<fingerprint>.pub` in the trust root |
| `PACK_REVOKED` | Key id or pack id is in `revoked.json` | Deploy a pack signed by a non-revoked key |
| `PACK_UNSUPPORTED` | Schema version is not 2, or legacy v1 shape | Migrate the pack to schema v2 and sign it |
| `PACK_FEATURE_UNSUPPORTED` | An older host: the pack uses `context`/`allowlist` this host predates | Update the host; current builds enforce both fields |
| `PACK_MALFORMED` | Bad JSON, schema violation, or limit breach | Re-run the checker and fix the reported rule |

## Steps that remain manual

The installer wiring is implemented: `install.ps1` copies the packaged trust
root, a signed `-RulesPath` is staged under `packs\` with an `active.json`
pointer, `install-pack.ps1` rotates and rolls back packs, `build-intune.ps1`
fails a package whose pack has no verifying key, and the host ships a
`-verify` mode for pre-deployment verification. Still open:

1. **Host-side standalone verification CLI.** Implemented:
   `CompanySecretsHost.exe -verify <pack> [-keys <trust-root>]` runs the same
   load, trust-root, revocation, and signature checks as the `GET_RULES`
   path, prints a JSON summary, and reports the verdict in the exit code. The
   Node pack checker and the snippet under *Lifecycle* remain the
   authoring-side checks.
2. **Revocation tooling.** Adding a key id or pack id is a manual JSON edit.
   There is no command that validates and distributes `revoked.json`.
3. **Service-account pack publishing.** `-RulesServiceAccount` may update the
   flat rules file and its signature; pack rotation via `install-pack.ps1` is
   administrator-only so far.
4. **Endpoint lifecycle evidence.** The Windows VM procedure (tamper, failed
   upgrade, revocation, uninstall) still has to be run and recorded as release
   evidence; `test-install.ps1` covers the layout, ACLs, pack staging, and the
   pointer on CI.
