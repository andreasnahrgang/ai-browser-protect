<!-- doc-face: evidence -->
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
| 5 | `2bcd596` | `7f99911` | split offscreen span/label/chunk/detection modules | 1 file (`paste-interceptor`, deferred) | TypeScript PASS; 125 suites / 1315 tests PASS |
| 6 | `f64d3ba` | `85d1973` | split model conversion, release and benchmark modules | 3 scripts | 22 script suites / 113 tests PASS |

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

### 4.5 `2bcd596` — offscreen split

- Offscreen modules (`ner/spans`, `label-maps`, `span-merge`, `chunk-detection`,
  `fallback-spans`, `text-fold`) were accepted.
- `src/content/paste-interceptor.ts` was kept on the B2B version because the
  refactor moved `composedTarget`/`editableHostOf`/`saveSelection` into
  `paste-target.ts` and `paste-selection.ts`, while B2B’s interceptor contains
  enforcement, fail-closed, drop and IME handling. The extracted helper files
  are present but not wired yet.

### 4.6 `f64d3ba` — scripts/benchmark split

- The refactor wrappers were accepted; the moved implementations now live in
  `fp16-model-conversion.js`, `ner-model-preparation.js`,
  `onnx-external-data-conversion.js`, `q4f16-python.js`,
  `release-contents.js` and `terms-template.js`.
- The three B2B nosemgrep annotations for `spawnSync` were carried into the new
  modules (`fp16-model-conversion.js`, `ner-model-preparation.js`,
  `onnx-external-data-conversion.js`).
- Benchmark imports were updated to the new `benchmark/` path by the refactor
  move; no `src/benchmark` references remain.

## 5. Verification after step 6

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit -p tsconfig.json` | PASS (exit 0) |
| Jest suites | `npm test -- --runInBand` | **128 / 128 passed** |
| Jest tests | `npm test -- --runInBand` | **1324 / 1324 passed** |
| Coverage | `npm run test:coverage -- --runInBand` | PASS; statements 84.27 %, branches 72.83 %, functions 83.63 %, lines 86.99 % |
| Documentation gate | `npm run check:docs` | PASS (81 Markdown files) |
| Permission audit | `npm run check:permissions` | PASS (public and enterprise) |
| Privacy boundary | `npm run check:privacy-boundary` | PASS |

Added tests from the refactor: `tests/shared/storage-feedback.test.ts`,
`tests/ui/overlay-model.test.ts`, `tests/ui/de-anon-banner.test.ts`,
`tests/offscreen/chunk-planning.test.ts`, `tests/offscreen/ner-span-merging.test.ts`,
`tests/scripts/convert-onnx-external-data.test.js`,
`tests/scripts/openpii-corpus-sampling.test.js`,
`tests/scripts/openpii-download-client.test.js`.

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
| 16 | `2bcd596` | split offscreen modules | **done** (`7f99911`); paste-interceptor deferred |
| 17 | `f64d3ba` | split scripts/model/release modules | **done** (`85d1973`) |
| 18 | `3fcf75c` | split background router/secrets/activity | on hold; company-rule schema v2, signatures, LKG |

## 6.1 Deferred work package (must be a separate branch/PR)

The following work is intentionally not part of this branch. It needs a
function-level extraction, not a file-level cherry-pick, because the enterprise
line added behaviour to the same functions the refactor extracted.

**Background (`service-worker.ts`, 1,107 lines)**

1. Extract the message switch into `message-router.ts` or a new
   `enterprise-message-router.ts`.
2. Move the local `initializeCompanySecrets`/`runCompanySecretsSync`/alarm
   handling into `company-secrets-lifecycle.ts`.
3. Move the storage-change reaction into `settings-reaction.ts`.
4. Move `isSupportedPageUrl`, `recordSupportedPageActivity`,
   `clearSupportedPageActivity` into `supported-page-activity.ts`.
5. Move `persistWarmupOutcome`/`warmUpLocalAiFromActivity` into
   `local-ai-warmup.ts`.
6. Keep exactly one `chrome.runtime.onMessage`, `onInstalled`, `onStartup`,
   `onAlarm`, `tabs.onActivated`, `tabs.onUpdated` and `storage.onChanged`
   registration.
7. Add a test that asserts listener registration count and that
   `registerBackgroundMessageRouter()` is called once.

**Content (`content-script.ts`, 1,379 lines)**

1. Adopt `page-location.ts` for the eight adapters and `preview-resolver.ts`.
2. Adopt `review-overlay-controller.ts` and thread the enforcement callbacks
   (`blocksOriginalPaste`, `requiresPasteConfirmation`, audit reasons) through
   the controller.
3. Adopt `paste-flow.ts` and keep drop/IME/fail-closed handling in
   `paste-interceptor.ts`; delete the duplicate `new PasteInterceptor` wiring.
4. Adopt `settings-sync.ts` and keep the managed-policy refresh path.
5. Add a test that asserts exactly one `paste`, `drop` and `beforeinput`
   listener and that a settings message applies theme to the status chip.

**Options/Popup**

1. Distribute the enterprise stores/actions from `options-model.svelte.ts` into
   the refactor per-domain models (`policy`, `audit`, `enforcement`, `vault`,
   `rules`, `adapter-health`).
2. Extend `popup/models/protection-model.ts` with `managed`, `composerMatch`,
   `pageProtection` and vault-lock state.
3. Update `AuditCard`, `EnforcementCard`, `ManagedPolicyNotice`,
   `AdapterHealthCard`, `RuleDiagnosticsCard` and `RuleTestCard` to consume the
   split models.
4. Keep managed-policy locks visible and enforced; do not expose a local-only
   write path.

**Why deferred**

A file-level cherry-pick of these commits either deletes enterprise controls or
creates duplicate listeners/interceptors. The safe path is the function-level
extraction above, with the invariant tests added first.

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
- Four bundled hosts plus policy-provided custom hosts remain in the manifest
  and in `DEFAULT_CURATED_URLS`.
- Company-rule bundles keep schema v2/v1 migration, signature verification,
  last-known-good rollback and ReDoS limits.
- SBOM, Sigstore signing and release packaging remain functional.

---

## 8. Monolith extraction progress

Branch: `refactor/enterprise-monolith-split` (from the integration branch).

### Step 1 — supported page activity, icon and warm-up

Done:

- New `src/background/supported-page-activity.ts` owns the exact-origin
  `isSupportedPageUrl()` and the last-foreground-supported-tab state.
- `offscreen-lifecycle.ts` no longer keeps a second copy of that state; it
  re-exports the supported-page helpers for existing callers and uses
  `recentForegroundSupportedPageActivityAt()` for idle scheduling.
- `icon-manager.ts` now uses the exact-origin check instead of
  `curatedUrls.some(startsWith)`.
- `service-worker.ts` imports `recordSupportedPageActivity()` and
  `persistWarmupOutcome()` from `local-ai-warmup.ts`, and
  `updateActiveTabIcon()`/`updateIcon()` from `icon-manager.ts`.
- Removed the duplicate local state (`lastSupportedPageActivityAt`,
  `lastSupportedPageActivityTabId`, `activityWarmupInFlight`) and the local
  `isSupportedPageUrl`, `hasRecentForegroundSupportedPageActivity`,
  `persistWarmupOutcome`, `warmUpLocalAiFromActivity`,
  `recordSupportedPageActivity`, `updateActiveTabIcon` and `updateIcon`.
- Added `tests/background/supported-page-activity.test.ts` covering exact
  origin matching and activity state.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **129 suites / 1327 tests PASS** |
| `tests/background/supported-page-activity.test.ts` | **3 / 3 PASS** |

Remaining in this extraction:

1. Move the offscreen lifecycle state and functions into
   `offscreen-lifecycle.ts` (single `offscreenBusyCount`/idle timer).
2. Move company-secrets initialization, sync and alarm handling into
   `company-secrets-lifecycle.ts`.
3. Move the settings storage-change reaction into `settings-reaction.ts`.
4. Split the message switch into a router and add listener-count invariant
   tests.

### Step 2 — offscreen lifecycle and system-check orchestration

Done:

- `offscreen-lifecycle.ts` is now the single owner of creation promise,
  handshake promise, busy count, idle timer, last-activity timestamp and the
  canceled-request set.
- Added `rememberCanceledDetection()` / `consumeCanceledDetection()` to that
  module so the cancellation marker no longer lives in the service worker.
- `service-worker.ts` now imports `withOffscreenOperation()`,
  `ensureOffscreen()`, `closeOffscreenBestEffort()`,
  `scheduleOffscreenIdleUnload()`, `cancelOffscreenBestEffort()`,
  `canceledResponse()` and the cancellation helpers.
- Removed the duplicate offscreen functions and state from `service-worker.ts`.
- Reused `system-check-orchestrator.ts` for `collectPassiveSignals()`,
  `ensureSystemCheckResult()` and `reconcileSystemCheckWithSettings()` instead
  of keeping a second copy in the service worker.
- `persistResolvedNerModel()` remains in the service worker because it is an
  enterprise-only model-resolution side effect, not part of the lifecycle
  module.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **129 suites / 1327 tests PASS** |
| `tests/background` + `tests/system-check` | **12 suites / 96 tests PASS** |

### Step 3 — company-secrets lifecycle and settings reaction

Done:

- New `src/background/company-secrets-lifecycle.ts` owns the
  `CompanySecretsSync` instance, the disable path, initialization, lazy sync
  after a worker restart, and the fleet-status publication.
- The service worker keeps one shared `chrome.alarms.onAlarm` listener and
  delegates the `company-secrets-sync` branch to
  `runCompanySecretsSync()`. This preserves the existing single-listener
  contract and the recovery test.
- New `src/background/settings-reaction.ts` owns:
  - managed-policy changes (`policy.changed` audit, broadcast, runtime
    re-evaluation),
  - signed-policy changes,
  - vault session-key changes (auto-lock schedule/clear),
  - local settings changes (offscreen teardown tiers, vault auto-lock touch,
    active-tab icon).
- Removed the duplicate storage listener, the local broadcast/merge helpers and
  the now-unused imports from `service-worker.ts`.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **129 suites / 1327 tests PASS** |
| `tests/background` + `tests/system-check` | **12 suites / 96 tests PASS** |

### Step 4 — message router

Done:

- `src/background/message-router.ts` now owns the complete enterprise message
  switch: sender validation, detection, cancellation, NER status, warm-up,
  feedback, adapter health, custom sites, system check, audit query/verify/
  export, vault activity and the `PII_RESULT` handshake.
- The old base router's `canceledDetectionIds` set was removed; the router uses
  `rememberCanceledDetection()` / `consumeCanceledDetection()` from
  `offscreen-lifecycle.ts`.
- `persistResolvedNerModel()` moved into the router.
- `service-worker.ts` is now 128 lines: registration only plus install/startup,
  alarm, tab and session-storage-access wiring.
- Added `tests/background/service-worker-wiring.test.ts`, which asserts exactly
  one `onMessage`, `onInstalled`, `onStartup`, `onAlarm` and
  `storage.onChanged` registration.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **133 suites / 1358 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; statements 86.05 %, branches 74.38 %, functions 84.58 %, lines 88.85 % |
| `tests/background/service-worker-wiring.test.ts` | **1 / 1 PASS** |
| `tests/background/message-router.test.ts` | **14 / 14 PASS** |
| `tests/background/offscreen-lifecycle.test.ts` | **5 / 5 PASS** |

The background extraction is complete. Remaining deferred work is the
content-script and options/popup extraction described in section 6.1.

### Step 5 — content adapter selection and preview resolver

Done:

- New `src/content/page-location.ts` owns the eight adapters and
  `normalizeConversationUrl()`.
- Adapter matching is now exact-host for all eight bundled sites. A policy
  custom host whose name merely contains `chatgpt.com` or `claude.ai` falls
  back to `GenericAdapter`; it cannot inherit a vendor adapter by substring.
- New `src/content/preview-resolver.ts` owns the preview-only replacement
  factory and keeps the enterprise `effectiveEntityLabel()` custom-label path.
- `content-script.ts` imports both modules and no longer carries the local
  adapter switch or preview factory.
- Added `tests/content/page-location.test.ts` covering all eight adapters,
  lookalike hosts and URL normalization.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **131 suites / 1339 tests PASS** |
| `tests/content/page-location.test.ts` | **11 / 11 PASS** |

### Step 6 — content settings sync

Done:

- New `src/content/settings-sync.ts` owns the unified `applySettings()` path,
  the `SETTINGS_UPDATED` / `GET_PAGE_PROTECTION_STATE` message handling and the
  `chrome.storage.onChanged` listener.
- The storage listener re-reads through `loadSettings()` (managed policy on
  top) instead of applying the raw local `newValue`; a local write cannot
  override enterprise policy in the tab.
- Vault and session-key changes use `reloadVaultFromStorage()` with the
  encrypted vault state, not the old raw-record path.
- `content-script.ts` now wires `createSettingsSync({...})` and keeps only the
  page-specific callbacks (interceptor, clipboard, chip, activity, vault
  reload, composer match).
- Added `tests/content/settings-sync.test.ts` covering apply, message
  handling, managed re-read, vault/session reload and system-check chip
  updates.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **134 suites / 1364 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; statements 86.1 %, branches 74.44 %, functions 84.68 %, lines 88.94 % |
| `tests/content/settings-sync.test.ts` | **6 / 6 PASS** |

Content script size: 1,379 → **1,233 lines**.

### Step 7 — review overlay and paste flow

Done:

- New `src/content/review-overlay-controller.ts` owns the complete overlay
  lifecycle: filtered spans, vault vs. legacy anonymization, vault persistence
  and `VaultLockedError` handling, placeholder emission, feedback, allowlist
  conflict handling and the options deep link.
- Enterprise enforcement is preserved through deps:
  `pasteOriginal(text, reasonCode)` for the enforced path and
  `pasteOriginalDirect(text)` for the cancel path that has already enforced
  policy. The controller cannot accidentally double-audit a cancel.
- New `src/content/paste-flow.ts` owns `PasteInterceptor` construction,
  scanning indicator lifecycle and the bypass/fail-closed callbacks. The
  content script keeps the audit and policy decisions in its deps.
- `content-script.ts` now wires both controllers and no longer contains the
  local `new PasteInterceptor(...)` block or `showReviewOverlay()`.
- Added `tests/content/review-overlay-controller.test.ts` (4 cases) and
  `tests/content/paste-flow.test.ts` (3 cases).

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **136 suites / 1371 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; statements 85.73 %, branches 74.2 %, functions 83.98 %, lines 88.5 % |
| `tests/content/review-overlay-controller.test.ts` | **4 / 4 PASS** |
| `tests/content/paste-flow.test.ts` | **3 / 3 PASS** |

Content script size: 1,233 → **1,060 lines**.

### Step 8 — activity reporter

Done:

- `src/content/activity-reporter.ts` now owns the supported-page activity
  heartbeat, the visibility/blur/pagehide transitions and the throttle state.
- `content-script.ts` uses `createActivityReporter(() => Boolean(settings?.enabled))`
  for the settings-sync deps and for `init()`.
- Removed the local `activityListenersStarted`, `lastActivityHeartbeatAt`,
  `reportSupportedPageActivity`, `reportUserActivity`, `reportVisibility` and
  `startSupportedPageActivityHeartbeat`.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **136 suites / 1371 tests PASS** |

Content script size: 1,060 → see current line count in the branch.

### Step 9 — status chip controller

Done:

- New `src/content/status-chip-controller.ts` owns:
  - `PageStatusChip` creation and refresh,
  - `derivePageProtectionStatus` inputs (`composerMatch`, system status,
    NER status, paste-blocked),
  - composer lookup reporting and `probeComposer()`,
  - critical Local AI modal,
  - background system-status read and safe NER probe,
  - fail-closed paste-blocked state.
- `content-script.ts` wires `createStatusChipController({ getSettings, hasAdapterInput })`
  and uses it from settings sync, paste flow, init and the init-failure path.
- `settings-sync` now receives `statusChip.chip`, `statusChip.refresh`,
  `statusChip.setSystemStatus` and `statusChip.composerMatch`.
- The local DOM `showIndicator` implementation was replaced by the shared
  `page-indicator` with a theme-aware wrapper.
- Added `tests/content/status-chip-controller.test.ts` (6 cases).

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **137 suites / 1377 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; statements 85.55 %, branches 73.97 %, functions 83.93 %, lines 88.31 % |
| `tests/content/status-chip-controller.test.ts` | **6 / 6 PASS** |

Content script size: 1,023 → **846 lines**.

### Step 10 — options allowlist/blocklist models

Done:

- Added `src/options/allowlist-model.ts`, `src/options/blocklist-model.ts`
  and `src/options/list-error.ts`.
- `options-model.svelte.ts` now composes both models through the existing
  enterprise `saveAndBroadcast` path. Managed-policy precedence and audit
  emission stay in `saveAndBroadcast`; the models only produce setting patches.
- Removed the local allowlist/blocklist stores and methods from the model.
- Added `tests/options/allowlist-blocklist.test.ts` covering cross-list
  conflicts, add/remove, and category updates.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **138 suites / 1381 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; statements 85.43 %, branches 73.89 %, functions 83.74 %, lines 88.24 % |
| `tests/options/allowlist-blocklist.test.ts` | **4 / 4 PASS** |

Options model size: 852 → **814 lines**. Remaining options/popup domains need
the same treatment, with the enterprise stores kept in the parent model until
their own modules exist.

### Step 11 — options Local AI and settings actions

Done:

- Added `src/options/local-ai-model.ts`, `src/options/local-ai-debug-model.ts`,
  `src/options/debug-fixtures.ts` and `src/options/settings-actions-model.ts`.
- `local-ai-model.ts` keeps the B2B managed-state refresh through an optional
  `refreshSettings` hook. When supplied by the parent model, warming up,
  enabling/disabling Local AI and rerunning the system check refresh both
  `settings` and `managed`; the standalone module still works with the
  refactor defaults.
- `options-model.svelte.ts` composes `localAi.model` and `settingsActions`;
  the local system-compatibility/warm-up functions and the local debug
  fixtures were removed.
- The existing `saveAndBroadcast` path stays in the parent, so
  `policy.changed` audit events and managed locks are unchanged.
- Added `tests/options/local-ai-model.test.ts` and
  `tests/options/settings-actions-model.test.ts`.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **140 suites / 1388 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; statements 85.16 %, branches 73.25 %, functions 83.8 %, lines 88.03 % |
| `tests/options/local-ai-model.test.ts` | **5 / 5 PASS** |
| `tests/options/settings-actions-model.test.ts` | **2 / 2 PASS** |

Options model size: 814 → **582 lines**.

### Step 12 — options vault model

Done:

- Extended `src/options/vault-model.ts` from the base refactor into the full
  B2B vault model:
  - encrypted vault state and lock state,
  - OS-keystore wrap/availability/provider,
  - passphrase set/change/remove, unlock, OS unlock, lock and reset,
  - record update/delete, export/import, clear-unpinned,
  - audit events for encrypted/unlocked/locked/exported/reset.
- `options-model.svelte.ts` composes `vault.model` and uses
  `vault.refreshVaultState()` / `vault.refreshOsKeyStatus()` in init and the
  storage listener.
- The enterprise `saveAndBroadcast` path stays in the parent for vault settings.
- Added `tests/options/vault-model.test.ts` covering lock, refresh, passphrase
  paths, OS availability, record persistence, export/import and clear-unpinned.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **141 suites / 1396 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; statements 84.94 %, branches 73.06 %, functions 83.82 %, lines 87.82 % |
| `tests/options/vault-model.test.ts` | **8 / 8 PASS** |

Options model size: 582 → **409 lines**.

### Step 13 — options audit model

Done:

- Added `src/options/audit-model.ts` with:
  - `auditEvents`, `auditVerification`, `auditBusy`,
  - `refreshAudit()`, `verifyAudit()`, `exportAudit()`, `clearAudit()`,
  - `setAuditEnabled()`, `setAuditRetentionDays()`, `setAuditMaxEntries()`.
- `options-model.svelte.ts` composes `...audit`; the local audit stores and
  functions were removed.
- The audit model still calls `saveAndBroadcast`, so managed locks and
  `policy.changed` audit remain in the parent path.
- Added `tests/options/audit-model.test.ts` covering query, verify, export,
  clear and settings writes.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **142 suites / 1401 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; branches 73.03 %, functions 83.93 %, lines 87.9 % |
| `tests/options/audit-model.test.ts` | **5 / 5 PASS** |

Options model size: 409 → **348 lines**. Managed policy remains in the parent
model until a dedicated policy model lands.

### Step 14 — options policy and rules models

Done:

- Added `src/options/policy-model.ts`:
  - owns the `managed` store,
  - `refresh()` reads `loadSettingsWithManaged()`, applies effective settings
    and exposes the managed-policy state.
- `options-model.svelte.ts` delegates `refreshSettings` and the managed storage
  listener to `policy.refresh()`.
- Added `src/options/rules-model.ts`:
  - rule diagnostics,
  - adapter health,
  - clear rule hits,
  - local rule test through the detection pipeline,
  - custom-site permission grant and sync.
- The storage listener still observes the rule/adapter keys and delegates to
  the rules model.
- Added `tests/options/policy-model.test.ts` and
  `tests/options/rules-model.test.ts`.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **144 suites / 1406 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; branches 72.96 %, functions 83.97 %, lines 87.94 % |
| `tests/options/policy-model.test.ts` | **1 / 1 PASS** |
| `tests/options/rules-model.test.ts` | **4 / 4 PASS** |

Options model size: 348 → **267 lines**.

### Step 15 — options enforcement and popup navigation/categories

Done:

- Added `src/options/enforcement-model.ts` for `setEnforcementMode()` through
  the shared `saveAndBroadcast` path.
- Added `src/popup/models/navigation-model.ts`,
  `src/popup/models/status-pill.ts` and
  `src/popup/models/categories-model.ts`.
- `popup-model.svelte.ts` now composes navigation and categories, re-exports
  the shared types (`TabId`, `TabDefinition`, `StatusPill`, `StatusTone`,
  `DetectionCategory`, `DetectionCategoryId`) and delegates category
  apply/toggle/set/restore to the model.
- Added `tests/popup/navigation-categories-model.test.ts`.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **145 suites / 1410 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; branches 73.02 %, functions 84.28 %, lines 88.03 % |
| `tests/popup/navigation-categories-model.test.ts` | **4 / 4 PASS** |

Popup model size: 582 → **531 lines**.

### Step 16 — popup vault and protection models

Done:

- Added `src/popup/models/vault-model.ts` (extended from the base refactor
  with `vaultLocked`).
- Added `src/popup/models/protection-model.ts`,
  `src/popup/models/ner-status-model.ts` and
  `src/popup/models/detection-config.ts`.
- `popup-model.svelte.ts` now composes both models:
  - vault lock/count and memory/replacement settings,
  - enabled/WASM/NER/system/composer state,
  - NER warm-up/refresh/render and page-protection lookup.
- Managed policy remains in the parent model and is set during `init()` before
  the protection model is initialized. The protection model uses the
  already-loaded settings (`getSettings()`), so it cannot bypass managed
  precedence.
- Added `tests/popup/vault-model.test.ts` and
  `tests/popup/protection-model.test.ts` (the latter reused from the refactor
  branch and still passes against the B2B model).

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **147 suites / 1422 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; branches 73.23 %, functions 84.62 %, lines 88.2 % |
| `tests/popup/vault-model.test.ts` | **3 / 3 PASS** |
| `tests/popup/protection-model.test.ts` | **9 / 9 PASS** |

Popup model size: 531 → **355 lines**.

### Step 17 — popup settings and test models

Done:

- Added `src/popup/models/settings-model.ts`:
  - minConfidence/debug/clipboard stores,
  - NER model choice and choices,
  - options/external links,
  - settings writes through `saveAndBroadcast`; debug writes directly.
- Added `src/popup/models/test-model.ts`:
  - test input/run state/result/run count/feedback counts,
  - detection run with allowlist/threshold/NER formatting,
  - run-mock alias,
  - feedback clear + stats refresh.
- `popup-model.svelte.ts` composes both models. Protection/Test receive `nerModel`
  lazily from the settings model, avoiding a circular initialization while
  keeping the settings model as the single NER-model owner.
- Added `tests/popup/settings-model.test.ts` and
  `tests/popup/test-model.test.ts`.

Verification:

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **149 suites / 1430 tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; branches 73.2 %, functions 84.67 %, lines 88.69 % |
| `tests/popup/settings-model.test.ts` | **5 / 5 PASS** |
| `tests/popup/test-model.test.ts` | **3 / 3 PASS** |

Popup model size: 355 → **258 lines**. All popup domains are now extracted.
