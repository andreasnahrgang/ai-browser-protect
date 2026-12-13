<!-- doc-face: evidence -->
# Test strategy and coverage gates

## Layers

Current measured baseline: **1,648 Jest tests in 179 suites**, **93 Rust tests**, **170 Go tests**, and **18 Playwright harness tests**. `TEST_REPORT.md` is the generated record.

CI runs in cost tiers so the private repository stays inside its included
Actions minutes; the tiers, estimates, and push rules are in
[ci-minutes-budget.md](ci-minutes-budget.md).

| Layer | What it covers | Command | CI job | Blocking |
|---|---|---|---|---|
| Static | TypeScript, Svelte, docs/claims, permissions, privacy boundary, extension ID | `tsc`, `check:svelte`, `check:docs`, `check:permissions`, `check:privacy-boundary`, `check:extension-id` | validate | yes |
| SAST | JavaScript/TypeScript, Go, YAML, Dockerfile security rules | `semgrep scan --config p/default --severity ERROR` | sast | yes (ERROR) |
| Unit/component | Shared logic, content scripts, background, offscreen, UI helpers | `npm test` | validate | yes |
| Native unit | Rust crate and Go native host | `npm run test:rust`, `go test ./...` | validate, go, Windows verify | yes |
| Integration | Managed policy precedence, vault/OS wrap, audit chain, message validation, round-trip | Jest integration suites | validate | yes |
| Dynamic smoke | Built extension loads, service worker works, closed-shadow UI, temporary profile | `npm run test:e2e:harness` | dast | yes |
| Policy fixture | Managed policy survives a raw local write on the exact origin | `npm run test:test6` | manual / pilot | pilot gate |
| Live provider | Real ChatGPT/Claude/Gemini DOM and accounts | `docs/release/smoke-test-checklist.md` | manual | pilot gate |
| Penetration test | Adversarial review of the extension and native host | external | #90 | before GA |

## Coverage gates

Jest measures `src/**/*.ts` (tests themselves excluded) whenever it runs with `--coverage`.
`npm run test:coverage` is the local entry point; `validate:ci` runs it in CI.

### Global

| Metric | Gate | Current (2026-11-26) |
|---|---:|---:|
| Statements | 80% | 82.24% |
| Branches | 65% | 68.28% |
| Functions | 80% | 82.96% |
| Lines | 82% | 85.25% |

### Critical modules

| Module | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| `shared/managed-policy.ts` | 80 | 35 | 65 | 80 |
| `background/message-validation.ts` | 85 | 35 | 80 | 85 |
| `background/vault-autolock.ts` | 95 | 95 | 95 | 95 |
| `shared/identity-vault.ts` | 85 | 35 | 95 | 85 |
| `shared/crypto/vault-crypto.ts` | 90 | 30 | 95 | 90 |
| `shared/crypto/os-vault-key.ts` | 90 | 10 | 95 | 90 |
| `shared/page-protection-status.ts` | 95 | 80 | 95 | 95 |
| `shared/regex-safety.ts` | 95 | 95 | 95 | 95 |
| `shared/url-matching.ts` | 85 | 45 | 95 | 90 |
| `shared/audit/audit-log.ts` | 80 | 20 | 95 | 80 |
| `shared/adapter-health.ts` | 90 | 18 | 100 | 90 |
| `background/custom-sites.ts` | 95 | 70 | 100 | 95 |
| `shared/rule-test-console.ts` | 95 | 40 | 100 | 95 |
| `shared/enforcement.ts` | 95 | 20 | 100 | 95 |
| `shared/rule-diagnostics.ts` | 95 | 14 | 100 | 95 |
| `offscreen/rule-hit-recorder.ts` | 95 | 90 | 100 | 95 |
| `shared/rule-lifecycle.ts` | 85 | 25 | 95 | 85 |
| `shared/signed-policy.ts` | 90 | 35 | 85 | 90 |
| `background/signed-policy-sync.ts` | 90 | 30 | 95 | 90 |
| `shared/admin-policy.ts` | 85 | 25 | 95 | 85 |
| `shared/company-rule-bundle.ts` | 70 | 20 | 95 | 70 |
| `shared/company-rule-schema.ts` | 80 | 20 | 95 | 80 |
| `background/company-secrets-sync.ts` | 85 | 35 | 95 | 85 |

The per-file branch gates are intentionally close to today's numbers. They stop regression without
pretending that error paths and corrupted-storage branches are fully covered. Raising them is
welcome; lowering one requires a reason in the PR and a note here.

## Rules for changes

1. New critical security or data-path module: add a per-file threshold in `jest.config.js`.
2. New message type, policy field, or vault path: add a unit test in the same PR.
3. New workflow or CI gate: add a guard test that reads the workflow/config, so removing the gate
   fails a test.
4. A flaky test is fixed or quarantined with an issue; it is not deleted to make the gate green.
5. Coverage is a floor, not a target. A 100% file can still have wrong assertions.

## Gaps this strategy does not cover

- Real provider DOM changes; the live smoke checklist and the adapters' fixtures cover the known
  contracts, not tomorrow's.
- Model quality and false-positive/false-negative rates; benchmarks are separate (`benchmark:*`).
- Every Windows/macOS/Linux version and every MDM product; the pilot runs the platform matrix.
- OS keystore behaviour on locked/roaming profiles; the Go provider tests cover the happy path and
  the passphrase fallback covers failure.
- Penetration testing and social engineering; #90 remains the real pen test.
- Accessibility beyond `check:svelte`; WCAG work is #103.

## Artifacts

CI uploads `coverage/` (lcov + JSON + text summary), `TEST_REPORT.md`, the Semgrep SARIF reports,
the signed build, and the SBOM. `TEST_REPORT.md` is generated by `npm run test:report`; it records
the measured Jest, Rust, Go, and TypeScript results.
