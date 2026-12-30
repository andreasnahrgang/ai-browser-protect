# Company Secrets and Vault Key Native Messaging Host

The host serves tenant-specific regex rules to the Enterprise extension over
Chrome's native messaging protocol and can wrap the vault data key with the OS
keystore. It reads a local rules file, validates every rule, verifies the file
signature, and returns the rules to the extension.

The host name is fixed to `com.privacyguardrail.secrets`. The installed
manifest allowlists the local/development Enterprise extension ID
`kbjpjdaankeccmhcpkcleimcmhlahhlk`
(`chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/`); the public build is
not allowlisted. An Enterprise copy installed from the Chrome Web Store has no
manifest `key` and gets a store-assigned item ID, so its origin must be added
with `-CwsExtensionId <CWS_ITEM_ID>` or `PG_CWS_EXTENSION_ID` at install/build
time; otherwise the host rejects the CWS copy's native-messaging connection.
The host is optional: the core extension works without it.
The extension and host exchange only rules/policy/configuration, metadata
status, content-free audit metadata, and the 32-byte vault data key over the
local pipe — never prompts, responses, detected values, vault contents, or rule
patterns.

## Protocol

Frames are a 4-byte little-endian length followed by that many bytes of UTF-8
JSON, as required by Chrome. The host accepts protocol v1 requests (no
`protocolVersion`) and answers with v3.

| Request | Response |
|---|---|
| `{"type":"GET_RULES"}` | `rules`, `rulesHash`, `signature`, `signatureValid`, `signatureRequired`, `rulesKeyId`, `schemaVersion`, counts |
| `{"type":"HEALTH"}` | host version, rules loaded, counts, signature status, `rulesKeyId` |
| `{"type":"REPORT_STATUS","status":{...}}` | writes the redacted fleet snapshot; returns `statusPath` and the stored status |
| `{"type":"GET_STATUS"}` | last stored fleet snapshot and `statusPath` |
| `{"type":"GET_POLICY","lastRollbackCounter":11}` | verified signed policy bundle, version, expiry, counter, key ID |
| `{"type":"FETCH_RULES","url":"https://…/rules.json","signatureUrl":"https://…/rules.json.sig"}` | downloads and verifies a remote signed rules bundle |
| `{"type":"PING"}` | success and host version |
| `{"type":"VAULT_KEY_STATUS"}` | `provider`, `osKeystoreAvailable` |
| `{"type":"WRAP_VAULT_KEY","keyId":"<hex>","dataKey":"<base64 32 bytes>"}` | `provider`, `keyId`, `wrappedKey` (DPAPI only) |
| `{"type":"UNWRAP_VAULT_KEY","keyId":"<hex>","wrappedKey":"<base64 DPAPI blob>"}` | `dataKey` (base64 32 bytes) |
| `{"type":"DELETE_VAULT_KEY","keyId":"<hex>"}` | success |
| `{"type":"GET_SIEM_STATUS","siem":{"enabled":true,"authMode":"mtls"}}` | `siemStatus`: `enabled`, `authMode`, `endpointHost`, `certPresent`, `certSubject`, `certNotAfter`, `certDaysLeft`, `rotationWarning`, `lastErrorKind`, `spoolEntries`, `spoolDropped`, `nextRetry` |
| `{"type":"VALIDATE_SIEM_CONFIG","siem":{"enabled":true,"authMode":"mtls"}}` | `siemValidation`: `valid`, `errors` (error classes such as `cert_missing`), `warnings` (`cert_expiring`) |

Limits: 1 MiB per frame, 8 KiB fleet status, 5000 rules, 2048 characters per
pattern, 256 per replacement template, 32-byte vault data key, 16–64
lowercase-hex vault key IDs. Remote rules add a 2 MiB bundle cap, 4 KiB
signature cap, 10-second timeout, HTTPS-only redirects, and require an embedded
rule signing key.

`io.ReadFull` is used for both the length and the body, so short reads on the
pipe cannot truncate a message. Oversized frames are rejected before memory is
allocated.

## Vault key wrapping

The vault data key is 32 random bytes. The extension sends it to the host only
over the local native-messaging pipe; it is never logged and never sent over the
network.

| Platform | Provider | Storage |
|---|---|---|
| Windows | `dpapi` | DPAPI-encrypted blob returned to the extension and stored in the vault envelope; bound to the current Windows user and the key ID |
| macOS | `keychain` | Raw key stored in the login Keychain under service `com.privacyguardrail.vault`, account = key ID |
| Linux | `libsecret` | Raw key stored via `secret-tool` under service `com.privacyguardrail.vault`, key = key ID |

If the OS keystore or `secret-tool` is unavailable, `VAULT_KEY_STATUS` reports
it and the extension keeps the passphrase-only path. A lost OS entry makes
`UNWRAP_VAULT_KEY` fail; the passphrase still unlocks the vault.

The request logger records only type, success, and duration. Error responses
are generic (`os keystore wrap failed`, `os keystore unwrap failed`) so key
material and provider output cannot leak into logs or the extension.

Platform tests: `oswrap_windows_test.go` (DPAPI round-trip and key-ID entropy),
`oswrap_darwin_test.go` (Keychain round-trip), `oswrap_linux_test.go`
(libsecret round-trip when available). The protocol and validation tests run on
every platform.

## Rules and signatures

`company-secrets.json` contains `{ "schemaVersion": 2, "rules": [...] }`. v1 files without `schemaVersion` are accepted and migrated in memory; newer versions are rejected. A `CUSTOM_SECRET` rule may carry a `customEntityType` label such as `EMPLOYEE_ID`; it changes the visible placeholder and diagnostics, not the detection category. A detached Ed25519
signature over the exact file bytes lives next to it as
`company-secrets.json.sig`.

The current signature format is key-aware:

```
PG-SIG-1 <keyId> <base64 signature>
```

`keyId` is the first 16 bytes of SHA-256(public key), hex encoded. A legacy bare
base64 signature is still accepted and verified against every trusted key.

- Rule public keys are embedded at build time:
  `-ldflags "-X main.rulesPublicKeyBase64=<key>"` for one key, or
  `-X main.rulesPublicKeysBase64=<old>,<new>` for a rotation key ring.
- Policy bundles use separate keys:
  `-X main.policyPublicKeyBase64=<key>` or
  `-X main.policyPublicKeysBase64=<old>,<new>`.
- With a key embedded, a missing, unknown-key, or invalid signature rejects the
  whole file.
- Without a key (development build), unsigned rules are accepted with
  `signatureRequired: false`.
- The response includes the SHA-256 of the file, the signature, and
  `rulesKeyId` so an administrator can audit what the extension received.

The private seed is never committed. Provide it through
`PG_RULES_SIGNING_KEY` (base64, 32 bytes) and the public keys through
`PG_RULES_PUBLIC_KEY` or `PG_RULES_PUBLIC_KEYS`. Rotation steps are in
`docs/security/rule-signing.md`.

### Validate before publishing

The validation CLI uses the same schema and RE2 engine as the host, then runs
the enabled rules over a synthetic corpus and reports overlaps:

```powershell
go run ./cmd/validate-rules -in company-secrets.json
go run ./cmd/validate-rules -in company-secrets.json -corpus testdata/dry-run-corpus -strict
```

Exit codes: 0 pass, 1 validation/conflict failure, 2 usage or I/O. It does not
verify the Ed25519 signature; the host does that at load time. See
`docs/security/rule-validation.md`.

## Remote rules

When managed policy sets `companySecrets.rulesUrl` and
`companySecrets.rulesSignatureUrl`, the extension asks the host to fetch both
over HTTPS. The host verifies the signature with the embedded rule key ring,
rejects unsigned remote bundles, and returns rules only after whole-bundle
validation. The extension still caches the last good bundle for
`maxCacheAgeHours` (default 168). See `docs/security/rule-distribution.md`.

## Signed policy

`policy.json` and `policy.json.sig` live next to the rules file. `GET_POLICY`
verifies the Ed25519 signature, key ID, expiry, and rollback counter before it
returns the policy. A missing bundle returns `no policy bundle available`; a
tampered, expired, rolled-back, or unknown-key bundle is rejected. See
`docs/security/signed-policy.md`.

## Fleet status

The host writes a redacted, per-user status snapshot for MDM inventory:

```powershell
# request it from the extension or a local tool
{"type":"GET_STATUS"}
```

On Windows the file is `%APPDATA%\PrivacyGuardrail\status.json`; macOS and
Linux use the user config directory. `REPORT_STATUS` accepts only the
whitelisted fields, caps the payload at 8 KiB, and writes atomically with mode
`0600`. The snapshot contains versions, policy counts/hash, rule counts,
signature state, and sync timestamps; it has no prompts, PII, URLs, patterns, or
vault data. `mdm/Get-PrivacyGuardrailStatus.ps1` reads all profiles for Intune.
See `docs/security/fleet-inventory.md`.

## SIEM forwarding status and rotation

Forwarding config is host-local (ADR 0021 §2): the extension sends only
`enabled` and `authMode`, everything else comes from
`%ProgramData%\PrivacyGuardrail\siem-host.json`:

```json
{"endpoint":"https://siem.example/ingest","authToken":"…","certFile":"pki\\client.crt","keyFile":"pki\\client.key","caFile":"pki\\ca.pem"}
```

Relative paths resolve against the file's directory. The installer creates an
empty template only when the file is missing, so an upgrade never overwrites an
operator's endpoint or token. `pki\` and `siem-host.json` carry an ACL for
Administrators and SYSTEM only; the identity the host runs under needs an
explicit read grant (open E2), just like the key material.

The spool and its `.retry`/`.drops` state live in the per-user, non-roaming
cache directory (`%LOCALAPPDATA%\PrivacyGuardrail\siem\`), not under the
`Users:RX` install directory. That directory carries owner + SYSTEM +
Administrators and no `Users` entry, so the host can write under the user token
while other local users cannot read the audit metadata (ADR 0021 §6/E6, T45).
The cap-drop counter is stored next to the spool, so a loss stays visible after
a host restart.

`GET_SIEM_STATUS` is read-only and returns metadata only: opt-in, auth mode,
endpoint host (no path or query), certificate subject/expiry, the last error
class, spool depth and the next retry. No token, key, certificate body or file
path crosses the wire. `VALIDATE_SIEM_CONFIG` checks config and TLS material
locally and returns error classes (`config_invalid`, `cert_missing`,
`cert_expired`, `tls_handshake`, `ca_unknown`) without echoing anything secret.

A client certificate that expires within 30 days sets `rotationWarning` and the
`cert_expiring` validation warning; an expired certificate stays a terminal
`cert_expired` failure with the events spooled, never a bearer downgrade. The
host loads cert and key per audit batch, so rotation means replacing both files
under `pki\` while old and new overlap — no host restart (E5).

The sender enforces HTTPS, does not follow redirects, requires TLS 1.2 or newer,
uses a per-attempt timeout and pins the server CA when `caFile` is set. Failures
are classified as `config_invalid`, `cert_missing`, `cert_expired`,
`tls_handshake`, `ca_unknown`, `redirect`, `dns`, `connect`, `http_429`,
`http_5xx`, `http_4xx` or `spool_io`. Only `dns`, `connect`, `http_429` and
`http_5xx` retry at the backoff cadence; terminal kinds stay spooled and are
checked only at the capped cadence, never in a tight loop. ACLs and custody are
in `docs/security/least-privilege.md`; the customer pilot checklist is
`docs/security/siem-pilot.md`.

## Build and test

```powershell
cd native-messaging-host
go test ./...
go vet ./...

# optional: sign the sample rules (key-aware format)
$env:PG_RULES_SIGNING_KEY = "<base64 seed>"
go run ./cmd/sign-rules -in company-secrets.json -out company-secrets.json.sig

# print the public key and fingerprint for the build
go run ./cmd/sign-rules -print-public-key
go run ./cmd/sign-rules -print-key-id
```

The Intune package is built with:

```powershell
./build-intune.ps1 -Version 1.1.0 -RulesPath ./company-secrets.json
```

It runs the Go tests, builds `CompanySecretsHost.exe` with the version and
optional public key, signs the rules when a key is configured, and creates the
`.intunewin` package.

## Install and uninstall

```powershell
./install.ps1 -ExtensionId kbjpjdaankeccmhcpkcleimcmhlahhlk [-EdgeExtensionId <id>] `
  [-CwsExtensionId <CWS_ITEM_ID>] [-RulesPath ...] `
  [-RulesServiceAccount "DOMAIN\svc-pg-rules"] [-InstallDir ...]
./uninstall.ps1 [-InstallDir ...]
```

Use the local/development Enterprise extension ID above for unpacked installs.
`-EdgeExtensionId` is only needed when the Edge build is deployed separately.
`-CwsExtensionId` (or the `PG_CWS_EXTENSION_ID` environment variable) adds the
store-assigned Chrome Web Store item origin to `allowed_origins`; do not guess
it before upload. After the CWS item ID is known, rerun `install.ps1` with
`-CwsExtensionId`, or add `chrome-extension://<CWS_ITEM_ID>/` to
`allowed_origins` in the installed `com.privacyguardrail.secrets.json` and
reinstall/repackage the host. For MSI builds, pass `-CwsExtensionId` (or set
`PG_CWS_EXTENSION_ID` when building) to `build-msi.ps1`.

`install.ps1` requires elevation and:

- writes the manifest with the real `allowed_origins` for the given extension
  IDs,
- registers Chrome, Chrome Beta/Dev/Canary, Edge, Edge Beta/Dev, and Chromium
  under `HKLM`,
- sets an ACL on `%ProgramData%\PrivacyGuardrail` so only Administrators and
  SYSTEM can write, while Users can read and execute,
- creates `pki\` (certificate, key, CA) and an empty `siem-host.json` with an
  Administrators/SYSTEM-only ACL; an existing SIEM config is never overwritten,
  so a reinstall cannot drop the tenant's endpoint or token (ADR 0021 §2),
- creates the per-user spool directory with an owner/SYSTEM/Administrators ACL
  (no `Users`) and closes a legacy machine-wide spool left under the install
  directory,
- optionally grants one rules service account modify rights on the rules file
  and signature only, with no write access to the executable or manifest
  (see `docs/security/least-privilege.md`),
- writes detection values for Intune,
- backs up an existing installation and rolls back on failure.

`uninstall.ps1` is idempotent and removes the registry entries, the detection
values, the install directory, and the per-user fleet status directory.

## Windows integration test

On a disposable Windows machine or CI runner as administrator:

```powershell
./test-install.ps1 -ExtensionId aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
```

It installs with a test rules service account, checks the manifest, registry
default value, directory and file ACLs, idempotent reinstall, rejection of a
broad account, then uninstalls and verifies the cleanup. The GitHub workflow
runs it on `windows-latest`.

## Development notes

- `company-secrets.json` in this directory is sample input. The installed copy
  lives under `%ProgramData%\PrivacyGuardrail`.
- `com.privacyguardrail.secrets.json` is the reference manifest with the
  local/development Enterprise extension ID
  (`kbjpjdaankeccmhcpkcleimcmhlahhlk`). Installers generate the real manifest
  with `-ExtensionId`, optional `-EdgeExtensionId`, and optional
  `-CwsExtensionId` / `PG_CWS_EXTENSION_ID`.
- The Chrome Web Store item ID is assigned after upload; do not hardcode or
  guess it. Add its origin `chrome-extension://<CWS_ITEM_ID>/` to `allowed_origins`
  via `-CwsExtensionId` / `PG_CWS_EXTENSION_ID` (or by editing the installed
  manifest and reinstalling/repackaging the host) before Enterprise
  native-messaging features are expected to work on a CWS-installed copy.
- `PG_RULES_PATH` overrides the rules path for local testing.
