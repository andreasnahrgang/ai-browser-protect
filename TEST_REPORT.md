# Test Report — Privacy Guardrail

**Latest gate:** local validation run on 2026-11-25 (Jest + component suites + Rust/WASM + static checks + production build). Go host tests were run separately; Windows VM lifecycle checks remain an operator step (see the C6 section), and the release-strict gate still needs live site-fixture captures and prepared BardsAI assets (see the C7 section).
**Version:** package.json version 0.6.0
**This report is maintained by hand.** It states what the current validation runs actually report — no projected numbers, no claims without a matching command.

The date-stamped phase sections below are historical records of their own gate runs. The Executive summary and Coverage sections describe the latest run.

## Company Secrets C7: documentation and release (2026-11-24)

Recorded on `feat/company-secrets-core` after C7: product framing, privacy policy, threat model, architecture, release guide, user limitations, changelog, the store listing, the release-strict tracked-pack boundary, and version `0.6.0`.

**Environment:** macOS (darwin/arm64), Node 22.22.3, npm 10.9.8, cargo 1.99.0, wasm-bindgen 0.2.129. `$HOME/.cargo/bin` on `PATH`.

| Gate | Command | Result |
|------|---------|--------|
| Full CI | `npm run validate:ci` | **exit 0** |
| Main Jest suite | included above | **182 suites, 2376/2376 passed** |
| Svelte component suite | included above | **11 suites, 104/104 passed**; 43/43 components reachable |
| Statements / Branches / Functions / Lines | included above | **96.4% / 88.88% / 97.98% / 98.0%** (ratchet 96.3/88.7/97.8/97.9) |
| Rust | included above | **101 passed** |
| Company Secrets pack contract | included above | starter pack and fixtures valid; signature verified |
| Permission and privacy-boundary audits | included above | exit 0; permission set unchanged |
| Version alignment | included above | `0.6.0` in `package.json`, `package-lock.json`, and `manifest.json`; expected tag `v0.6.0` |
| Production build | included above | exit 0 (bundle-size warnings only) |
| Go host | `cd native-messaging-host && go test ./...` | 28 passed (re-run 2026-11-25 after the metadata-pattern check) |
| Release-strict | `npm run validate:release-strict` | **not fully run here**: four site fixtures have never been captured from a live page and the prepared BardsAI assets are absent. Both are release inputs, not Company Secrets code. The Company Secrets steps it adds pass on their own. |

C7 additions verified by tests:

| Behavior | Test surface |
|----------|--------------|
| `release-strict` fails when a tenant pack is tracked, even when renamed or moved out of `packs/` | `tests/scripts/validate.test.js` (`release-strict tracked pack boundary`, 4 cases) |
| The starter pack, contract fixtures, and the documented legacy sample are permitted | same suite |
| A legacy `{ "rules": [...] }` tenant file without `schemaVersion` is still recognized by shape | same suite |
| Unrelated JSON, non-JSON paths, and intentionally unparseable fixtures do not false-positive | same suite |

Public-boundary sweep (C7-10):

- No tracked `.pem`, key, keystore, or credential file, and no `BEGIN PRIVATE KEY` block in tracked content.
- No tracked tenant/company pack outside the starter pack, the contract fixtures, and the documented legacy sample; the check matches pack shape rather than path, so a renamed or relocated tenant pack still fails.
- No tracked `.private-docs/`, `docs/issues/`, `.model-sources/`, `generated/`, or `dist/` path.
- No analytics, telemetry, or crash-reporting dependency; the manifest permission set is unchanged (`nativeMessaging`, `storage`, `offscreen`, `alarms`) and its rationale needs no edit.
- No partner artifact, `d-fine` integration, reseller, marketplace, or admin console. The only mentions of those terms are the ADR's explicit rejections and a starter-pack test that asserts no `d-fine` string appears.

Documentation consistency pass: the starter pack's delivery policy now matches the shipped behavior. The Chrome extension neither bundles nor activates the starter pack; the native host delivers it as managed policy, and the Intune package uses it as the default `-RulesPath`. The Chrome Web Store listing targets `0.6.0`, describes Company Secrets in user terms, keeps the same permission justifications, and its pre-submission version check now names `0.6.0`.

## C7 follow-up: compatibility and host metadata hardening (2026-11-25)

Two gaps found while auditing the C7 tree against the ADR and schema:

- `minExtensionVersion` was validated and documented but never enforced at runtime. The host cannot check it (it does not know the extension version), so the extension now rejects an otherwise valid pack whose minimum is above the running manifest version, keeps the last known good rule set, reports `PACK_UNSUPPORTED`, and ignores an incompatible cached pack. Unparseable extension versions are treated as compatible so a bad manifest read cannot silently disable managed rules; an unparseable minimum fails closed.
- The Go host checked that v2 metadata fields were present but not that they matched the schema patterns. `keyId` is joined into a `trusted-keys` path, so a pack could point that join outside the trust root. `packId`, `packVersion`, and `keyId` are now pattern-checked before use, matching `pack-validation.ts`.

| Behavior | Test surface |
|----------|--------------|
| A pack requiring a newer extension is rejected, keeps the last known good set, and reports `PACK_UNSUPPORTED` | `tests/background/company-secrets/company-secrets-sync.test.ts` (`fail-closed trust`) |
| An incompatible cached pack is ignored instead of run | same suite |
| Minimum-version comparison covers patch/minor/major, prerelease tags, unparseable inputs, and the fail-closed direction | `tests/shared/company-secrets/pack-validation.test.ts` (9 cases + 2) |
| A v2 pack with a path-like `packId`, `packVersion`, or `keyId` is rejected before the trusted-key join | `native-messaging-host/main_test.go` (`TestLoadPackFromRejectsInvalidV2Metadata`) |

After the change, `npm run validate:ci` is exit 0 on the same tree (182 suites / 2376 tests; 11 component suites / 104 tests; coverage above the ratchet), `go test ./...` passes, and `npm run check:company-packs` still verifies the starter signature.

## Phase R0 baseline (refactor/phase-plan)

Recorded on the `refactor/phase-plan` branch before any refactoring change of the plan documented in `.opencode/plans/refactoring-plan.md` (decision approval 2026-10-28). Locally executed (`npx jest --config jest.config.js --coverage`):

| Metric | Value |
|--------|-------|
| Suites | **85 passed** (83 previous + `tests/shared/protocol/golden-messages`, `tests/release/manifest-contract`) |
| Tests | **1002/1002 passed** (967 previous + 35 new protocol/manifest tests) |
| Statements | 77.99% |
| Branches | 63.68% |
| Functions | 78.36% |
| Lines | 79.91% |

Scope note: this machine has no Rust toolchain (no cargo/wasm-bindgen-cli), so `test:rust`, `build:wasm`, and the full `validate:ci` gate were **not re-run** here; the numbers above are Jest-only and directly above the ratchet (77/63/78/79). The last verified full `validate:ci` remains the Phase 6/7 gate run.

## Phase R1.1 (commit `b35f37a`)

Deleted `src/shared/de-anonymizer.ts` (decision Q4: one restoration engine — `placeholder-resolver.ts`); all behavior expectations were ported to production-path tests, no case weakened. After the run:

| Metric | Value |
|--------|-------|
| Suites | **84 passed** (one deleted with its module) |
| Tests | **998/998 passed** |
| Statements | 77.02% / Branches 63.14% / Functions 78.16% / Lines 79.22% — above ratchet |

Scope note unchanged: Jest-only on this machine; full `validate:ci` still requires the Rust toolchain.

## Phase R1 (commits `b35f37a` … `0888660`)

R1.1 (`b35f37a` + `4a1f7b4`): deleted `src/shared/de-anonymizer.ts` (decision Q4); behaviors ported to production-path tests, no case weakened. R1.2: dead mock-era exports/UPS removed. R1.3: `PLACEHOLDER_REGEX` single source + new `regex-utils.ts`. R1.4: named storage-key constants at every cross-module site. R1.5 (`0e5651c`): `ner-model-catalog.json` is the single NER source of truth consumed by runtime, packaging script, and tooling. R1.6 (`8cc19a1`): self-test naming + synthetic-pool sample. R1.7 (`980fec7`): managed-policy schema contract tests. R1.8 (`0888660`): dead-code gate test (verified to fire on a seeded offender). After the R1 phase:

| Metric | Value |
|--------|-------|
| Suites | **84 passed** |
| Tests | **985/985 passed** |
| Statements | 77.02% / Branches 63.14% / Functions 78.16% / Lines 79.22% — above ratchet |

## Phase R2 + T5 (commits `d64c289` … `380fa69`)

R2.1 (`d64c289`): `ReRunSystemCheckResponse` got its own `'RE_RUN_SYSTEM_CHECK'` discriminant (plan finding C3); golden tests now allowlist the only legal duplicated discriminant form (request/response mirror pairs). R2.2 (`086a3c4`): ad-hoc background replies typed (`OperationAcknowledged`, `DismissCriticalLocalAiModalResponse`, `BackgroundOperationError`) and the `asMessage()` tolerant guard wired at all three `onMessage` entry points with a runtime `MESSAGE_DISCRIMINANTS` registry kept in sync by a golden test. R2.3 (`5be663f`): the WASM bridge validates every returned span against the `PiiSpan` contract and fails closed on malformed output (22 test cases). R2.4 (`0322baa`): `OPEN_OPTIONS_PAGE` opens only the extension's own options page (URL allowlist resolved from `chrome.runtime` at check time). R2.5 (`f8a1fd3`): canceled-detection tombstones moved to one shared module (`detection-tombstones.ts`). R2.6 (`83136dd`): NER status equality includes `timings` (plan finding C9), pinned directly on the equality seam. T5 (`380fa69`): canonical repo URL sweep (decision Q2 — origin wins, mirror kept in `public-source-boundary.md` + `github-repo-settings.md`) and a permanent doc-references guard (Q2 rule + relative markdown links must resolve). After R2 + T5:

| Metric | Value |
|--------|-------|
| Suites | **89 passed** |
| Tests | **1046/1046 passed** |
| Statements / Branches / Functions / Lines | ratchet still green (77/63/78/79 thresholds) |

Notable R2 reliability gates: the golden protocol suite grew to cover the renamed discriminant, the three ad-hoc ack shapes, registry-sync, and `asMessage()` pass/reject behavior; the bridge validation suite (`tests/offscreen/wasm-bridge.test.ts`) exercises 15 malformed span shapes and multibyte byte-offset semantics; the allowlist suite (`tests/background/open-options-page.test.ts`) covers allowed bare/query/hash forms and 7 rejection cases.

Scope note unchanged: this machine has no Rust toolchain, so these adds are Jest-only; the full `validate:ci` gate (Rust/WASM included) ran last during Phase 6/7 and needs a re-run on a toolchain machine before merge of the follow-up PRs.

## Company Secrets baseline (pre-refactor, 2026-11-19)

Recorded on `feat/company-secrets-core` (branched from `refactor/r3` at `d5b6613`) before any Company Secrets core-concept change. This is the reference the C0 contract tests and every later phase compare against.

**Environment:** macOS (darwin/arm64), Node 22.22.3, npm 10.9.8, cargo 1.99.0, wasm-bindgen 0.2.129, Go 1.27.1. The full gate was run locally with `$HOME/.cargo/bin` on `PATH`; without it, `build:wasm` and `test:rust` cannot run.

| Gate | Command | Result |
|------|---------|--------|
| Full CI | `npm run validate:ci` | **exit 0** |
| Main Jest suite | included above | **174 suites, 2222/2222 passed** |
| Svelte component suite | included above | **10 suites, 90/90 passed** |
| Statements / Branches / Functions / Lines | included above | **96.26% / 87.88% / 97.95% / 97.91%** (ratchet 95/86/97/97) |
| Rust | included above | **92 passed** |
| Production build | included above | exit 0 (bundle-size warnings only) |

### Current behavior matrix (must be preserved through C1)

| Behavior | Current contract | Owner |
|----------|------------------|-------|
| Source order | Native host `GET_RULES` first; cache only when the host did not answer with a list | `src/background/company-secrets-sync.ts` |
| Authoritative empty | `success: true, rules: []` clears the active set and purges the cache | same |
| Host failure | Falls back to cache; the cache age is not refreshed | same |
| Cache expiry | `maxCacheAgeHours` (default 168) expires and purges the cache | same |
| Cache identity | SHA-256 fingerprint of the sync config; a mismatch purges the cache | same |
| Rule boundary | Drops non-objects, unsupported entity types, non-string fields, non-finite priority, non-boolean `enabled`, over-length patterns | same |
| Regex authority | JS `RegExp` is a hint only; every structurally valid rule is submitted and the Rust report prunes | `company-secrets-sync.ts` + `crate/src/regex_recognizers.rs` |
| Report safety | Stale batch tokens, mismatched `accepted + rejected` totals, and errored reports are ignored | `company-secrets-sync.ts` |
| Provenance | Every rule is currently tagged `source: 'intune'`, including cache reads — known gap fixed in C4 | `company-secrets-sync.ts` |
| Entity types | `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`, `CUSTOM_SECRET` | `src/shared/protocol/company-secrets.ts` |
| Host limits | 1 MiB request, 4 MiB rules file, 1,000 rules, 512-char pattern | `native-messaging-host/main.go` + protocol |
| Priority | Company rules merge after structured regex, before NER/generic regex | `crate/src/merger.rs` |
| Demo policy | Four rules in `native-messaging-host/company-secrets.json`, all priority 150 | host package |

**Known gaps recorded by the plan:** no pack metadata, no default starter pack, no signature/trust chain, no status surface, no `displayLabel`/context/allowlist, `replacementTemplate` carried but not applied, Windows-only host, no large-pack prefilter.

## Company Secrets C4: status and UI (2026-11-22)

Recorded on `feat/company-secrets-core` after C4 (status persistence, popup line, options card). C1–C3 were validated when they landed; this section records the gate that closes C4.

**Environment:** macOS (darwin/arm64), Node 22.22.3, npm 10.9.8, cargo 1.99.0, wasm-bindgen 0.2.129, Go 1.27.1. `$HOME/.cargo/bin` on `PATH` for the WASM and Rust steps.

| Gate | Command | Result |
|------|---------|--------|
| Full CI | `npm run validate:ci` | **exit 0** |
| Main Jest suite | included above | **182 suites, 2351/2351 passed** |
| Svelte component suite | included above | **11 suites, 102/102 passed**; 43/43 components reachable |
| Statements / Branches / Functions / Lines | included above | **96.38% / 88.57% / 97.96% / 98.00%** (ratchet 96.2/88.4/97.7/97.8) |
| Rust | included above | **93 passed** |
| Production build | included above | exit 0 (bundle-size warnings only) |

C4 states verified by tests:

| State | Popup line | Options card |
|-------|------------|--------------|
| Unconfigured (no host, no pack) | hidden | says no local sync has completed |
| Working | `10 rules · v1.0.0 · 5m ago` (ok) | pack, signature, count, last sync |
| Host missing, no cache | `host not installed` (muted) | host/source facts |
| Cache fallback | `cached · v1.0.0 · 3h old` (muted); title names the missing host | cache age |
| Invalid signature | `signature invalid` (danger) | signature and last error |
| Rejected pack | `pack rejected` (danger) | last error with bounded code |
| Revoked pack/key | `revoked` (danger); active rules and cache cleared | no active rules |
| Runtime rule rejections | `N rejected` (danger) | index, reason, and pattern per rejection |
| Host error | `host error` (danger) | last error with bounded code |
| Empty tenant | `no rules` (muted) | zero active rules |

The status record is content-free: host state, source, pack identity/version, signature state, counts, rejection metadata (index, pattern, reason), timestamps, bounded error code/text, and cache age. It carries no pasted text, prompt, response, or matched value. `GET_COMPANY_SECRETS_STATUS` is read-only (it never starts a sync), and the options page's local sample test runs in the page and is never stored or sent.

## Company Secrets C6: deployment hardening (2026-11-24)

Recorded on `feat/company-secrets-core` after C6 (ACLs, versioned pack
directories, atomic pointer, rollback, stronger Intune detection, package
contents, lifecycle procedure, deployment docs).

**Environment:** macOS (darwin/arm64), Node 22.22.3, npm 10.9.8, cargo 1.99.0,
wasm-bindgen 0.2.129, Go 1.27.1. This host has no PowerShell or Windows VM, so
the scripts were reviewed here and are syntax-checked by the
`build-company-secrets.yml` workflow on `windows-latest`; ACL, registry,
Intune, and uninstall behavior are verified by the documented VM procedure.

| Gate | Command | Result |
|------|---------|--------|
| Full CI | `npm run validate:ci` | **exit 0** |
| Main Jest suite | included above | **182 suites, 2359/2359 passed** |
| Svelte component suite | included above | **11 suites, 104/104 passed**; 43/43 components reachable |
| Statements / Branches / Functions / Lines | included above | **96.42% / 88.84% / 97.97% / 98.03%** (ratchet unchanged) |
| Rust | included above | **101 passed** |
| Go host | `cd native-messaging-host && go test ./...` | **28/28 passed** |
| Go static checks | `gofmt -l .`, `go vet ./...` | clean |
| Pack contract | included above | starter pack and fixtures valid; signature verified |
| Production build | included above | exit 0 (bundle-size warnings only) |

C6 work and its evidence:

| Work item | Implementation | Evidence |
|-----------|----------------|----------|
| C6-1 ACLs | `install.ps1` removes inheritance and grants SYSTEM/Administrators full control, Users read+execute, using language-neutral SIDs; applied before pack bytes land and again after the tree is complete | VM procedure step 2 (non-admin write denied); `icacls` command is in the script |
| C6-2 Versioned packs | `packs\<packId>\<version>\company-secrets.json` plus `packs\current.json`; host validates the pointer charset and fails closed on a malformed or dangling pointer | `TestResolvePackPathUsesCurrentPointer`, `TestResolvePackPathRejectsMalformedPointer`, `TestResolvePackPathFallsBackWithoutPointer` |
| C6-3 Rollback | install/verify/pointer-switch sequence; `-RollbackPackId`/`-RollbackVersion` re-verifies a staged v2 pack before repointing; failed verification leaves the previous pointer | `TestFailedUpgradeKeepsPreviousPackActive`, `TestPointerToTamperedPackFailsClosed`; VM procedure steps 4–5 |
| C6-4 Detection | `detection.ps1` checks registry state, pointer resolution, pack/pointer version agreement, signature shape, trusted `keyId`, legacy state, and finally runs the host's Ed25519 verification | script and VM procedure step 3 |
| C6-5 Packaging | `build-intune.ps1` stages host, manifest, selected pack + signature, starter reference, schema, trusted keys/revocations, lifecycle scripts, and SHA-256 `checksums.txt`; the host verifies the staged pack before the wrap | script; `checksums.txt` verification runs again in `install.ps1` |
| C6-6 Lifecycle | Automated pointer/tamper/failed-upgrade tests plus the Windows VM install/upgrade/rollback/uninstall procedure | Go suite above; `docs/release/company-secrets-deployment.md` |
| C6-7 Deployment docs | Package contents, Intune commands, return codes, ACL model, upgrade/rollback, detection rule, error codes, and lifecycle procedure | new `docs/release/company-secrets-deployment.md`; linked from the pack-authoring guide and README docs index |

The Windows lifecycle gate (G7) is not executable on this machine. It is
recorded here as an operator step rather than claimed as passed.

## Company Secrets C5: detection semantics (2026-11-23)

Recorded on `feat/company-secrets-core` after C5 (replacement templates, labels, context, allowlist, severity, prefilter, budgets). The gate was run on the final C5 tree; the only later edit is documentation.

**Environment:** macOS (darwin/arm64), Node 22.22.3, npm 10.9.8, cargo 1.99.0, wasm-bindgen 0.2.129, Go 1.27.1. `$HOME/.cargo/bin` on `PATH` for the WASM and Rust steps.

| Gate | Command | Result |
|------|---------|--------|
| Full CI | `npm run validate:ci` | **exit 0** |
| Main Jest suite | included above | **182 suites, 2359/2359 passed** |
| Svelte component suite | included above | **11 suites, 104/104 passed**; 43/43 components reachable |
| Statements / Branches / Functions / Lines | included above | **96.42% / 88.84% / 97.97% / 98.03%** (ratchet 96.3/88.7/97.8/97.9) |
| Rust | included above | **101 passed** |
| Production build | included above | exit 0 (bundle-size warnings only) |
| Pack contract | included above | starter pack and fixtures valid; signature verified |

C5 semantics verified by tests:

| Behavior | Test surface |
|----------|--------------|
| `replacementTemplate` expands `$1`/`${name}` captures in Rust; the expanded text reaches `anonymize`/`anonymizeWithVault` and the preview | `crate/src/regex_recognizers.rs`, `anonymizer*.test.ts`, `content-session` tests |
| Empty template keeps the vault placeholder path; templated spans add no vault record | anonymizer and vault suites |
| An expansion over the 1,000-character bridge limit falls back to the vault path instead of failing the run | Rust `oversized_expansion…` |
| `displayLabel` reaches the overlay without adding a fifth company entity type | Rust span test, `EntityRow.svelte.test.ts` |
| `context.keywords` + `window` gates matches, case-insensitively, inside/outside the window | Rust context test |
| `allowlist` suppresses an exact value for its rule only | Rust allowlist test |
| `severity` orders review items; no approval or blocking behavior changes | `overlay-model.test.ts` plus Rust precedence tests |
| `RegexSet` prefilter runs only matching patterns; results unchanged | Rust suite and starter-pack examples |
| Compile budgets reject over-budget rules with `compile budget exceeded` | Rust budget test and protocol contract test |
| Company rules stay above NER and generic regex, below structured PII | `crate/src/merger.rs` precedence tests |

Performance harness (`cargo test company_rules_performance_harness -- --nocapture`, unoptimized debug build, representative run; the test asserts a 5 s ceiling):

| Rules | 10 KB text | 100 KB text |
|-------|------------|-------------|
| 10 | 1.75 ms | 8.59 ms |
| 100 | 7.68 ms | 28.42 ms |
| 1,000 | 72.81 ms | 251.43 ms |

The 1,000-rule / 100 KB case is the documented budget target; the prefilter keeps it well below the assertion ceiling. Numbers are from a local debug build, not a release build, so they bound the test cost rather than claim production latency.

## Executive summary

All rows were run locally on 2026-11-25 as part of `npm run validate:ci`, except where noted.

| Suite | Command | Result |
|-------|---------|--------|
| Main Jest suite (unit/integration) | `npm test` | 182 suites, **2376/2376 passed** |
| Svelte component tests | `npm run test:components` | 11 suites, **104/104 passed** |
| Svelte render reachability | `npm run check:svelte-tests` | 43/43 components reachable |
| Svelte + TypeScript checks | `npm run check:svelte` | 0 errors, 0 warnings |
| ESLint / Prettier | `npm run lint` / `npm run fmt:check` | 0 errors, 0 warnings; all files formatted |
| Privacy boundary / permissions / coverage-denominator guards | `npm run check:privacy-boundary` / `npm run check:permissions` / `npm run check:coverage-denominator` | exit 0; all 137 runtime src modules in the report |
| Production build | `npm run build:ext` | exit 0 (bundle-size warnings only) |
| Rust/WASM | `npm run test:rust` | **101 passed** |
| Full CI gate | `npm run validate:ci` | **exit 0** |
| Release-strict gate | `npm run validate:release-strict` | **not fully run here** — needs live site-fixture captures and prepared BardsAI assets (see C7) |
| Go host | `cd native-messaging-host && go test ./...` | 28 passed (re-run 2026-11-25) |

The release-strict gate is the only local gap. Its site-fixture freshness check requires fixtures captured from real pages, and its strict extension build requires the prepared BardsAI model assets; neither input is present on this machine. The Company Secrets release checks it adds (pack contract and tracked-pack boundary) pass on their own. Windows host installation, ACL enforcement, and uninstall remain the C6 operator step.

## Coverage

Collected via `npm test -- --coverage` over the whole source tree on 2026-11-25. `collectCoverageFrom` in `jest.config.js` instruments every `src/**/*.ts` module (excluding declaration files), including ones no test imports, so an untested module counts against the gate instead of quietly shrinking the denominator. This run reports 137 runtime src modules; `npm run check:coverage-denominator` asserts that all of them appear in the generated report. `.svelte` files are compiled and covered by the separate component suite.

| Metric | Value |
|--------|-------|
| Statements | 96.40% |
| Branches | 88.88% |
| Functions | 97.98% |
| Lines | 98.00% |

The coverage ratchet is `coverageThreshold` in `jest.config.js` — that file is the source of truth for the current floors, so the values are not restated here. Coverage below a floor fails the gate; the floors rise as coverage work continues and are never lowered.

The lowest line coverage in this run sits in `src/shared/detection/pattern-matcher.ts` (88.2%), `src/offscreen/offscreen.ts` (91.0%), `src/content/site-adapters/site-adapter.ts` (91.1%), `src/content/ui/page-status-chip/page-status-chip.ts` (91.4%), and `src/content/interception/paste-interceptor.ts` (91.9%). The uncovered lines are narrow, not diffuse: `pattern-matcher.ts` misses only the zero-length-match guard (the `regex.lastIndex` bump that stops an infinite scan), `offscreen.ts` misses the early return for a type this document does not answer plus the `OFFSCREEN_PING` and `GET_NER_STATUS` replies, `site-adapter.ts` misses the `execCommand` insert fallbacks and the value-descriptor `else` branch, `page-status-chip.ts` misses the mounted `setTheme` re-render, message-equality branches and the `sessionStorage` guards, and `paste-interceptor.ts` misses the empty-selection paths, the disabled-preference restore insert and the canceled-detection cleanup. The decision seams around them all have direct unit tests.

## What the tests cover (highlights)

- **Round-trip behavior**: paste intercept → detection → review overlay → anonymized insert → response observation → de-anonymization banner resolve/back-hydrate.
- **Rust pipeline**: regex recognizers, DE/AT structured patterns with checksum validation, context boosting, span merging, company-secret rule matching and precedence, external-NER span admission (byte offsets), pipeline config parsing.
- **Company Secrets**: `WASM update_company_rules` rule injection, precedence (structured regex > company secrets > NER/generic regex), tenant sync/host message handling, cache fallback, malformed-payload rejection.
- **System compatibility**: auto-disable on critical memory, low-memory override, re-enable after auto-disable, critical modal presentation/dedup, system-check restore busy-guard, re-run.
- **Content script correctness** (regression suites from the Phase 1 fix round): composer-lookup reporting, critical modal dispose/Escape/focus, `insertTextCompat` caret-preserving insert, de-anon banner claim rollback and copy-failure handling, overlay manual-mark placement from the recorded selection offset, clipboard-interceptor payload validation.
- **Content session wiring**: `tests/content/session/content-session-wiring.test.ts` boots the module's session and drives adapter selection, state restoration, storage re-application, caller authorization, and the paste/review/clipboard callbacks; the confirm/cancel decisions are pinned separately in `content-session-confirm.test.ts`.
- **Message-protocol contracts**: `tests/shared/protocol/runtime-transport.test.ts` narrows every reply shape through the single transport seam — a top-level `error` on an otherwise well-formed reply and an unexpected reply shape both fold into the typed `{ok: false, error}` envelope produced by `backgroundOperationError()`, while a transport rejection propagates un-narrowed so callers can tell "handler failed" from "nobody answered". The background-initiated warm-up request shape is pinned in `tests/background/local-ai-runtime.test.ts`, which asserts the forwarded payload carries resolved options and the background owner scope rather than the caller-facing intent payload.
- **Documentation contracts**: `tests/release/doc-references.test.ts` pins the architecture doc's ownership and import-direction sentences (the widget-leaf `site-adapters` ban, the MAIN-world page patch's chrome-free imports, the single-module role-package exception), fails on a dead `src/...` mention in docs or source comments, and rejects any non-canonical repo URL. Both architecture pins were confirmed to fire on a seeded wording regression.
- **Svelte components**: Toggle switch semantics, Segmented radiogroup behavior, protection-status card pill rendering, and the popup/options cards (allowlist, blocklist, sensitivity, vault, system compatibility, debug system check).

## Known gaps (stated, not hidden)

- The model-backed Local AI detection path is exercised end to end only by the manual live suite; the default gate covers the regex/company-secret pipeline, the WASM bridge contract, and the offscreen provider seams.
- Live-site e2e (`scripts/e2e/run-live-e2e.js` and `e2e/harness`) requires a real Chrome with a loaded extension; nothing in this report proves live-site behavior — only the local harness predictions.
- The lowest-coverage files listed above keep uncovered fallback and error-transport branches; the gate proves the covered paths, not every failure branch.

## Performance notes

The figures previously published here (20–70 ms detection, exact model load times, memory numbers) were reported from one machine at one point in time and were not reproducible from this repository's gate, so they are no longer stated as facts. `npm run benchmark:openpii` exists for open-dataset quality measurement; timing claims should come from its output, per machine.
