<!-- doc-face: evidence -->
# Betriebsstatus und Betriebskontrollen

Zusammengeführt am 2026-12-12 aus `adapter-health.md`, `fleet-inventory.md`, `protection-status.md` und `enforcement-modes.md`. Jeder Abschnitt entspricht einem früheren Einzeldokument; die Inhalte sind vollständig übernommen. Kanonische Policies, Threat Models und Evidence-Dokumente bleiben separat.

## 1. Site adapter health

Each supported chat page reports whether its adapter still finds a composer. The report is local, content-free metadata. A missing composer is the early signal that a vendor changed its DOM and the page is running on the generic or fail-closed path.

### What is reported

| Field | Meaning |
|---|---|
| `host` | Lowercase hostname |
| `adapter` | Adapter name (`ChatGPT`, `Claude`, `Gemini`, `Generic`, …) |
| `status` | `ok` or `missing-input` |
| `inputFound` | Whether `getInputElement()` returned a composer |
| `responseCount` | Response containers currently found |
| `userMessageCount` | User message containers currently found |
| `checkedAt` | Local epoch timestamp |

The content script reports at page start (after a short delay), every 60 seconds, and the options page can refresh the stored map. Reports are kept under `pg_adapter_health`, newest per host, capped at 50 entries.

No prompt, response, placeholder, URL path, or user identifier is stored. The hostname and adapter name are already known from the supported-site list.

### Reading it

- **`ok`**: the composer selector matched. Response count may be zero on a new conversation; that is not a failure.
- **`missing-input`**: the adapter did not find a composer. The page falls back to the generic/plausible-composer path, and fail-closed applies if enabled.
- **Stale > 24 h**: the page has not been opened recently; the report is a historical snapshot, not live state.

The first `missing-input` transition per host writes an `error` audit event with `errorCode: adapter-input-missing`. Repeated reports do not duplicate it. The event contains no page content.

### Options card

`Site adapter health` lists the stored reports, their status, counts, and check time. It is read-only; there is no remote health check and no upload.

### Limits

- A report only exists after the page has been opened with the extension active. A machine that never visits a site has no row.
- The canary checks the composer, not every response selector. A broken response selector with a working composer still reports `ok`; response counts are informational.
- A selector can match the wrong element; "input found" is not proof of correct composer behavior. The page status chip and review flow remain the runtime checks.
- Users can reset extension storage, and local tools can edit reports. Treat them as diagnostics, not attestation.
- Custom hosts use the generic adapter and therefore do not validate a site-specific selector contract.

### Tests

- `tests/shared/adapter-health.test.ts` — ok/missing reports, stale detection, stored-map sanitizing.
- `tests/background/message-validation.test.ts` — content-only health reports.
- `tests/content/new-site-adapters.test.ts` — selector adapters find their composer/response fixtures.

## 2. Fleet inventory status

Enterprises need to answer three questions without reading user content: which version is deployed, which policy is active, and when did company rules last sync successfully. The extension produces a small redacted snapshot; the native host writes it to a per-user file that an MDM tool can read.

### What is written

The host writes `status.json` on every `REPORT_STATUS` request:

| Platform | Path |
|---|---|
| Windows | `%APPDATA%\PrivacyGuardrail\status.json` |
| macOS | `~/Library/Application Support/PrivacyGuardrail/status.json` |
| Linux | `~/.config/PrivacyGuardrail/status.json` |

The file is written atomically (temp file + rename) with mode `0600` where the platform supports POSIX permissions. Windows inherits the user-profile ACL. The directory and file are per user because the host runs as the signed-in browser user, not as SYSTEM.

### Fields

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

There is no field for prompts, responses, detected entities, original or synthetic values, vault contents, URLs, rule patterns, allow/block-list entries, user identifiers, device identifiers, or free text. Unknown fields sent by a caller are dropped before the host writes the file.

`policyHash` covers policy metadata and list *lengths*, not list contents. It detects that the policy shape changed; it cannot reconstruct a URL or a rule.

### How it is produced

1. After install, browser start, and each company-rule sync, the extension collects the snapshot.
2. It stores the snapshot in `chrome.storage.local` under `pg_fleet_status` for local diagnostics and the MDM snapshot.
3. It sends `REPORT_STATUS` over native messaging.
4. The host validates the whitelist and ranges, caps the payload at 8 KiB, adds `hostVersion` and `storedAt`, and writes the file atomically.
5. A missing host is not an error. The local snapshot remains and the next publish retries.

The host also answers `GET_STATUS` with the last written snapshot, for local debugging. It never returns content because none is stored.

### MDM reading

`native-messaging-host/mdm/Get-PrivacyGuardrailStatus.ps1` reads all user profiles by default:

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

Use it as an Intune remediation/detection script or wrap it in your inventory pipeline. The Windows workflow runs a smoke test of the reader.

### Trust boundary

The file is user-writable. A local user or administrator can delete or alter it, so it is **inventory evidence, not attestation**. Do not treat it as proof that the extension was active at a given time. MDM/EDR telemetry remains the trusted layer; this file fills the product-specific gap that MDM cannot see.

`signatureValid` is the host's report about the last rules file it loaded. A compromised host binary can lie. Release signing and the ProgramData ACL protect the binary; see `docs/security/least-privilege.md`.

### Retention and deletion

- Each publish replaces the file.
- `status.json` remains until the next publish, the user deletes it, the profile is removed, or the host is uninstalled.
- The Windows uninstaller removes the status directory in every user profile.
- The extension itself keeps a copy under `pg_fleet_status` until uninstall or local storage deletion.
- There is no server-side copy and no automatic upload.

### Limits

- Requires the native messaging host. The browser-only build cannot write the file.
- Only updates while the browser profile runs; a machine that never starts the browser has no snapshot.
- No central aggregation, SIEM forwarding, or alerting. That is separate work.
- No tenant or device identifier in the file. The MDM already knows which device and profile it is reading.
- `policyHash` is a change detector, not a cryptographically strong policy digest.

### Tests

- `tests/shared/fleet-status.test.ts` — whitelist, enum and range validation, dropped unknown fields, policy hash stability, staleness.
- `tests/background/fleet-status.test.ts` — collection from settings, managed policy, cache, sync log, host health; local publish; host-unavailable path; no patterns in the snapshot.
- `native-messaging-host/fleet/status_test.go` — validation, atomic write, permissions, unknown-content drop, oversized payload, round trip.
- `native-messaging-host/status_test.go` — `REPORT_STATUS` and `GET_STATUS`, host timestamp, invalid payload not written.
- `native-messaging-host/mdm/Get-PrivacyGuardrailStatus.ps1` — smoke-tested in the Windows workflow with fresh and stale snapshots.

## 3. Page protection status and fail-closed

The content script derives one page-level protection state and shows it in the status chip on every supported page. The same state answers the popup's `GET_PAGE_PROTECTION_STATE` query indirectly through `composerMatch`.

### States

| Level | Meaning | User consequence |
|---|---|---|
| `protected` | A known composer was found and the detection pipeline is healthy | Pastes are reviewed locally before they reach the page |
| `degraded` | Protection works with a caveat: a generic composer, Local AI off/failed, low memory, CPU fallback, or the composer is not verified yet | Pastes are still reviewed, but with reduced coverage |
| `unprotected` | The extension is disabled, no message box was found, or fail-closed just blocked a paste | Text is not reviewed, or the paste was refused |

### Derivation order

`derivePageProtectionStatus` in `src/shared/page-protection-status.ts` applies this order, first match wins:

1. `enabled === false` → `unprotected` / `extension-disabled`.
2. A fail-closed block happened on this page → `unprotected` / `paste-blocked`.
3. `composerMatch === 'none'` → `unprotected` / `composer-not-found`.
4. `composerMatch === 'generic'` → `degraded` / `generic-composer`.
5. A degraded model or memory reason from `deriveChipReason` → `degraded`.
6. `composerMatch === null` → `degraded` / `composer-unverified`.
7. Otherwise → `protected`.

A disabled extension or a missing message box outranks every model or memory reason: those describe reduced detection, not an absent guard.

While the one-time critical Local AI modal is pending, the chip is suppressed (`shouldSuppressPageChip`). The modal owns that surface; a green "Protection active" chip behind it would contradict it. The chip returns when the modal is dismissed and the next status arrives.

### Composer matching

`composerMatch` is one of:

| Value | Source |
|---|---|
| `adapter` | The site adapter resolved the composer; the intended case |
| `generic` | The adapter did not vouch for the target, but the paste target is a plausible composer (textarea or contenteditable); the paste is still reviewed |
| `none` | No message box was found, and reviewed text may have nowhere to land |

The chip's `composer-not-found` warning is cleared as soon as a later lookup succeeds, including a lookup triggered by a paste aimed elsewhere on the page.

### Fail-closed

`failClosed` is a managed-policy option (default `false`) that closes the last paste path the extension cannot review:

- A paste into a target the adapter owns is reviewed normally.
- A paste into a plausible composer is reviewed through the generic path.
- A paste into any other **editable** target (for example a bare `<input type="text">`) is blocked when `failClosed` is true: the event is cancelled, the chip shows `paste-blocked`, and no text is inserted.
- A paste into a non-editable element is ignored, as before.

Fail-closed does not intercept typing or drag-and-drop. It is a paste gate, not a claim of non-bypassable oversight; that limitation is tracked in ADR 0003 and the claim matrix.

Fail-closed is applied once settings (including managed policy) have loaded. A paste that lands in the first moments after page load, before that read completes, follows the public default (`false`). The window is short and the content script already holds initial pastes for the normal review path, but it is a real limit and is documented rather than hidden.

### Tests

- `tests/shared/page-protection-status.test.ts` — every level and the precedence order.
- `tests/content/paste-interceptor.test.ts` — fail-closed blocks an unverified editable target, lets it through when off, ignores non-editable targets, and still reviews a plausible composer.
- `tests/ui/page-status-chip.test.ts` — the chip renders the level and copy.
- `tests/shared/managed-policy.test.ts` — `failClosed` is validated and locked.

## 4. Enforcement modes and per-site policy

Enforcement decides what happens when the review overlay detects personal data. The default mode is `assistive`; managed policy can lock a stricter mode and override it per host.

### Modes

| Mode | Behavior |
|---|---|
| `assistive` | Review, replace, or paste the original on request. Current beta behavior. |
| `warn` | Review, then require an explicit confirmation before pasting the original. Cancel returns to the review overlay. |
| `block` | Review and replacement only. The original paste is refused; canceling the scan never pastes it. |

Replacing detected items with placeholders is allowed in every mode. The mode only gates the **original** text.

### Severity locks for company rules

Company rules deployed by an administrator can carry a severity (`high`, `medium`, or `low`). Since 0.6.0 the review overlay treats `high` as policy: the span is preselected and cannot be deselected, retyped, or dismissed. Managed policy `companySecrets.enforceSeverity` (`high`, the default, or `medium`) widens the lock to medium-severity rules. Matching itself is unchanged — severity never selects or ranks detections — and pasting the original text remains the explicit way out, subject to the mode table above.

### Per-site policy

```json
{
  "enforcementMode": "warn",
  "siteEnforcement": {
    "chatgpt.com": "block",
    "claude.ai": "warn",
    "gemini.google.com": "assistive"
  }
}
```

- Keys are exact lowercase hostnames; no scheme, path, port, or wildcard.
- `sub.chatgpt.com` and `evil-chatgpt.com` do not match `chatgpt.com`.
- Unknown hosts use `enforcementMode`.
- The map is policy-delivered; the options page only edits the default mode.

### Policy locking

Managed policy wins over local settings. When `enforcementMode` is policy-controlled, the options select is disabled and `saveSettings` drops local writes to it. `siteEnforcement` is policy-only and has no local control.

Signed policy bundles and Chrome managed policy both flow through the same validator, so a signed bundle can lock the mode as well.

### Audit

Overrides are audit metadata only:

| Reason | When |
|---|---|
| `review-paste-original` | Assistive/warn user pasted the original from the review overlay |
| `review-empty-confirm` | User confirmed with every item unchecked |
| `explicit-cancel-paste-original` | User chose to paste after canceling detection |
| `enforcement-block` | Block mode refused an original paste; severity `critical` |

The audit event contains counts and a fixed reason code, never text.

### Scope and limits

- This is a client-side control. A user can type instead of pasting, use another browser/profile, or disable the extension. Block mode is not a network DLP.
- Only paste into supported sites is enforced. Typing, drag-and-drop, IME, and context-menu paste remain outside the current paste gate (ADR 0003).
- `warn` uses a local modal; it does not require a second person or a reason field. Override-with-reason is a separate feature (D9).
- Site matching is exact-host only. Wildcards and path scopes are deliberately not supported yet.
- The options select controls the default mode; per-site entries are editable only through managed policy or a signed bundle.

### Tests

- `tests/shared/enforcement.test.ts` — default/site resolution, exact-host matching, invalid maps, warn/block helpers.
- `tests/shared/managed-policy.test.ts` — mode enum and per-site validation.
- `tests/ui/overlay-cancel.test.ts` — overlay callback teardown behavior.
- `tests/content/*` — paste review paths (mode-specific modal behavior is exercised through the shared helpers and content integration).
