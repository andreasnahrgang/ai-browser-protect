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

## 5. Verification after step 2

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit -p tsconfig.json` | PASS (exit 0) |
| Jest suites | `npm test -- --runInBand` | **122 / 122 passed** |
| Jest tests | `npm test -- --runInBand` | **1287 / 1287 passed** |

Added tests from the refactor: `tests/shared/storage-feedback.test.ts`.

## 6. Remaining commits

The next commits are replayed in dependency order. The large monolith split
(`ce69525`) must follow the independent shared/UI work, because the later
content and background commits depend on the modules it creates.

| Order | Commit | Subject | Notes |
|---|---|---|---|
| 3 | `c17e25f` | extract reveal, render and style modules | UI-only; must preserve enterprise page-status reasons |
| 4 | `ce69525` | split service-worker and content-script monoliths | Largest conflict; exactly one listener/interceptor wiring must survive |
| 5 | `1a3b787` | unify settings application and re-theme chip | Content-script only |
| 6 | `c4f184c` | finish service-worker split into policy modules | Background only |
| 7 | `fae0464` | extract preview-resolver | Content-script only |
| 8 | `21fbae6` | split popup model | Must keep enterprise policy/audit/vault state |
| 9 | `f2b0d16` | split options model | Must keep enterprise policy/audit/vault state |
| 10 | `e7ea5e5` | content-script entry registration test | Test-only |
| 11 | `ed5ed81` | extract page location and adapter selection | Must keep eight adapters |
| 12 | `3258c0e` | extract review overlay controller | Must keep enforcement callbacks |
| 13 | `ad2fdf2` | extract paste flow controller | Must keep drop/IME/fail-closed behaviour |
| 14 | `142f018` | extract settings sync and storage listeners | Must keep managed-policy refresh |
| 15 | `5e6bdd4` | drop unused imports | Trivial |
| 16 | `2bcd596` | split offscreen modules | Must keep rule hit recorder and custom labels |
| 17 | `f64d3ba` | split scripts/model/release modules | Must keep SBOM/signing/release gates |
| 18 | `3fcf75c` | split background router/secrets/activity | Must keep company-rule schema v2, signatures, LKG |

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
