<!-- doc-face: evidence -->
# Fleet inventory status

Enterprises need to answer three questions without reading user content: which
version is deployed, which policy is active, and when did company rules last
sync successfully. The extension produces a small redacted snapshot; the native
host writes it to a per-user file that an MDM tool can read.

## What is written

The host writes `status.json` on every `REPORT_STATUS` request:

| Platform | Path |
|---|---|
| Windows | `%APPDATA%\PrivacyGuardrail\status.json` |
| macOS | `~/Library/Application Support/PrivacyGuardrail/status.json` |
| Linux | `~/.config/PrivacyGuardrail/status.json` |

The file is written atomically (temp file + rename) with mode `0600` where the
platform supports POSIX permissions. Windows inherits the user-profile ACL. The
directory and file are per user because the host runs as the signed-in browser
user, not as SYSTEM.

## Fields

| Field | Meaning |
|---|---|
| `schemaVersion` | Status schema, currently `1` |
| `generatedAt` | Extension collection time (epoch ms) |
| `storedAt` | Host write time (epoch ms), added by the host |
| `extensionVersion` | Chrome extension version |
| `hostVersion` | Native host version; the host overwrites this |
| `policySource` | `managed` for Chrome managed policy, `signed` for a verified bundle, otherwise `local` |
| `policyHash` | FNV-1a change detector over policy metadata; not a security hash |
| `policyLockedFields` | Count of policy-locked setting names |
| `policyErrors` | Count of rejected managed-policy keys |
| `companyRulesEnabled` | Company-rule feature switch |
| `rulesSchemaVersion` | Rule bundle schema (`1`, `2`, or `null`) |
| `rulesCount` | Active rules reported by the host |
| `rulesSkipped` | Disabled or invalid rules |
| `rulesKeyId` | Signing-key fingerprint, or `null` |
| `signatureValid` / `signatureRequired` | Host signature state |
| `lastRulesSyncAt` | Last sync attempt (epoch ms, or `null`) |
| `lastRulesSyncSuccess` | Last attempt result, or `null` |
| `lastRulesSyncSource` | `intune`, `cache`, or `none` |
| `lastSuccessfulRulesSyncAt` | Last successful sync (epoch ms, or `null`) |
| `protectionEnabled` | Master protection switch |
| `failClosed` | Fail-closed paste policy |

There is no field for prompts, responses, detected entities, original or
synthetic values, vault contents, URLs, rule patterns, allow/block-list
entries, user identifiers, device identifiers, or free text. Unknown fields
sent by a caller are dropped before the host writes the file.

`policyHash` covers policy metadata and list *lengths*, not list contents. It
detects that the policy shape changed; it cannot reconstruct a URL or a rule.

## How it is produced

1. After install, browser start, and each company-rule sync, the extension
   collects the snapshot.
2. It stores the snapshot in `chrome.storage.local` under `pg_fleet_status` for
   local diagnostics and the MDM snapshot.
3. It sends `REPORT_STATUS` over native messaging.
4. The host validates the whitelist and ranges, caps the payload at 8 KiB, adds
   `hostVersion` and `storedAt`, and writes the file atomically.
5. A missing host is not an error. The local snapshot remains and the next
   publish retries.

The host also answers `GET_STATUS` with the last written snapshot, for local
debugging. It never returns content because none is stored.

## MDM reading

`native-messaging-host/mdm/Get-PrivacyGuardrailStatus.ps1` reads all user
profiles by default:

```powershell
# inventory table
.\Get-PrivacyGuardrailStatus.ps1

# machine-readable JSON
.\Get-PrivacyGuardrailStatus.ps1 -Json

# compliance check: fail when nothing is found, a file is broken, a snapshot
# is older than 7 days, or a required signature is invalid
.\Get-PrivacyGuardrailStatus.ps1 -FailOnStale
```

Parameters:

| Parameter | Default | Meaning |
|---|---|---|
| `-Path` | all profiles + current user | Status file or directory |
| `-MaxAgeHours` | `168` (7 days) | Staleness threshold |
| `-FailOnStale` | off | Exit 1 for missing, broken, stale, or unsigned status |
| `-Json` | off | JSON array instead of a table |

Use it as an Intune remediation/detection script or wrap it in your inventory
pipeline. The Windows workflow runs a smoke test of the reader.

## Trust boundary

The file is user-writable. A local user or administrator can delete or alter
it, so it is **inventory evidence, not attestation**. Do not treat it as proof
that the extension was active at a given time. MDM/EDR telemetry remains the
trusted layer; this file fills the product-specific gap that MDM cannot see.

`signatureValid` is the host's report about the last rules file it loaded. A
compromised host binary can lie. Release signing and the ProgramData ACL protect
the binary; see `docs/security/least-privilege.md`.

## Retention and deletion

- Each publish replaces the file.
- `status.json` remains until the next publish, the user deletes it, the profile
  is removed, or the host is uninstalled.
- The Windows uninstaller removes the status directory in every user profile.
- The extension itself keeps a copy under `pg_fleet_status` until uninstall or
  local storage deletion.
- There is no server-side copy and no automatic upload.

## Limits

- Requires the native messaging host. The browser-only build cannot write the
  file.
- Only updates while the browser profile runs; a machine that never starts the
  browser has no snapshot.
- No central aggregation, SIEM forwarding, or alerting. That is separate work.
- No tenant or device identifier in the file. The MDM already knows which
  device and profile it is reading.
- `policyHash` is a change detector, not a cryptographically strong policy
  digest.

## Tests

- `tests/shared/fleet-status.test.ts` — whitelist, enum and range validation,
  dropped unknown fields, policy hash stability, staleness.
- `tests/background/fleet-status.test.ts` — collection from settings, managed
  policy, cache, sync log, host health; local publish; host-unavailable path;
  no patterns in the snapshot.
- `native-messaging-host/fleet/status_test.go` — validation, atomic write,
  permissions, unknown-content drop, oversized payload, round trip.
- `native-messaging-host/status_test.go` — `REPORT_STATUS` and `GET_STATUS`,
  host timestamp, invalid payload not written.
- `native-messaging-host/mdm/Get-PrivacyGuardrailStatus.ps1` — smoke-tested in
  the Windows workflow with fresh and stale snapshots.
