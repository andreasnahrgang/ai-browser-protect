# Test Report — Privacy Guardrail

**Latest gate:** Phase 6/7 refactoring run, 2026-10 (full `validate:ci`); PR 1 phases R0–R2 + T0/T5 recorded 2026-11-01 — see below
**Version:** package.json version 0.5.0
**This report is maintained by hand.** It states what the current validation runs actually report — no projected numbers, no claims without a matching command.

## Phase R0 baseline (refactor/phase-plan)

Recorded on the `refactor/phase-plan` branch before any refactoring change of the plan documented in `.opencode/plans/refactoring-plan.md` (decision approval 2026-10-28). Locally executed (`npx jest --config jest.config.js --coverage`):

| Metric | Value |
|--------|-------|
| Suites | **85 passed** (83 previous + `tests/protocol/golden-messages`, `tests/release/manifest-contract`) |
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

## Executive summary

| Suite | Command | Result |
|-------|---------|--------|
| Main Jest suite (unit/integration) | `npm test` | 83 suites, **967/967 passed** |
| Svelte component tests | `npm run test:components` | 2 suites, **7/7 passed** |
| Rust/WASM | `npm run test:rust` | **90/90 passed** |
| Svelte + TypeScript checks | `npm run check:svelte` | 0 errors, 0 warnings |
| ESLint / Prettier | `npm run lint` / `npm run fmt:check` | 0 errors, 0 warnings; all files formatted |
| Full CI gate | `npm run validate:ci` | exit 0 |

Everything above is produced by `npm run validate:ci` on the last gate run; the workflow (`.github/workflows/ci.yml`) runs the same gate, plus the Intune packaging workflow builds the native messaging host on Windows.

## Coverage

Collected via `npm test -- --coverage` against `src/**`:

| Metric | Value |
|--------|-------|
| Statements | 77.99% |
| Branches | 63.68% |
| Functions | 78.36% |
| Lines | 80.23% |

A coverage ratchet (`coverageThreshold` in `jest.config.js`) holds the CI gate at the recorded baseline rounded down (77 / 63 / 78 / 79). Coverage below those numbers fails the gate; the numbers rise as coverage work continues, but are never lowered.

The weakest areas are the larger content-script orchestration file and parts of `e2e/live` harness code. The Phase 4 refactoring extractions (status orchestration, conversation scope, NER labels/chunking) created class seams for that reason — they are testable targets even though the seams do not yet all have direct unit tests.

## What the tests cover (highlights)

- **Round-trip behavior**: paste intercept → detection → review overlay → anonymized insert → response observation → de-anonymization banner resolve/back-hydrate.
- **Rust pipeline**: regex recognizers, DE/AT structured patterns with checksum validation, context boosting, span merging, company-secret rule matching and precedence, external-NER span admission (byte offsets), pipeline config parsing.
- **Company Secrets**: `WASM update_company_rules` rule injection, precedence (structured regex > company secrets > NER/generic regex), tenant sync/host message handling, cache fallback, malformed-payload rejection.
- **System compatibility**: auto-disable on critical memory, low-memory override, re-enable after auto-disable, critical modal presentation/dedup, system-check restore busy-guard, re-run.
- **Content script correctness** (regression suites from the Phase 1 fix round): composer-lookup reporting, critical modal dispose/Escape/focus, GenericAdapter caret-preserving insert, de-anon banner claim rollback and copy-failure handling, overlay manual-mark placement from the recorded selection offset, clipboard-interceptor payload validation.
- **Svelte components**: Toggle switch semantics, Segmented radiogroup behavior, ProtectionStatusCard pill rendering, resource-summary display and CPU-fallback fallback note.

## Known gaps (stated, not hidden)

- `src/content/content-script.ts` itself has no direct unit tests — it is thin glue since the Phase 4 extractions, but its init flow and `applySettingsChange` are only covered indirectly via the classes they call.
- The status orchestration and conversation-scope seams (Phase 4 extractions) do not yet have dedicated unit-test files; their logic is exercised through upstream suites only.
- Live-site e2e (`scripts/run-live-e2e.js` and `e2e/harness`) requires a real Chrome with a loaded extension; nothing in this report proves live-site behavior — only the local harness predictions.

## Performance notes

The figures previously published here (20–70 ms detection, exact model load times, memory numbers) were reported from one machine at one point in time and were not reproducible from this repository's gate, so they are no longer stated as facts. `npm run benchmark:openpii` exists for open-dataset quality measurement; timing claims should come from its output, per machine.
