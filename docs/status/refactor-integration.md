# Refactor → Enterprise Integration Log

Status: **in progress**

This document records the controlled integration of
`refactor/finish-module-split` into the enterprise line `b2b/main`. It is the
audit trail for every cherry-pick, every conflict resolution, and every
verification run.

## 1. Branches and rules

| Field | Value |
|---|---|
| Enterprise reference | `b2b/main` at `7cc85cd` |
| Refactor source | `refactor/finish-module-split` at `3fcf75c` |
| Merge base | `d44f932` |
| Integration branch | `integration/refactor-enterprise` |
| Rule 1 | `b2b/main` is the functional source of truth: every enterprise feature and every security control must survive. |
| Rule 2 | The refactor branch is the structural source of truth: its module boundaries are adopted where they do not remove enterprise behaviour. |
| Rule 3 | The integration branch must stay green after every cherry-pick. A red step is fixed before the next commit is replayed. |
| Rule 4 | No conflict is resolved by taking a whole file from one side unless the file is a pure duplicate (for example the ADR copies). |
| Rule 5 | Every resolution is recorded here with the reason and the verification evidence. |

## 2. Baseline before the first cherry-pick

Measured on `b2b/main` at `7cc85cd`:

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit -p tsconfig.json` | PASS |
| Jest suites | `npm test -- --runInBand` | **121 / 121 passed** |
| Jest tests | `npm test -- --runInBand` | **1283 / 1283 passed** |
| Rust | `cargo test` | not run; Rust toolchain not installed on this machine. CI is the backstop. |

## 3. Cherry-pick log

| # | Source commit | Integration commit | Subject | Conflicts | Verification |
|---|---|---|---|---|---|
| 1 | `b93ebde` | `266a456` | restore EntityType label-string serde contract | none | TypeScript + Jest still green; Rust not run locally |
| 2 | `8809ee9` | `9fd9f7d` | split storage, constants, vault and system-check | 4 files | TypeScript PASS; 122 suites / 1287 tests PASS |
| 3 | `c17e25f` | `094a0db` | extract reveal, render and style modules | 2 files | TypeScript PASS; 11 UI suites / 90 tests PASS |
| 4 | `ce69525` | `9498d3e` | split service-worker and content-script monoliths | 5 files, partially deferred | TypeScript PASS; 123 suites / 1298 tests PASS |

Skipped deliberately:

| Commit | Reason |
|---|---|
| `9bf1850` | Duplicate ADRs 0002–0008, threat model v2 and status notes already exist and are further developed on `b2b/main`. Taking the refactor copies would regress “Accepted” back to “Proposed”. |

## 4. Resolution details

### 4.1 `b93ebde` — crate serde contract

Auto-merged. No enterprise code was removed. The commit restores the
label-string wire contract used by the TypeScript/WASM boundary. Rust tests
must run in CI because the local machine has no Rust toolchain.

### 4.2 `8809ee9` — shared module split

Four conflicts were resolved:

| File | Resolution | Reason |
|---|---|---|
| `src/shared/constants.ts` | Kept the enterprise `PLACEHOLDER_REGEX` (`[A-Z][A-Z0-9_]*`) and added the refactor `export * from './ner-models'`. | The enterprise regex accepts digits after the first character in custom labels. The refactor regex does not. The re-export is required by the new `ner-models` split. |
| `src/shared/de-anonymizer.ts` | Took the refactor version (thin re-export module). | The implementations now live in `de-anonymizer-vault.ts` and the existing `placeholder-variants.ts`. The enterprise-only nosemgrep annotation was moved into `de-anonymizer-vault.ts`. |
| `src/shared/identity-vault.ts` | Kept the enterprise crypto imports (`vault-crypto`, `os-vault-key`, `vault-key-store`) and `EntityType`; removed imports only needed by the extracted record helpers. | Encryption, OS-key wrapping, lock state and migration must remain in this module. Record helpers now live in `identity-vault-records.ts` and are re-exported. |
| `src/shared/storage.ts` | Reduced to the refactor barrel, but moved the complete enterprise settings logic into `storage-settings.ts`. | `loadSettings()`, `loadSettingsWithManaged()`, `loadEffectiveManagedPolicyState()` and lock-aware `saveSettings()` must remain the only settings path. A pure barrel without that logic would bypass managed policy. |

The resulting split is:

| Module | Responsibility |
|---|---|
| `storage-settings.ts` | Settings normalization, enterprise defaults, managed policy precedence, policy-locked saves |
| `storage-feedback.ts` | Feedback log |
| `storage-conversation.ts` | Conversation records, legacy maps, session pairs |
| `storage.ts` | Stable import path and re-exports only |
| `identity-vault.ts` | Crypto envelope, OS wrap, lock/unlock, migration |
| `identity-vault-records.ts` | Record lookup, upsert, synthetic/placeholder helpers |
| `system-check-result.ts` | System-check types and result builder |
| `system-check-storage.ts` | System-check persistence and re-exports |

### 4.3 `c17e25f` — UI render/style split

| File | Resolution | Reason |
|---|---|---|
| `src/ui/overlay/overlay-model.ts` | Removed the duplicated `truncate`/`buildHighlightedHtml`/`buildPreview` block; kept the refactor import from `overlay-text`. | The builders now live in `overlay-text.ts`. The enterprise `withEffectiveLabel` path stays in the model. |
| `src/ui/overlay/overlay-text.ts` | Applied the enterprise custom-label logic to `buildPreview` (`effectiveEntityLabel` for token and title). | Custom entity labels must render correctly in the overlay. |
| `src/ui/page-status-chip/page-status-chip.ts` | Took the B2B version with level/reason logic, removed the inline style block and imported `CHIP_STYLES`. | Preserves the enterprise `protected`/`degraded`/`unprotected` states while adopting the style module. |
| `src/ui/page-status-chip/page-status-chip-styles.ts` | Added the B2B `data-level` CSS rules. | Same reason. |

### 4.4 `ce69525` — monolith split (partial)

This commit was applied in two parts because the refactor extraction collides with
enterprise behaviour that did not exist when the refactor was written:

- **Applied:** benchmark module move, offscreen NER module split, shared
  settings-broadcast module, and the new background/content module files.
- **Deferred:** the `service-worker.ts` and `content-script.ts` wiring, plus the
  options/popup model rewrites. The five conflicting files were kept on the
  B2B version for this step.

Reason: the refactor version of `service-worker.ts` is 136 lines after
extraction, while the B2B version is 1,107 lines and contains managed policy,
audit, vault auto-lock, fleet status, custom sites, signed policy, kill switch
and message validation. The refactor version of `content-script.ts` is 874
lines after extraction; the B2B version is 1,379 lines and contains
enforcement modes, fail-closed, drop/IME handling, audit and eight adapters.
Mechanically taking either side would either delete enterprise controls or
create duplicate listeners.

The new modules are present and type-checked, but not yet wired. They must not
be treated as active until the dedicated background/content extraction follows.

## 5. Verification after step 4

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit -p tsconfig.json` | PASS (exit 0) |
| Jest suites | `npm test -- --runInBand` | **123 / 123 passed** |
| Jest tests | `npm test -- --runInBand` | **1298 / 1298 passed** |
| UI suites | `npx jest --runInBand tests/ui` | **11 / 11 passed** |

Added tests from the refactor: `tests/shared/storage-feedback.test.ts`,
`tests/ui/overlay-model.test.ts`, `tests/ui/de-anon-banner.test.ts`.

## 6. Remaining commits

The next commits are replayed in dependency order. Commits that depend on the
deferred monolith wiring are **on hold** until the dedicated extraction lands;
they are listed here so nothing is forgotten.

| Order | Commit | Subject | Status / notes |
|---|---|---|---|
| 3 | `c17e25f` | extract reveal, render and style modules | **done** (`094a0db`) |
| 4 | `ce69525` | split service-worker and content-script monoliths | **partially done** (`9498d3e`); monolith wiring deferred |
| 5 | `1a3b787` | unify settings application and re-theme chip | on hold; content-script monolith |
| 6 | `c4f184c` | finish service-worker split into policy modules | on hold; depends on #4 |
| 7 | `fae0464` | extract preview-resolver | on hold; content-script monolith |
| 8 | `21fbae6` | split popup model | on hold; enterprise popup state |
| 9 | `f2b0d16` | split options model | on hold; enterprise options state |
| 10 | `e7ea5e5` | content-script entry registration test | on hold; expects refactor entry |
| 11 | `ed5ed81` | extract page location and adapter selection | on hold; eight adapters |
| 12 | `3258c0e` | extract review overlay controller | on hold; enforcement callbacks |
| 13 | `ad2fdf2` | extract paste flow controller | on hold; drop/IME/fail-closed |
| 14 | `142f018` | extract settings sync and storage listeners | on hold; managed-policy refresh |
| 15 | `5e6bdd4` | drop unused imports | on hold |
| 16 | `2bcd596` | split offscreen modules | next; keep rule hit recorder and custom labels |
| 17 | `f64d3ba` | split scripts/model/release modules | next; keep SBOM/signing/release gates |
| 18 | `3fcf75c` | split background router/secrets/activity | on hold; company-rule schema v2, signatures, LKG |

## 7. Invariants that every step must preserve

- Managed policy > local > defaults. `loadSettings()` must return effective
  settings and `saveSettings()` must strip locked fields.
- Exactly one `paste` listener, one `drop` listener, one `beforeinput` listener
  and one content-script message listener per page.
- Exactly one `chrome.runtime.onMessage`, `onInstalled`, `onStartup` and
  `onAlarm` registration per concern in the service worker.
- Vault writes go through the encryption path; a locked vault is never
  overwritten with plaintext.
- Audit events are metadata-only; no prompt, response, or original PII.
- Eight bundled hosts plus policy-provided custom hosts remain in the manifest
  and in `DEFAULT_CURATED_URLS`.
- Company-rule bundles keep schema v2/v1 migration, signature verification,
  last-known-good rollback and ReDoS limits.
- SBOM, Sigstore signing and release packaging remain functional.
