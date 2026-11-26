# Claim Matrix — Documentation vs. Implementation

Purpose: every enterprise or compliance claim in the repository must map to code, a test, or a tracked feature issue. Claims that map to nothing are removed or marked as planned.

| Field | Value |
|---|---|
| Snapshot | `d44f932` plus uncommitted refactor (dirty tree) |
| Date | 2026-11-26 |
| Legend | **OK** = implemented and tested · **PARTIAL** = partially implemented · **MISSING** = not implemented · **CONTRADICTED** = documentation contradicts code or other docs |

## Post-snapshot progress

The rows below describe `d44f932` plus the dirty tree. Resolved or changed since then:

| Row | Claim | Now | Evidence |
|---|---|---|---|
| 5 | Hash-chained audit log | **PARTIAL** | #22 implements a local SHA-256 chain, HMAC checkpoint, retention, JSON export, and offline verifier; SIEM forwarding is not implemented (`docs/security/audit-log.md`) |
| 6 | Signed CRX and SBOM artifacts | **MISSING** | release pipeline still absent |
| 7 | OS-level encryption of stored data | **PARTIAL** | #23 implements optional AES-256-GCM with a PBKDF2-wrapped data key; OS keystore wrap via NMH is stage 2 (#185), ADR 0006 |
| 8, 14 | "Non-bypassable" oversight | **CONTRADICTED** | #25 implements the visible `protected`/`degraded`/`unprotected` status and a managed `failClosed` paste gate; typing and drag-and-drop are still not intercepted, so "non-bypassable" remains wrong (#25, ADR 0003, `docs/security/protection-status.md`) |
| 16 | Intune OMA-URI path | **CONTRADICTED** | Correct namespace is `3rdparty.extensions.<id>`; the extension ID is now fixed (`gpjhocajjbfabmaamiabdnnmckfapbkl`), the deployment-doc correction remains in #19 |
| 17 | CI workflows | **PARTIAL** | `ci.yml` runs on every PR and `main`; `release.yml` still missing |
| 20 | Company-secrets tests and coverage | **PARTIAL** | Tests exist for company secrets, policy, and NMH; CI produces coverage, no global gate yet |
| C1 | Local audit log | **PARTIAL** | `src/shared/audit/audit-log.ts` (hash chain, HMAC checkpoint, retention, export), `scripts/audit-verify.js`, `docs/security/audit-log.md`; SIEM forwarding remains missing |
| E1 | Vault encryption at rest | **PARTIAL** | AES-256-GCM envelope with a PBKDF2-wrapped data key; manual lock/unlock; OS keystore wrap and idle auto-lock are #185 (`docs/security/vault-encryption.md`) |
| 23 | Threat model v2 | **OK** | `docs/security/threat-model-v2.md` |
| 25 | Visible protection status and fail-closed paste gate | **OK** | `docs/security/protection-status.md`, `src/shared/page-protection-status.ts`, `tests/shared/page-protection-status.test.ts` |

Rows 1–4 (README positioning, dead links, package manager, test counts) are still open and are the core of #19. The measured test count is now 1078, but README still needs the correction.

## README.md

| # | Claim | Status | Evidence | Feature |
|---|---|---|---|---|
| 1 | "Enterprise-grade", "KRITIS/BSI-compliant", "EU AI Act high-risk ready" | **CONTRADICTED** | No certification, audit report, or evidence exists. `SECURITY.md` and `PRIVACY.md` explicitly describe a beta and disclaim compliance guarantees. | I1, I3, K6 |
| 2 | Links to `docs/ENGINE_API.md`, `docs/TRAINING_GUIDE.md`, `docs/DEPLOYMENT.md`, `docs/SBOM.md`, `docs/TROUBLESHOOTING.md` | **MISSING** | None of these files exist. | K6 |
| 3 | Uses `pnpm`, Git LFS, `pnpm run sbom`, `delivery:edge` | **CONTRADICTED** | Repository uses npm with `package-lock.json`; no `.gitattributes` / LFS config; no `sbom` or `delivery:edge` script in `package.json`. | K6, H8, F3 |
| 4 | "983 tests, 100 % green" | **CONTRADICTED** | Actual baseline: 81 suites, 936 tests, all passing. `TEST_REPORT.md` claims different numbers again. | K6, L1 |
| 5 | Hash-chained immutable audit log | **PARTIAL** | `src/shared/audit/audit-log.ts` has a hash chain, HMAC checkpoint, and verifier. "Immutable" is overstated: a full local rewrite with the HMAC key is not detectable without external anchoring. | C1, C2 |
| 6 | Signed CRX and SBOM artifacts | **MISSING** | No signing pipeline, no SBOM generator, no `update_url`. | F4, H8 |
| 7 | OS-level encryption of stored data (DPAPI / Keychain) | **PARTIAL** | `src/shared/crypto/vault-crypto.ts` encrypts the vault with AES-256-GCM when the user enables a passphrase; the OS keystore wrap via NMH is not implemented yet. | E1 |
| 8 | "Non-bypassable human oversight" | **CONTRADICTED** | `cancelDetectionBehavior` allows `ask`, `paste-original`, and `drop`; typing and drag-and-drop are not intercepted on all paths. | D1, D2 |

## docs/ARCHITECTURE.md

| # | Claim | Status | Evidence | Feature |
|---|---|---|---|---|
| 9 | `src/shared/audit-logger.ts` and `src/shared/incident-reporter.ts` | **PARTIAL** | Audit lives in `src/shared/audit/`; the incident reporter does not exist. | C1, C5 |
| 10 | `docs/ai-act/risk-management.md` | **MISSING** | File does not exist. | I1 |
| 11 | JWT token refresh via `token-refresh` alarm | **MISSING** | No JWT, no token store, no such alarm in the code. | A5 |
| 12 | Drift detection and model monitoring | **MISSING** | No drift job, no model telemetry, no report. | G5 |
| 13 | SIEM forwarder (mTLS) | **MISSING** | No network client, queue, retry, or mTLS implementation. | C5 |
| 14 | "ReviewOverlay is mandatory and non-bypassable" | **CONTRADICTED** | Overlay can be dismissed and the original paste can be chosen depending on settings. | D1, D9 |
| 15 | "Storage encryption: AES-256 (OS)" | **PARTIAL** | Vault is AES-256-GCM when encryption is enabled, but the key is passphrase-wrapped, not OS-wrapped. OS keystore wrap is stage 2. | E1 |

## docs/DEPLOYMENT_B2B.md

| # | Claim | Status | Evidence | Feature |
|---|---|---|---|---|
| 16 | Intune OMA-URI `.../Extensions/{EXTENSION_ID}/companySecrets` | **PARTIAL** | Path is unverified against the Chromium policy list; managed storage normally uses the extension policy / `3rdparty.extensions.<id>.storage` shape. Extension ID is a placeholder. | A1, K3 |
| 17 | CI workflows `ci.yml` and `release.yml` | **MISSING** | Neither workflow exists. Only `build-company-secrets.yml` is present and it is broken. | L6 |
| 18 | Signed CRX, SBOM, SIEM forwarder as part of deployment | **MISSING** | None of these artifacts or pipelines exist. | F4, H8, C5 |
| 19 | Deployment covers the enterprise fleet | **PARTIAL** | Only Windows/Intune path is documented; no macOS, Linux, GPO/ADMX, Jamf, or Workspace ONE. | F1, F2, D7 |

## TEST_REPORT.md

| # | Claim | Status | Evidence | Feature |
|---|---|---|---|---|
| 20 | Company-secrets test suite and 94 % coverage with sign-off | **CONTRADICTED** | No `company-secrets-sync` tests exist; Jest has no coverage configuration or gate. | L2, L1 |
| 21 | Test counts and pass rates | **CONTRADICTED** | Numbers differ from README and from the measured baseline (936 tests). | K6, L1 |

## Cross-document contradictions

| # | Contradiction | Status | Resolution |
|---|---|---|---|
| 22 | README positions the product as compliance-ready; `SECURITY.md` / `PRIVACY.md` describe a beta and disclaim compliance | **CONTRADICTED** | Single positioning: "supports compliance work", never "is compliant". Tracked in K6 and I3. |
| 23 | `docs/security/threat-model.md` covers only the public beta (no NMH, managed policy, company rules, audit, update channel) | **PARTIAL** | Threat Model v2 required before enterprise pilot. Tracked in H1. |
| 24 | `CHANGELOG.md` stops at public 0.5.0 and does not mention B2B changes | **PARTIAL** | Introduce an enterprise release train and changelog discipline. Tracked in K6. |

## Rules for new documentation

1. Every claim about security, privacy, compliance, or test results must link to code, a test, or a feature issue.
2. Words such as "compliant", "certified", "guaranteed", and "100 %" are only allowed with a linked evidence artifact.
3. Referenced files and scripts must exist; CI fails on dead links.
4. Test reports are generated, never hand-edited.
5. Planned functionality is labelled **planned** and linked to its feature issue.
