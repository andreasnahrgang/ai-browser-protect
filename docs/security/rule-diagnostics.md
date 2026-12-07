<!-- doc-face: evidence -->
# Rule status and hit counters

The options page shows a local diagnostics card for company rules: rule count,
enabled/disabled counts, last sync result and source, error count, and per-rule
hit counters. The data is privacy-safe by construction.

## What is shown

| Field | Source |
|---|---|
| Rule total / enabled / skipped | Cached bundle plus the last sync log |
| Last sync time, success, source | `companySecretsSyncLog` |
| Last successful sync | `companySecretsCache.lastSuccessfulSync` |
| Error count | Number of errors in the last sync log entry, never the messages |
| Hit total and per-rule hits | `pg_rule_hits`, keyed by rule ID |

The card lists at most 100 rules and never shows patterns, replacement
templates, matched text, prompts, responses, vault data, or user identifiers.

## Hit counters

The Rust matcher stamps each company-rule span with its rule ID. The offscreen
document counts those IDs after a detection and persists the counters under
`pg_rule_hits`:

```json
{
  "counts": {
    "550e8400-e29b-41d4-a716-446655440000": 12
  },
  "updatedAt": 1795730000000
}
```

- Only rule IDs and integers are stored.
- IDs must match a restricted identifier pattern; unknown or malformed IDs are
  dropped.
- Counts are capped at 1,000,000,000 per rule.
- Counters survive an offscreen restart because they are read back from
  `chrome.storage.local`.
- They are per browser profile, not per user account or device fleet. MDM
  fleet status still carries aggregate counts, not per-rule hits.
- **Reset counters** removes `pg_rule_hits`; the cache and sync log stay.

Hit counts are diagnostic, not a security control. A local user who can edit
extension storage can inflate or reset them. They do not prove that a rule
fired in a specific message; the audit log remains the event record.

## Operational reading

- **Hits = 0 for an enabled rule** is normal if the rule's pattern never
  appears. It is also the first thing to check after a rule rollout.
- **High skipped count** means rules were disabled or rejected; the card shows
  the count, while the validator/sync log has the details.
- **lastSyncSuccess false** with a recent `lastSuccessfulSync` means the
  last-known-good bundle is active.
- **source `cache`** means the last sync fell back to the LKG cache; see
  `docs/security/rule-distribution.md`.
- **Error count > 0** points to a failed or partially rejected sync. The card
  intentionally does not print error strings because they can contain paths.

## Privacy

The diagnostics page is local. It performs no network request, no telemetry,
and no upload. The counters contain no content and no identifier beyond the
rule ID that the administrator already deploys.

## Tests

- `tests/shared/rule-diagnostics.test.ts` — counter sanitization, hit totals,
  last-sync/error metadata, no patterns or templates in the snapshot.
- `tests/offscreen/rule-hit-recorder.test.ts` — increments, restart recovery,
  ignore spans without a rule ID, storage failure tolerance.
- `crate/src/regex_recognizers.rs` — company spans carry the rule ID.
- `tests/background/company-secrets-sync.test.ts` — rule bundles include IDs.
