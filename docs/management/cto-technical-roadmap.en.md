<!-- doc-face: internal -->
<!-- Internal: not part of the curated public repository release. -->
# Privacy Guardrail: Technical Roadmap for the CTO

| Field | Value |
|---|---|
| As of | December 4, 2026 |
| Product version | 0.6.0 (Public Beta); main state `6c5e885` after completion of the distribution wave |
| Audience | CTO; technical, planning-oriented |
| Basis | Project board (187 work packages, 78 done), claim matrix, CI budget document, ADRs 0001–0011 |
| Sibling document | `docs/management/executive-summary.md` (management, non-technical) |

## Short Summary for the CTO

The product is a three-stage local system: a TypeScript/Svelte browser extension (MV3), a
Rust/WASM detection engine (RE2-only, ReDoS budgets) with packed local NER models, and a
Go native messaging host for signed rule sets, OS keychain and SIEM spool. No component
sends content outside; a CI check enforces that. Windows distribution is complete and
machine-proven (Intune, MSI, offline bundle, rollback runbook with tested one-hour target,
host pre-check CLI for rule sets). The quality infrastructure carries 1,535 Jest tests, 162
Go tests and Rust tests in the pipeline with coverage gates, lint gate, SAST/DAST, Sigstore
signature and SBOM. The next development phase is operations and integration, not core
functions. A second go-to-market channel — distribution partners such as internet service
providers — is technically possible but depends on five deliberately parked work packages
and an open license decision; the prerequisites are in section 5 and are plannable.

## 1. Architecture State (What Is Done)

| Component | State | Evidence |
|---|---|---|
| Extension (MV3, Svelte) | Production-ready: policy > local > defaults, enforcement modes assistive/warn/block, fail-closed paste gate | 1,535 Jest tests, coverage gates, DAST matrix (Linux/Windows) |
| Detection (Rust/WASM + local NER models) | RE2-only with pattern/rule/match/time budgets; models packed, no network fetch | Rust tests in CI, privacy boundary check in the build |
| Native messaging host (Go) | Ed25519-signed rule sets (schema v2, keyId, expiry, rollback counter), trust-root filesystem, OS keychain (DPAPI/Keychain/libsecret), fleet status file, SIEM spool with bearer webhook (opt-in) | 162 Go tests, Windows installation integration test in CI |
| Distribution (Windows) | `.intunewin` (Intune, two-track with browser forced install via policy), MSI (WiX 6.0.2, SDDL ACLs, all eight native messaging registry keys, detection values), offline bundle with `SHA256SUMS`, `-verify` CLI for pre-checking | Silent install/reinstall/uninstall machine-proven (Windows runner), rollback timer under budget |
| Audit log | Hash chain + HMAC checkpoint, metadata only, offline verifier | Tamper test matrix, DPO review package updated for SIEM stage 2a |
| Vault | AES-256-GCM envelope, PBKDF2 (600,000 iterations), idle autolock, optional OS wrapping | Crypto tests, 0.5.0 migration test proven lossless |
| Supply chain | Semgrep SAST, dependency/secret scans, Sigstore-signed release ZIPs and SBOM (CycloneDX), claim matrix discipline in the build | CI chain; `docs/release/verifying-artifacts.md` |

Deliberate limits that are honestly named in customer conversations: no typing/drag-and-drop
(documented), SIEM still without mTLS (bearer, opt-in), no graphical administration console
(CLI + options cards only), interface monolingual English, enterprise installation Windows
only (stage 1; extension platform neutral).

## 2. Technical Roadmap by Work Stream

Status in each case from the board: **active** (Ready/In Progress), **planned** (Backlog,
P1), **parked** (deliberately deferred, P2, with trigger).

### 2.1 Detection Quality

| Step | Status | Dependency / planning risk |
|---|---|---|
| Benchmark gates in CI (OpenPIE corpus exists, only the gate is missing) | planned, small | Required before any tuning work, otherwise detection quality regresses unnoticed |
| Structured content: tier A Excel cells precise, tier B Word HTML, tier C-1 PDF pre-check | designed (`docs/status/dateien-weiterentwicklung.md`), own ADR planned | Tier A is a clean increment in the existing paste flow (2–3 weeks); C-2 (file interceptor) would be a product pivot and deliberately stays out |
| Multilingual detection (G2), context/custom recognizers (G6), drift/model cards (G5), performance budgets (G7) | planned | Order: gates → structure (A) → then G2/G6; per-tenant tuning (G3) and FP/FN feedback loop (G4) parked until pilot feedback |

### 2.2 Operations and Integration

| Step | Status | Dependency / risk |
|---|---|---|
| Reporting/dashboards (DLP-8) and fleet overview (C6-1) | planned | Prerequisite for security operations buyers; today only redacted single-device status + MDM reader |
| Incident reporting process (DLP-6) | planned | Only after the pilot is it clear which reporting channels customers actually want; SIEM forwarding already delivers the raw events |
| SIEM remainder: mTLS, CEF/OCSF formats (C5-Rest / INT-2) | planned | mTLS is a prerequisite for bank/authority pilots with central ingestion |
| SIEM connectors (Sentinel/Splunk/QRadar, INT-6), identity adapters (Entra/Okta, INT-4), policy mapper (Purview/Google, INT-3), integration gateway (INT-1) | parked | Channel for corporations with a security center; expectation: pilot validation before building |
| Graphical administration console (DLP-7) | partial (CLI + lifecycle exist, in review) | Open remainder: RBAC roles, publish UI, fleet view, audit view |

### 2.3 Platform and Interface

| Step | Status | Dependency / risk |
|---|---|---|
| macOS/Linux installation (stage 2) | documented as parked (`docs/status/os-coverage-weiterentwicklung.md`) with triggers: customer conversation > ~20 Apple devices, audit requirement, first Linux customer | Go basis is portable and remains maintained (`oswrap_darwin`/`oswrap_linux` green in CI); implementation estimate 2–3 weeks per platform after trigger |
| MSIX decision | open, deliberately after MSI field experience | AppContainer would renegotiate the ACL model and native messaging path conventions; WiX pinned to 6.0.2 (v7 requires the OSMF maintenance fee EULA, a license decision that is not made by tooling) |
| Interface German/English, WCAG 2.2 AA (J1/J2) | planned | Prerequisite for international and public tenders |
| Fuzzing (H6), E2E/chaos/upgrade test matrices (L3–L7) | planned | L7 (upgrade/rollback tests) partially prepared by the Windows integration test |

### 2.4 Security and Compliance Evidence

Externally driven: penetration test (H7) and security whitepaper (I5) — mind the lead time.
Internal: LGPL review of the ten SBOM components from the image processing library plus
five components without a clarified license statement (in the annex of the sibling
document); belongs to the legal package of the same wave.

## 3. Quality and Budget Figures the CTO Keeps in View

- **CI minutes:** around 60% of the 2,000-minute cycle consumed, driven by the debug series
  of the distribution wave. Levers: local WiX compile check before every MSI push (has
  already caught an error before the push), path narrowing of the pull request trigger for
  NMH-only changes. Rules: `docs/status/ci-minutes-budget.md`.
- **Test report:** generated automatically (`npm run test:report`), never by hand; state per
  merge in `TEST_REPORT.md`.
- **Board truth:** a card's status follows the issue state automatically
  (`tools/sync-project-board.sh`, every 6 hours); evidence rule: closed only with code,
  test or runtime evidence.
- **Statement discipline:** the claim matrix enforces evidenced public statements in the
  build; new customer promises go through it, otherwise the build fails.
- **Single-maintainer risk:** merges run through the gate, but knowledge sits with one
  person; ADRs 0001–0011 are the countermeasure.
- **Signing keys:** `PG_RULES_SIGNING_KEY`/`PG_RULES_PUBLIC_KEY` are not yet configured;
  without them no dispatch produces a signed release artifact. That is the next operational
  step after this document.

## 4. New Channel: Distribution Partners, Especially Internet Service Providers

Why this channel fits: ISPs sell business customers connectivity plus security packages.
"AI security for the workforce" fills a bundle slot that they currently fill with
cloud-based DLP products — whose architecture routes content flows through the provider.
Privacy Guardrail is structurally at an advantage here: no vendor backend, no content
transmission, audit with metadata only. An ISP therefore carries no content liability that
its customer does not control itself. That is the technical sales argument; it is already
evidenced today (privacy boundary check in the build).

### 4.1 Technical Prerequisites (Plannable, with Board Reference)

| Prerequisite | State today | To plan |
|---|---|---|
| Multi-tenancy (A10, parked) | Pack schema already carries `tenantId`; deployment-side, one tenant per delivery applies today | Scoping enforcement per tenant/partner: separate trust roots per ISP key, namespaces for rule sets; design before the first partner contract |
| White label/branding (J5, parked) | Manifest, icons and store listing are DFKI-branded | Partner view of name, icons, store entry; touches the claim matrix (every partner labeling must be evidenced) |
| License model and enforcement (M1 open; ADR 0008 license, ADR 0009 Apache-2 for the repo) | The repo core is Apache-2.0; a commercial model does not exist | Fundamental decision preceding every partner contract: how is a commercial feature marked — signed license tier in the rule set, build variant, or contractual basis without technical lock? Each variant has different ops consequences (key custody, update discipline) |
| Partner administration interface | Admin CLI (validate/diff/simulate/sign) and four-eyes lifecycle exist; graphical console missing (DLP-7 in review) | Partner-side publishing with its own key custody: extending the lifecycle with partner roles; connection to the INT-1 gateway (parked) for third-party systems |
| Deployment without Intune assumption | MSI (SCCM/GPO), offline bundle, ADMX/forced-install documentation available | ISPs serve heterogeneous customer environments: the existing paths cover Windows completely; macOS/Linux customers fall under stage 2 (mind the triggers) |
| Partner progress measurement | Fleet status file + MDM reader (`-FailOnStale`), SIEM forwarding opt-in | Aggregated overview (C6-1) and reporting (DLP-8) make the channel operable; success measurement remains content-free — a sales argument, not a deficiency |
| Update distribution | Extension via Chrome Web Store (forced install pulls updates automatically); NMH via MDM republish; self-hosted CRX path documented | For ISP portals: self-hosted CRX path and package mirror; legal clarification of update responsibility in the partner contract |

### 4.2 Recommended Sequence (Principal Reviewer)

1. **Pilot first, channel after.** The ISP prerequisites are mostly the parked P2 packages
   (A10, J5, INT-1, M3); they are deliberately deferred so that the first pilot makes the
   requirements real instead of building them blindly. The channel is the second
   go-to-market motion, not the first.
2. **Two no-regret decisions now:** (a) the license enforcement design as an ADR — every
   partner conversation lands on this question, and it is cheaper to decide while no
   contract exists; (b) a design sketch for tenant scoping enforcement (A10), because it
   determines the partners' key custody, which is hard to change afterwards.
3. **What is not built before an ISP asks bindingly:** connectors for ISP-specific
   provisioning systems, billing integration (M1/M2), partner certification (INT-7/MISA).

## 5. How the CTO Keeps Track of Progress

| Source | What it shows | Cadence |
|---|---|---|
| Project board (GitHub Project, 187 work packages) | Status per work package; closed == done, automatically synchronized | anytime; automation every 6 hours |
| `TEST_REPORT.md` | Machine-generated test state per merge | per merge |
| `docs/status/claim-matrix.md` | the evidenced claim surface; repository status "OK/PARTIAL/MISSING" per claim | per release change |
| `docs/status/ci-minutes-budget.md` | consumed CI minutes and push rules | per cycle |
| `CHANGELOG.md` | public changes under [Unreleased] until the next release | per merge |
| This document | work streams, channel prerequisites, monitoring figures | per wave; next update after the legal package or pilot decision |

## 6. New Channels (2026-12-10)

- **Channel A — MCP server A1 (running):** a local stdio Node server on the official MCP SDK; four tools (`scan_text`, `scan_files`, `redact`, `policy_check`); outputs are metadata-only (no original values in any response field, enforced by tests); `PG_MCP_POLICY` is read fail-closed; 13/13 tests including a real stdio protocol smoke; per-call performance logging (engine init separate, warm/cold split) via `node scripts/latency-report.js <log>`; engine contract: `schemas/engine.contract.md`.
- **`pgscan` (Rust CLI):** scans stdin or files with `--min-confidence`, metadata-only JSON output, exit-code contract 0 = clean / 2 = findings / 1 = error; cargo test with 0 failures (97 lib + 3 bin + 4 integration tests). The gate binary for hook, pre-commit and CI gates.
- **Channel B — VS Code extension v0.1.0 (B0–B2 implemented):** on-open/on-save scanning with the WASM engine in process; diagnostics plus a quick fix with typed placeholders; "Scan workspace" command and status item; registers the same stdio MCP server for Copilot (VS Code ≥ 1.102). Copilot PreToolUse hook gate (`vs-plugin/src/hook/pg-hook.mjs`): `permissionDecision` allow/deny, deny on high severity by default, metadata-only reason, always exits 0, internal 4-second deny ahead of the platform timeout (`timeoutSec: 10`), consent-based installer command, metadata-only JSONL audit (`.pg-guardrail/audit.jsonl`). Pre-commit consent installer (lefthook/husky QuickPick) plus templates (`pre-commit.mjs` with exit 1 on high severity, `github-workflow.yml`, `gitlab-ci.yml`, fail-on-severity). Paste redaction via `DocumentPasteEditProvider` ("Einfügen mit Privacy Guardrail") — offered, never forced; the API replaces pasted content and has no deny path. 39/39 tests (10 suites); VSIX built (`privacy-guardrail-vs-0.1.0.vsix`, ~5 MB, including hook, templates and LICENSE) — publication pending owner steps (publisher account, naming). Editor E2E open: real Copilot agent deny, real lefthook/husky install, paste widget behavior, CI as a required check.
- **Decisions (ADR 0015/0016):** one WASM engine, one engine contract for all channels — the editor runs the engine in process (spike: 5 KB ≈ 2.8 ms vs. 8 ms per spawn; ~47 KB ≈ 150–170 ms; the 150 ms save budget is realistic up to roughly 40 KB with few findings, documented as a budget), gates via `pgscan`. Kill calendars for both streams lifted per ADR 0016 (existing customer commitments); the gate evidence logic (command + exit + artifact) is unchanged.

## Not Verified / Open Points

- The estimate "2–3 weeks per platform" for stage 2 rests on the portable Go basis and the
  existing Windows pattern, not on a conversion already begun.
- The license enforcement draft is a decision still to be made; this document names the
  options but chooses none.
- M3 (partner/reseller program) is a business work package; the technical consequences are
  here, the program itself belongs in the commercialization track.
