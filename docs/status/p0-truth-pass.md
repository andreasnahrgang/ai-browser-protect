# P0 truth pass — 2026-11-26

Purpose: reconcile the program board with what the repository actually contains. The board showed
38 items in **Ready**, including P0 items that were already delivered by #14–#25 and their
follow-up PRs. A board that claims undone P0 work is as misleading as a document that claims
unimplemented features.

This pass is evidence-based. An item is **Done** only when the acceptance criteria have code, tests,
or a released document, and the linked PR is merged.

## Done — close on the board

| Issue | Feature | Evidence |
|---|---|---|
| #26 | A1 Chrome managed policy | `manifest.json` `storage.managed_schema`, `schemas/managed-policy.json` in `dist/`, managed > local > defaults in `src/shared/managed-policy.ts`; `tests/shared/managed-policy.test.ts`, `tests/background/service-worker-policy.test.ts`; PR #175 and the automated Test 6 (#190) |
| #27 | A2 Locked settings | `stripLockedSettings`, UI lock list, `ManagedPolicyNotice`; tests in `tests/shared/managed-policy.test.ts`; PR #175 |
| #46 | C1 Hash-chained audit log | `src/shared/audit/`, `scripts/audit-verify.js`; `tests/shared/audit-log.test.ts`, `audit-cli.test.ts`; PR #187 |
| #47 | C2 Privacy IDs / redaction | Content-free event schema, HMAC actor/device IDs, content-smuggling tests; PR #187 |
| #57 | D3 Protected/unprotected status | `src/shared/page-protection-status.ts`, chip levels; `tests/shared/page-protection-status.test.ts`; PR #184 |
| #59 | D5 Exact-origin matching | `src/shared/url-matching.ts`, `docs/security/url-matching.md`; origin tests; PR #180 |
| #64 | E1 Vault encryption at rest | AES-256-GCM envelope, PBKDF2 wrap, OS keystore wrap; PR #186, #192; `docs/security/vault-encryption.md` |
| #68 | E5 Privacy boundary | `PRIVACY.md`, threat model v2, DPIA draft, claim matrix; PR #186, #187, #189 |
| #84 | H1 Threat model v2 | `docs/security/threat-model-v2.md`; linked from README |
| #85 | H2 Permission minimization/audit | `scripts/check-extension-permissions.js`, `docs/release/chrome-permissions.md`; CI `check:permissions` |
| #113 | K6 Docs-as-code/claim matrix | `scripts/check-docs.js`, generated `TEST_REPORT.md`, `docs/status/claim-matrix.md`; PR #189 |
| #117 | L2 Company/policy/NMH tests | Company-secrets and managed-policy tests; Go NMH tests; PR #178, #187, #192 |
| #137 | DLP-3 Status and fail-closed | Page status plus managed `failClosed`; PR #184; `docs/security/protection-status.md` |
| #72 | F4 Code signing/checksums | CI now produces SHA-256 and keyless Sigstore bundles for the ZIP and SBOM; `docs/release/verifying-artifacts.md` |
| #91 | H8 SBOM/provenance | CycloneDX SBOM from Syft plus Sigstore bundles in the package job; `docs/release/verifying-artifacts.md` |
| #121 | L6 CI/CD/signing/provenance | Validate/go/scans pipelines plus signed build artifacts; `docs/release/verifying-artifacts.md` |
| #86 | H3 Sender/origin validation | `src/background/message-validation.ts` checks `sender.id`, URL context, per-type permissions, and payload shape; `tests/background/message-validation.test.ts` |
| #38 | B3 Regex/ReDoS protection | RE2-only engines, 2,048-character patterns, 5,000 rules, match/span/input/time caps, ReDoS corpus in Rust/Go/Jest; `docs/security/regex-safety.md` |
| #88 | H5 SAST/DAST/scans | Semgrep `p/default` ERROR gate + warning SARIF, Playwright extension harness, existing dependency/license/secret scans; `docs/security/sast-dast.md` |
| #116 | L1 Test strategy/coverage gates | Global 80/65/80/82 plus per-file gates for policy, validation, vault, audit, regex, origin; `docs/status/test-strategy.md` |
| #40 | B5 Atomic apply/LKG/rollback | Whole-bundle validation, LKG cache, explicit rollback, WASM atomic replace; `docs/security/company-rule-bundles.md` |
| #36 | B1 Rule schema v2 | `src/shared/company-rule-schema.ts` migrates v1 to v2; managed policy and Go host accept v2; metadata validation; tests |
| #92 | H9 ACL/least privilege | Installer ACL for `%ProgramData%`, optional rules service account with file-scoped write, Windows integration test; `docs/security/least-privilege.md` |
| #37 | B2 Rule validation CLI/dry-run/conflicts | Strict bundle validation, RE2 dry run, overlap classification, synthetic corpus, CI smoke; `docs/security/rule-validation.md` |
| #39 | B4 Rule signing and key rotation | Ed25519 signatures, `PG-SIG-1` key-aware format, trusted key ring, rotation runbook, unknown/retired key rejection; `docs/security/rule-signing.md` |
| #34 | A9 Fleet inventory/compliance report | Redacted per-user status snapshot with version/policy/sync/signature fields, `REPORT_STATUS`/`GET_STATUS`, MDM reader; `docs/security/fleet-inventory.md` |
| #33 | A8 Admin CLI/policy simulator/diff | Validate/sign/verify/diff/simulate, redacted diff, sample tenant, CI smoke; `docs/security/policy-admin.md` |
| #30 | A5 Signed policy bundles | Host-verified Ed25519 bundle, key ID, expiry, rollback counter; extension storage/precedence; `docs/security/signed-policy.md` |
| #31 | A6 Kill switch/emergency revoke | `killSwitch` policy disables protection, clears rules/alarm, critical audit event; `docs/security/kill-switch.md` |
| #41 | B6 Rule lifecycle/four eyes | Draft/review/approve/publish/retire, hash-chained ledger, self-approval rejection; `docs/security/rule-lifecycle.md` |
| #42 | B7 Distribution/offline grace | MDM inline, NMH local, NMH HTTPS fetch with signature; 168h LKG; `docs/security/rule-distribution.md` |
| #43 | B8 Rule status/diagnostics/hit counters | Per-rule counters, last sync/error count, local options card; `docs/security/rule-diagnostics.md` |
| #44 | B9 Custom entity types end-to-end | Custom label through Rust, placeholders, overlay, diagnostics; `docs/security/custom-entity-types.md` |
| #32 | A7 Enforcement modes/per-site policy | assistive/warn/block, exact-host policy map, locks, audit; `docs/security/enforcement-modes.md` |
| #56 | D2 Bypass resistance | Paste/drop/IME/context-menu interception, warn/block, fail-closed, audit; `docs/security/bypass-resistance.md` |
| #45 | B10 Rule test console | Local synthetic sample, matches/placeholders, no upload/audit; `docs/security/rule-test-console.md` |
| #58 | D4 Additional sites/custom domains | Four new adapters, policy customSites, per-origin grant and dynamic registration; `docs/security/site-coverage.md` |
| #62 | D8 Adapter health/canary | Local per-host input checks, missing-input audit, options view; `docs/security/adapter-health.md` |
| #61 | D7 OS coverage | CI Chromium + Go on Windows/macOS/Linux, Windows installer; `docs/status/browser-os-matrix.md` |

## Partial — keep open, do not mark Done

| Issue | Feature | What is missing |
|---|---|---|
| #60 | D6 Browser coverage | Chromium automated on three OS; branded Chrome/Edge need a manual packaged-install smoke; Firefox ESR optional/not validated |
| #23 | E1/E5 vault encryption and privacy boundary | Engineering work is done and the DPO/legal review package is prepared (`docs/security/dpo-review-package.md`); sign-off is pending |
| ISO27-1…12 | ISO 27001 P0 work packages | Governance, risk register, SoA, audit, management review, certification are not started |

## Epics — keep open

| Issue | Why |
|---|---|
| #3 | Epic 0: documentation truth is largely done, but other Phase-0 evidence remains |
| #4 | Epic 1: its P0 children (#36/#38/#40/#86/#92) are done; the epic stays open for phase-1 follow-through |
| #8 | Epic 5: E1 is done; E2–E4 are open P1 work |

## Board actions

1. Close the Done rows with a comment linking this document and the evidence.
2. Keep the Partial rows in **Ready** with a comment naming the missing criterion.
3. Keep the ISO 27001 P0 work packages in **Ready**; they are non-code governance work.
4. Keep the epics open until their children close.
5. Re-run this pass before the next pilot gate; the signed-release work is now Done.

## Rule for future passes

- A closed P0 needs a linked PR, test, or released document, not a verbal “done”.
- A partially delivered item stays open with a one-line missing criterion.
- Board status is part of the evidence trail; it must not contradict the claim matrix.
