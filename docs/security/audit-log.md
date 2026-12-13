<!-- doc-face: evidence -->
# Audit log

| Field | Value |
|---|---|
| Status | Stage 1, stage 2a (opt-in SIEM forwarding, enterprise), and external head anchoring implemented |
| Date | 2026-12-12 |
| ADR | [0007](../adr/0007-audit-telemetry.md) |
| Issue | #22 |
| Scope | Local append-only hash chain, HMAC checkpoint, JSON export, offline verifier |

## What is implemented

- A local audit log in `chrome.storage.local` under `pg_audit_log`.
- A SHA-256 hash chain over metadata-only events.
- An HMAC-SHA-256 checkpoint over the first anchor, count, and head hash.
- An external anchor: after each append the extension hands the checkpoint to
  the native messaging host, which stores the head in a per-user file outside
  `chrome.storage.local`.
- A single background writer, so concurrent tabs cannot race the chain.
- Retention by age and maximum entries.
- A JSON export and an offline verifier: `npm run audit:verify -- <file>`.
- Events for policy changes, company-rule and company-pack sync, detection
  outcomes, reveals, overrides, errors, and vault operations.

## What is not implemented

- **No extension-side network egress.** The extension hands audit batches to
  the native messaging host over the local native messaging channel; SIEM
  forwarding happens host-side only (see below). No mTLS yet: stage 2a uses a
  bearer-authenticated webhook.
- **No full external log replication.** The host anchors the head only (count,
  head hash, key id, checkpoint HMAC), not the events. A local attacker who can
  rewrite both the log and the checkpoint and also the anchor file can still
  forge a consistent history. The HMAC key is wrapped by the OS keystore
  through the native messaging host when one is available, so a storage-only
  attacker no longer has it. Detection covers edits, deletions, reordering,
  and tail truncation relative to the checkpoint, and a whole-log deletion
  relative to the anchor, but a fully local attacker is not detectable.
- **No incident reporter.** Nothing is sent anywhere.
- **No public-key signature.** The export uses HMAC-SHA-256, a symmetric MAC.
  Verify it only with a key you trust, or verify the hash chain without a key.

These limits are deliberate in stage 1 and are stated the same way in the
privacy policy.

## Event fields

Every event has:

| Field | Meaning |
|---|---|
| `version` | Schema version |
| `id` | Random event ID |
| `sequence` | 1-based position in the retained chain |
| `timestamp` | Wall-clock milliseconds |
| `type` | Fixed event type |
| `severity` | `info`, `warning`, or `critical` |
| `source` | `content`, `options`, `popup`, `background`, `offscreen`, or `nmh` |
| `actorId` | HMAC-SHA-256 of a random local actor ID |
| `deviceId` | HMAC-SHA-256 of a random local device ID |
| `policyVersion` / `policyKeys` | Policy version and setting names, never values |
| `ruleIds` | Rule identifiers, never patterns |
| `categories` | Entity-type counts, never values |
| `spanCount`, `recordCount`, counts | Numeric counts |
| `durationMs` | Duration |
| `errorCode` / `reasonCode` | Fixed codes, never messages or user text |
| `prevHash`, `hash` | Chain links |

**Never stored:** prompt text, response text, original PII, synthetic values,
placeholder maps, rule patterns, free-text notes, or free-text error messages.
The input schema has no free-text field. Unknown fields are dropped before an
event is built; tests pass a `prompt` field and assert it never reaches storage.

## Hash chain and checkpoint

```
hash(n) = SHA-256(canonicalEvent(n) with prevHash = hash(n-1))
hash(0) = SHA-256(canonicalEvent(0) with prevHash = "GENESIS")
```

Canonicalization uses a fixed field order, `null` for absent optional fields,
and sorted arrays/category keys. The CLI implements the same shape; a test
builds an export with the extension code and verifies it with the CLI.

The checkpoint is:

```json
{
  "version": 1,
  "count": 3,
  "firstSequence": 1,
  "firstPrevHash": "GENESIS",
  "headHash": "<hash of the last event>",
  "updatedAt": 0,
  "keyId": "<audit key fingerprint>",
  "hmac": "<HMAC-SHA-256 over the fields above>"
}
```

Retention prunes the oldest events. The checkpoint's `firstSequence` and
`firstPrevHash` are updated to the new first event, so the retained chain stays
verifiable. Appending refuses to continue if the stored events no longer match
the checkpoint.

## External anchor

After the checkpoint is written, the extension sends it to the native messaging
host (`ANCHOR_AUDIT_CHECKPOINT`). The host validates the shape, keeps only the
whitelisted checkpoint fields, and replaces the anchor file atomically (temp
file in the same directory, `0600`, fsync, rename). `GET_AUDIT_ANCHOR` returns
the stored anchor, or an empty success when there is none.

- Default path: `<user config dir>/PrivacyGuardrail/audit-anchor.json`
  (`~/Library/Application Support` on macOS, `%AppData%` on Windows,
  `~/.config` on Linux), next to the fleet status file. `PG_AUDIT_ANCHOR_PATH`
  overrides it for operators and tests.
- The anchor holds the checkpoint only: count, first sequence and previous
  hash, head hash, `updatedAt`, `keyId`, and the checkpoint HMAC. No events, no
  prompt text, no PII.
- Anchoring is best-effort. A missing host or an unwritable data directory
  never fails the append, which is already durable in `chrome.storage.local`.
- Verification compares `count`, `headHash`, and `keyId`. A different anchor
  reports `anchor-mismatch`; a non-empty log with no anchor on a reachable host
  reports `anchor-missing`. With no host, verification behaves exactly as
  before. After an upgrade, the first verification before the next append
  reports `anchor-missing`; the next append anchors the head.

The anchor raises the bar from "rewrite the extension store" to "rewrite the
extension store and the host data directory". It is not a remote log: an
attacker who can write to the host data directory can rewrite it to match a
forged history.

## Detected manipulation

| Manipulation | Result |
|---|---|
| Edit an event | `hash` mismatch at that sequence |
| Delete a middle event | `sequence` or `prevHash` mismatch |
| Reorder events | `sequence` mismatch |
| Delete the tail | `checkpoint-count` / head mismatch |
| Edit the checkpoint | `checkpoint-invalid` (HMAC) |
| Delete the checkpoint | `checkpoint-missing` |
| Delete the whole log and checkpoint | `anchor-mismatch` when the host still has the anchor; indistinguishable from a fresh profile on a profile that was never anchored |
| Delete only the anchor | `anchor-missing` on a reachable host (a gap, not proof) |
| Rewrite the log and checkpoint with the HMAC key | `anchor-mismatch` unless the anchor is rewritten too |
| Rewrite the log, checkpoint, and anchor file | Not detectable locally |

## Storage and keys

| Key | Contents |
|---|---|
| `pg_audit_log` | Events and checkpoint |
| `pg_audit_key` | 32-byte HMAC key and `keyId`; the key is OS-keystore-wrapped via the native host, with a raw-key fallback when no host or keystore is available |
| `pg_audit_identity` | Random local actor/device seeds, HMAC'd into each event |
| `<user config dir>/PrivacyGuardrail/audit-anchor.json` | Host-side anchor: the checkpoint head only, `0600` |

The identity seeds are local. The HMAC key is wrapped by the OS keystore
(DPAPI, Keychain, libsecret) through the native messaging host when available;
without a host or keystore the extension falls back to storing the raw key in
`chrome.storage.local`. Even with the wrapped key, an attacker who controls the
OS session can unwrap it, so the HMAC provides pseudonymity and tamper-evidence,
not secrecy against a local administrator.

## Retention and deletion

- `auditRetentionDays` defaults to 90; `0` disables age pruning. Range 0–3650.
- `auditMaxEntries` defaults to 10,000; range 100–100,000.
- Both are settings and can be locked by managed policy.
- `clearAuditLog` removes the log, the HMAC key, and the identity seeds.
- Chrome storage does not guarantee a physical overwrite. Deletion removes the
  extension's reference; filesystem remanence is outside its control.

## Export and verification

The options page exports a JSON file:

```json
{
  "version": 1,
  "exportedAt": 0,
  "checkpoint": { "...": "..." },
  "events": [],
  "signature": { "algorithm": "HMAC-SHA-256", "keyId": "...", "value": "..." }
}
```

Verify offline:

```bash
npm run audit:verify -- privacy-guardrail-audit-2026-11-26.json
npm run audit:verify -- privacy-guardrail-audit-2026-11-26.json --key <base64-audit-key>
```

Without `--key`, the CLI verifies the hash chain and checkpoint consistency.
With `--key`, it also verifies the checkpoint HMAC and the export signature.
The audit key is not exported with the log; exporting it is a separate,
deliberate act.

## SIEM forwarding (enterprise, opt-in)

Managed policy can enable forwarding of the metadata-only audit events to an
authenticated webhook. The extension never opens a network connection for
audit data:

- It hands the events since the last export cursor (`pg_audit_siem_cursor`,
  capped at 500 per batch, ascending) to the native messaging host with an
  `AUDIT_BATCH` message and only advances the cursor on a successful ack.
- The host spools the events in a size-capped JSONL file (oldest first on
  overflow, drops counted) and forwards them with bearer authentication and
  capped exponential backoff. A forwarding failure defers to the spool; the
  ack still succeeds, so no event is lost.
- A rejected event fails the batch loudly, and pruning below the cursor
  records a `siem_export_gap` error event instead of silently resuming.
- `siem { enabled, endpoint, authToken }` in managed policy is validated,
  applied, and locked like every managed field; default off. The kill switch
  stops every send; local auditing is unaffected.
- Not implemented: mTLS client certificates, CEF/OCSF formats, and an
  incident reporter.

## Where events are emitted

| Event | Source |
|---|---|
| `detection.completed` / `detection.failed` | Background after every detection request; counts and duration only |
| `reveal` | Content script when the user reveals or copies originals |
| `override` | Content script when the user pastes the original after review or cancels a scan |
| `policy.changed` | Options page after a settings write; setting names only |
| `rule.applied` / `rule.rejected` | Company-rule sync; rule IDs only |
| `pack.applied` / `pack.rejected` | Company-pack sync; counts, duration, and the lowercased `PACK_` reason code only. The pack's identity stays in the content-free pack status record on the endpoint |
| `error` | Background on detection or company-rule sync failure; fixed code only |
| `vault.locked` / `vault.unlocked` / `vault.encrypted` / `vault.encryption-removed` / `vault.reset` / `vault.exported` | Options page; counts only |

## Tests

- `tests/shared/audit-log.test.ts` — append, verify, edit/delete/reorder/tail
  detection, checkpoint tampering, external anchor write/match/mismatch/missing
  and the missing-host fallback, retention, max entries, disabled mode,
  export, clear, and content-smuggling rejection.
- `native-messaging-host/audit_anchor_test.go` — host-side anchor write, read,
  overwrite, `0600`, malformed rejection, and no extra fields.
- `tests/shared/audit-cli.test.ts` — the offline CLI agrees with the extension
  on a valid export and rejects an edited event and a wrong key.
- `tests/background/siem-export.test.ts` — cursor advance on ack, no send when
  disabled, gap recording, batch cap, no throw on transport failure.
- `tests/shared/managed-policy-siem.test.ts` and
  `native-messaging-host/siem_batch_test.go` — the policy block and the host
  side of the protocol; `native-messaging-host/siem/` covers the spool,
  batching, backoff, and the real HTTP sender against a local test server.
- Real-browser check (Chrome for Testing, built `dist/`): append two events,
  refresh the card, verify the chain, export JSON, verify the export offline
  with `scripts/audit-verify.js --key`, edit an event, confirm verification
  fails, and clear the log.
