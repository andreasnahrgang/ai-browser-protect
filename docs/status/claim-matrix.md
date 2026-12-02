# Claim Matrix — Documentation vs. Implementation

Purpose: every enterprise or compliance claim in this repository must map to code, a test, or a
tracked feature issue. Claims that map to nothing are removed or marked as planned.

| Field | Value |
|---|---|
| Snapshot | `aed940f` plus the documentation cleanup in #19 |
| Date | 2026-11-26 |
| Legend | **OK** = implemented and tested · **PARTIAL** = partially implemented · **MISSING** = not implemented · **REMOVED** = no longer claimed · **CONTRADICTED** = documentation contradicts code or another doc |

The `scripts/check-docs.js` guard fails CI on dead links, stale package-manager/script references,
unsupported certification claims, and a hand-edited test report.

## Current README claims

Each public claim and its evidence. The README is the marketing surface; this table is the
authoritative record of what it may say.

| Claim | Status | Evidence |
|---|---|---|
| Local PII detection and replacement | **OK** | `src/shared/`, `src/content/`, `src/offscreen/`; Jest suite |
| Review overlay and local restoration | **OK** | `src/ui/overlay/`, `src/ui/banner/`; Jest suite |
| Supported sites and exact-origin matching | **OK** | `src/content/site-adapters/`, `src/shared/url-matching.ts`, `docs/security/url-matching.md` |
| Optional identity vault with cross-session consistency | **OK** | `src/shared/identity-vault.ts`; `tests/shared/identity-vault.test.ts` |
| Vault encryption (passphrase + OS keystore) | **OK** | `src/shared/crypto/`, `native-messaging-host/oswrap_*`, `docs/security/vault-encryption.md` |
| Managed policy and locks | **OK** | `src/shared/managed-policy.ts`, `schemas/managed-policy.json`, `docs/release/managed-policy-test-plan.md` |
| Company rules through the NMH | **OK** | `native-messaging-host/`, Go tests, `native-messaging-host/README.md` |
| Native-host least privilege | **OK** | ProgramData ACL, optional rules service account, Windows install test; `docs/security/least-privilege.md` |
| Fail-closed paste gate | **OK (paste only)** | `src/shared/page-protection-status.ts`, `src/content/paste-interceptor.ts`, `docs/security/protection-status.md` |
| Local audit log (metadata only) | **OK** | `src/shared/audit/`, `scripts/audit-verify.js`, `docs/security/audit-log.md` |
| Sender-bound message validation | **OK** | `src/background/message-validation.ts` checks `sender.id`, URL context, and payload shape; `tests/background/message-validation.test.ts` |
| Regex safety and ReDoS limits | **OK** | RE2 engines, pattern/rule/match/input caps, 50 ms company-rule budget, ReDoS corpus; `docs/security/regex-safety.md` |
| SAST and DAST | **OK** | Semgrep `p/default` ERROR gate, warning SARIF, Playwright extension harness; `docs/security/sast-dast.md` |
| Test strategy and coverage gates | **OK** | Global and per-module gates in `jest.config.js`, CI coverage, `docs/status/test-strategy.md` |
| Atomic company-rule apply / LKG / rollback | **OK** | Whole-bundle validation, LKG cache, explicit rollback, WASM atomic replace; `docs/security/company-rule-bundles.md` |
| Company rule schema v2 and v1 migration | **OK** | `src/shared/company-rule-schema.ts`, Go `loadRules`, managed-policy fields; `docs/security/company-rule-bundles.md` |
| Rule validation CLI, dry run, and conflict detection | **OK** | `native-messaging-host/cmd/validate-rules`, `native-messaging-host/rules/`, synthetic corpus; `docs/security/rule-validation.md` |
| Signed company rules and key rotation | **OK** | Ed25519 detached signatures, key-aware `PG-SIG-1` format, trusted key ring, `rulesKeyId`; `docs/security/rule-signing.md` |
| Fleet inventory for MDM | **OK** | Redacted per-user `status.json`, `REPORT_STATUS`/`GET_STATUS`, whitelist validation, Intune reader; `docs/security/fleet-inventory.md` |
| Policy admin CLI and simulator | **OK** | `scripts/admin-cli.ts` validates with the extension validator; redacted diff; sample tenant; CI smoke; `docs/security/policy-admin.md` |
| Signed policy bundles enforced by the extension | **OK** | Host verifies signature/key ID/expiry/rollback; extension validates and applies when Chrome managed policy is absent; `docs/security/signed-policy.md` |
| Emergency kill switch | **OK** | `killSwitch` forces protection off, clears the rule matcher and alarm, and writes a critical metadata-only audit event; `docs/security/kill-switch.md` |
| Rule lifecycle and four eyes | **OK** | Draft/review/approve/publish/retire, distinct author/reviewer/approver, hash-chained ledger; `docs/security/rule-lifecycle.md` |
| Rule distribution and offline grace | **OK** | MDM inline, NMH local, NMH HTTPS fetch with signature; 168-hour LKG cache; `docs/security/rule-distribution.md` |
| Rule diagnostics and privacy-safe hit counters | **OK** | Per-rule IDs and integer counts, last sync/error count, local options card; `docs/security/rule-diagnostics.md` |
| Custom entity labels for company rules | **OK** | Custom label validated end-to-end through Rust, placeholders, overlay, diagnostics; `docs/security/custom-entity-types.md` |
| Company rule display labels | **OK** | `displayLabel` rides the rule and span wire and renders in the review overlay and rule test console; `tests/shared/custom-entity-types.test.ts`; ADR 0010 point 13 |
| Context narrowing and per-rule allowlists | **OK** | Enforced end to end in the Rust matcher, the Go host, and the extension; packs using them must declare `minExtensionVersion` 0.6.0, gated by the pack checker; `crate/src/regex_recognizers.rs`, `native-messaging-host/packs/packs.go`, `tests/shared/company-rule-bundle.test.ts`; ADR 0010 point 12 |
| Rule examples as a semantic authoring gate | **OK** | The pack checker fails a rule whose examples disagree with its pattern; `scripts/checks/check-company-packs.js`, `packs/fixtures/bad-examples.json`, `tests/scripts/check-company-packs.test.js` |
| Severity-driven review enforcement | **OK** | High-severity company-rule matches stay selected and cannot be deselected, retyped, or dismissed; `companySecrets.enforceSeverity` widens the lock to medium; `src/ui/overlay/overlay-model.ts`, `tests/ui/overlay-model.test.ts`; ADR 0010 point 13 |
| Signed pack installer and rollback | **OK** | `install-pack.ps1` stages the pack and `active.json` pointer; `install.ps1` auto-stages a signed `RulesPath`; `build-intune.ps1` fails a package without the verifying key; Windows CI runs `test-install.ps1`; `docs/release/company-secrets-deployment.md` |
| Pack lifecycle audit events | **OK** | `pack.applied` / `pack.rejected` ride the hash-chained audit log and the opt-in SIEM forwarding with lowercased `PACK_` reason codes; `src/shared/audit/types.ts`, `tests/background/company-secrets-sync.test.ts`; `docs/security/audit-log.md` |
| Configurable signed-policy sync interval | **OK** | `policySyncIntervalMinutes` (5-1440, default 60, policy-lockable) replaces the hardcoded 60-minute alarm; `tests/shared/managed-policy.test.ts`, `tests/background/service-worker-policy.test.ts`; `docs/security/kill-switch.md` |
| Enforcement modes and per-site policy | **OK** | assistive/warn/block, exact-host managed overrides, policy locks, audit reasons; `docs/security/enforcement-modes.md` |
| Bypass resistance (paste/drop/IME/context menu) | **OK (these paths only)** | Capture-phase paste/drop/beforeinput, warn/block, fail-closed; typing and direct DOM insertion remain out of scope; `docs/security/bypass-resistance.md` |
| Rule test console | **OK** | Local synthetic sample through the WASM matcher, no storage/upload/audit; `docs/security/rule-test-console.md` |
| Additional sites and policy custom domains | **OK (grant per origin, enterprise build)** | Policy `customSites`, dynamic registration after a per-origin user grant; custom hosts use the generic selector adapter — `scripting` and optional host permissions are enterprise-overlay-only; the four enterprise site adapters were removed when #220 restored the upstream four-host scope; `docs/security/site-coverage.md` |
| Adapter health canary | **OK** | Local per-host input checks, missing-input audit, options view; `docs/security/adapter-health.md` |
| Browser/OS coverage matrix | **PARTIAL (Chromium; Linux+Windows in CI, macOS on the developer machine; Chrome/Edge manual)** | CI `dast`/`go` matrices (Linux+Windows), Windows installer; branded Chrome/Edge need packaged manual smoke; `docs/status/browser-os-matrix.md`, `docs/status/ci-minutes-budget.md` |
| Release artifact signing and SBOM | **OK** | Keyless Sigstore bundles for the ZIP and SBOM, CycloneDX SBOM, SHA-256; `docs/release/verifying-artifacts.md` |
| No network egress for detection, telemetry, or audit | **OK** | `scripts/check-privacy-boundary.js`; the extension has no rule/audit network primitive; the optional NMH HTTPS rules fetch sends metadata only |
| SIEM forwarding (metadata-only, opt-in, via the NMH) | **OK (enterprise build)** | `AUDIT_BATCH` protocol + `siem` managed-policy block (`src/shared/managed-policy.ts`), NMH spool and webhook (`native-messaging-host/siem/`, `main.go`), export cursor with gap marker (`src/background/siem-export.ts`); ADR 0007 stage 2a; mTLS and CEF/OCSF remain open; `docs/security/audit-log.md` |
| Incident reporter | **MISSING** | ADR 0007; not implemented |
| OS-wrapped vault key / idle auto-lock | **OK** | DPAPI/Keychain/libsecret via NMH; idle alarm in the background; #185 |
| Typing / IME / drag-and-drop interception | **MISSING** | ADR 0003; `failClosed` covers paste only |
| Compliance certification (ISO, EU AI Act, KRITIS/BSI, SOC 2) | **MISSING** | No certification, audit report, or conformity assessment exists |

## Corrected documentation claims

The Phase-0 snapshot found false claims in the old README, `docs/ARCHITECTURE.md`, and
`docs/DEPLOYMENT_B2B.md`. The two latter files did not exist in the repository. This is what
happened to each claim.

| Former claim | Resolution | Evidence |
|---|---|---|
| "Enterprise-grade", "KRITIS/BSI-compliant", "EU AI Act high-risk ready" | **REMOVED** | README now states beta, assistive, not a compliance product; `check-docs` blocks the phrases |
| Links to `docs/ENGINE_API.md`, `docs/TRAINING_GUIDE.md`, `docs/DEPLOYMENT.md`, `docs/SBOM.md`, `docs/TROUBLESHOOTING.md` | **REMOVED** | Dead links deleted; README links only to files that exist; `check-docs` link gate |
| Uses `pnpm`, Git LFS, `pnpm run sbom`, `delivery:edge` | **REMOVED** | README uses npm and real scripts; `check-docs` blocks stale references |
| "983 tests, 100 % green" and a hand-written coverage/sign-off report | **REMOVED** | `TEST_REPORT.md` is generated by `npm run test:report`; no coverage/performance/compliance/sign-off sections |
| "Non-bypassable human oversight" | **REMOVED** from public docs | Product still does not intercept typing or drag-and-drop; ADR 0003 and `docs/security/protection-status.md` say so |
| "Immutable audit log" | **REMOVED** | Replaced with "tamper-evident hash chain with HMAC checkpoint; no external anchoring" |
| "OS-level encryption (DPAPI / Keychain)" | **OK** | AES-256-GCM with a passphrase-wrapped key and an optional DPAPI/Keychain/libsecret wrap via NMH; #185 |
| Intune OMA-URI `.../Extensions/{EXTENSION_ID}/companySecrets` | **REMOVED** | README documents the `3rdparty.extensions.<id>` namespace and says Intune must write registry values via platform script/custom OMA-URI |
| SIEM forwarder, incident reporter, signed CRX/SBOM as deployment facts | **REMOVED** | README and ADR 0007 mark them as not implemented |
| MIT license | **RESOLVED** | ADR 0009 keeps the repository under Apache-2.0; README, `package.json`, `LICENSE`, and `NOTICE` agree |

## Open contradictions and gaps

| # | Claim / gap | Status | Resolution |
|---|---|---|---|
| 1 | SIEM forwarding, batching, retry, spool, kill-switch | **MISSING** | ADR 0007 stage 2 |
| 2 | Typing, IME, and drag-and-drop interception | **MISSING** | ADR 0003 |
| 3 | Signed CRX and SBOM release artifacts | **OK** | ZIP + SBOM signed with keyless Sigstore, SHA-256, CycloneDX SBOM; CRX signing remains with the Chrome Web Store or the self-hosted key |
| 4 | `CHANGELOG.md` stops at public 0.5.0 and does not mention B2B changes | **PARTIAL** | The working repo's changelog now carries 0.6.0 with the B2B changes; the public repo still stops at 0.5.0 until the curated public push (`docs/developer/releasing.md`) |
| 5 | Real-account ChatGPT smoke test | **PARTIAL** | Automated Test 6 covers the policy regression; real-site smoke remains in the pilot checklist |
| 6 | DPO/legal sign-off for vault encryption and privacy docs | **PARTIAL** | Review package prepared (`docs/security/dpo-review-package.md`); DPO/legal decision pending under #23 |

## Rules for new documentation

1. Every claim about security, privacy, compliance, or test results must link to code, a test, or a
   tracked issue.
2. "Compliant", "certified", "guaranteed", "non-bypassable", and "100 %" are only allowed with a
   linked evidence artifact, or in a clearly negated sentence.
3. Referenced files and scripts must exist. CI fails on dead links and missing npm scripts.
4. `TEST_REPORT.md` is generated, never hand-edited.
5. Planned functionality is labelled **planned** or **not implemented** and linked to its issue.
