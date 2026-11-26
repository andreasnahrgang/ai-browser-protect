# Company Secrets Native Messaging Host

The host serves tenant-specific regex rules to the extension over Chrome's
native messaging protocol. It reads a local rules file, validates every rule,
verifies the file signature, and returns the rules to the extension.

## Protocol

Frames are a 4-byte little-endian length followed by that many bytes of UTF-8
JSON, as required by Chrome. The host accepts protocol v1 requests (no
`protocolVersion`) and answers with v2.

| Request | Response |
|---|---|
| `{"type":"GET_RULES"}` | `rules`, `rulesHash`, `signature`, `signatureValid`, `signatureRequired`, counts |
| `{"type":"HEALTH"}` | host version, rules loaded, counts, signature status |
| `{"type":"PING"}` | success and host version |

Limits: 1 MiB per frame, 5000 rules, 2048 characters per pattern, 256 per
replacement template.

`io.ReadFull` is used for both the length and the body, so short reads on the
pipe cannot truncate a message. Oversized frames are rejected before memory is
allocated.

## Rules and signatures

`company-secrets.json` contains `{ "rules": [...] }`. A detached Ed25519
signature over the exact file bytes lives next to it as
`company-secrets.json.sig` (base64).

- The public key is embedded in the host at build time:
  `-ldflags "-X main.rulesPublicKeyBase64=<base64 public key>"`.
- With a key embedded, a missing or invalid signature rejects the whole file.
- Without a key (development build), unsigned rules are accepted with
  `signatureRequired: false`.
- The response includes the SHA-256 of the file and the signature so an
  administrator can audit what the extension received.

The private seed is never committed. Provide it through
`PG_RULES_SIGNING_KEY` (base64, 32 bytes) and the public key through
`PG_RULES_PUBLIC_KEY`.

## Build and test

```powershell
cd native-messaging-host
go test ./...
go vet ./...

# optional: sign the sample rules
$env:PG_RULES_SIGNING_KEY = "<base64 seed>"
go run ./cmd/sign-rules -in company-secrets.json -out company-secrets.json.sig

# print the public key for the build
go run ./cmd/sign-rules -print-public-key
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
./install.ps1 -ExtensionId <32 chars a-p> [-EdgeExtensionId <id>] [-RulesPath ...]
./uninstall.ps1
```

`install.ps1` requires elevation and:

- writes the manifest with the real `allowed_origins` for the given extension
  IDs,
- registers Chrome, Chrome Beta/Dev/Canary, Edge, Edge Beta/Dev, and Chromium
  under `HKLM`,
- sets an ACL on `%ProgramData%\PrivacyGuardrail` so only Administrators and
  SYSTEM can write, while Users can read and execute,
- writes detection values for Intune,
- backs up an existing installation and rolls back on failure.

`uninstall.ps1` is idempotent and removes the registry entries, the detection
values, and the install directory.

## Windows integration test

On a disposable Windows machine or CI runner as administrator:

```powershell
./test-install.ps1 -ExtensionId aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
```

It installs, checks the manifest, registry default value, ACL, then uninstalls
and verifies the cleanup. The GitHub workflow runs it on `windows-latest`.

## Development notes

- `company-secrets.json` in this directory is sample input. The installed copy
  lives under `%ProgramData%\PrivacyGuardrail`.
- `com.privacyguardrail.secrets.json` is a reference manifest. The installer
  generates the real manifest with the extension ID at deployment time.
- `PG_RULES_PATH` overrides the rules path for local testing.
