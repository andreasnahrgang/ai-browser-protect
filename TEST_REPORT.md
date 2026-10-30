# Test Report — Privacy Guardrail

**Latest gate:** Phase 6/7 refactoring run, 2026-10 (full `validate:ci`); Phase R0 baseline addendum, 2026-10-29 — see below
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
