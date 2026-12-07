<!-- doc-face: evidence -->
# Company rule bundles: atomic apply, LKG, rollback

Company rules can disable part of a tenant's protection if they are applied
half-way. The bundle contract is therefore all-or-nothing.

## Schema v2 and v1 migration

The current bundle schema is version 2:

```json
{ "schemaVersion": 2, "rules": [...] }
```

v1 was a bare `{ "rules": [...] }` file (or, in managed policy, a rules array)
with no schema marker. Both are accepted:

- v1 is migrated in memory: missing `schemaVersion` becomes 2, `lastSynced`
  defaults to 0, `source` defaults to `intune`, and `version` defaults to 1.
- v2 adds optional `description` (max 500 characters) and `tags` (max 20
  strings of 64 characters) per rule. Both are metadata only.
- `schemaVersion` 3 or newer is rejected; there is no silent downgrade.
- The native host returns `schemaVersion: 2` and accepts v1 files.
- The cache stores `schemaVersion: 2`.

Migration lives in `src/shared/company-rule-schema.ts`; the Go host mirrors the
acceptance rule in `loadRules`.

## Validation before apply

`validateCompanyRuleBundle` checks every rule before anything reaches WASM:

- rule ID present and unique
- `enabled` is a boolean
- pattern present, within 2,048 characters, and RE2-safe
- entity type is one of `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`, `CUSTOM_SECRET`
- replacement template present and at most 256 characters
- priority 100–200
- source `intune`
- version at least 1
- bundle at most 5,000 rules

A disabled rule is valid and counted as skipped. Any error rejects the **whole
bundle**: no `UPDATE_COMPANY_RULES` message is sent for the new rules, and the
cache is not replaced.

## Last known good (LKG)

The local cache under `companySecretsCache` is the LKG. It is written only
after a bundle has been validated, accepted by the offscreen document, and
applied.

When a bundle is rejected:

1. The new rules are not applied.
2. The cache is untouched.
3. If `fallbackToCache` is enabled, the cached LKG is re-applied.
4. The sync log records `success: false`, `source: 'cache'`, and the rejected
   rule count.
5. The audit log gets a metadata-only `rule.rejected` event with the rule IDs
   and an `error` event.

If there is no usable LKG, company rules stay as they were (the offscreen
document was never asked to replace them) and the sync reports failure.

## Rollback

The automatic fallback expires the cache after `maxCacheAgeHours`. An explicit
operator rollback must not be blocked by that window, so
`rollbackCompanyRules()` applies the cached LKG regardless of age. It still
validates the cached bundle; a corrupted cache is rejected rather than applied.

There is no multi-version history yet. The cache holds one last known good
bundle; a future version can keep a bounded history if operators need to roll
back further.

## WASM atomicity

The JavaScript layer validates first, but the Rust matcher is the final
authority. `update_company_rules` compiles every rule, returns an error if any
rule is unsupported, and only replaces the process-global rule vector when all
rules compiled. The offscreen document turns that into
`{ success: false, error }`, so the service worker never assumes a partial
apply.

## Replacement in the paste

`replacementTemplate` is part of the rule contract: the extension, the Go
host, and the pack gate all reject a rule without one, and the value travels
with the rule into the Rust matcher. It does not, in this build, choose the
text that is actually inserted. The replacement a user sees comes from the
same machinery as personal-data findings:

- without the identity vault, `anonymize` inserts `[ENTITY_TYPE_n]`
  placeholders (for example `[PROJECT_CODE_1]`), counted per entity type;
- with the vault, `anonymizeWithVault` inserts the record's active
  replacement — the typed placeholder or a synthetic value, per the
  record's replacement mode.

A rule's `replacementTemplate` is therefore authoring intent today, not an
output driver: a pack or policy that relies on a specific replacement string
has no effect yet. The paste placeholder is built from the entity type; the
`customEntityType` label surfaces in the rule test console. Whether the
template should drive the replacement, or be simplified out of the contract,
is an open product decision; until it is made, this section is the honest
description of what ships.

## Tests

- `tests/shared/company-rule-bundle.test.ts` — valid/disabled bundles, one bad
  rule rejects all, duplicate IDs, over-limit bundles.
- `tests/background/company-secrets-sync.test.ts` — invalid bundle leaves the
  cache untouched, re-applies LKG, no cache means no apply, rollback ignores
  the normal cache age.
- `crate/src/regex_recognizers.rs` — invalid WASM bundle leaves the previous
  rules active.

## Limits

- The LKG cache is subject to `maxCacheAgeHours` for automatic fallback.
- Explicit rollback needs a cache; once expired and purged, there is nothing
  older to restore.
- Rule bundles are validated structurally, not semantically. A valid regex can
  still be a bad detection rule; the preview/test console work is separate.
