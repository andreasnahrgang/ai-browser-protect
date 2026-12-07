<!-- doc-face: evidence -->
# Baseline Report

Snapshot of the repository state before the enterprise-readiness work starts.
This file is generated as part of Phase 0.2 of the enterprise plan.

| Field | Value |
|---|---|
| Date (UTC) | 2026-11-26T12:39:29Z |
| Branch | `main` (tracking `b2b/main`) |
| Commit | `d44f932` — docs: Add comprehensive README, test report, deployment guide, architecture docs |
| Working tree | **dirty** — 25 tracked files changed (221 insertions, 2,678 deletions), 19 untracked files |
| Platform | macOS (darwin, arm64) |
| Node.js | v22.22.3 |
| npm | 10.9.8 |
| Go | go1.27.1 darwin/arm64 |
| Rust | **not installed** on this machine (`rustc` / `cargo` unavailable) |

## Verified results

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit -p tsconfig.json` | **PASS** (exit 0) |
| Jest suites | `npm test -- --runInBand` | **PASS** — 81 / 81 suites |
| Jest tests | `npm test -- --runInBand` | **PASS** — 936 / 936 tests |
| Snapshots | `npm test -- --runInBand` | 0 |
| Runtime | `npm test -- --runInBand` | ~16 s |

## Not verified in this snapshot

| Check | Reason |
|---|---|
| `cargo test` (`npm run test:rust`) | Rust toolchain not installed on the baseline machine |
| `npm run build:ext` | Not executed during baseline capture |
| `npm run check:svelte` | Not executed during baseline capture |
| `npm run check:permissions` | Not executed during baseline capture |
| `npm run check:privacy-boundary` | Not executed during baseline capture |
| `npm run validate:ci` | Not executed during baseline capture |
| Playwright / live E2E | Requires Chrome and model assets; not executed |

## Working tree state

The working tree contains an in-progress refactor that has not been committed:

- 5 renamed and modified files (`src/benchmark/*` → `benchmark/*`)
- 20 modified files (service worker, content script, NER provider, options/popup models, tests, webpack config)
- 19 untracked files, including new background modules:
  - `src/background/icon-manager.ts`
  - `src/background/local-ai-warmup.ts`
  - `src/background/message-router.ts`
  - `src/background/offscreen-lifecycle.ts`
  - `src/background/system-check-orchestrator.ts`
  - further new content/offscreen/shared modules

**Consequence:** the green test result above applies to the dirty tree, not to `d44f932`.
Phase 0.1 must commit or stash this state before any baseline tag is created.

## Known gaps confirmed at baseline

- No `storage.managed_schema` in `manifest.json`; `loadSettings()` reads only `chrome.storage.local`.
- `manifest.json` lacks `alarms` and `nativeMessaging` permissions although the code calls both APIs.
- No stable extension `key`; the native messaging host manifest still contains `<EXTENSION_ID>`.
- Company rules live only in the offscreen WASM instance and are not re-applied after the offscreen document is closed.
- No tests for `company-secrets-sync`, managed policy, or the native messaging host.
- Only one GitHub Actions workflow exists (`.github/workflows/build-company-secrets.yml`); it contains Bash syntax in a PowerShell step.
- `TEST_REPORT.md` and `README.md` reference files, scripts, workflows, and results that do not exist in the repository.

## Post-baseline progress (2026-11-26)

The snapshot above records `d44f932` plus the dirty tree. Since then, the following P0 work landed on `main`:

| Issue | Change | PR |
|---|---|---|
| #14 | Public/enterprise manifest variants, `alarms`, managed schema, minimum Chrome version; stable extension key in #183 | #174, #183 |
| #15 | Managed policy merge, locks, UI, and enforcement; Test 6 open | #175 |
| #16 | Chrome-compatible managed policy schema | #175 |
| #17 | Company rules re-applied after an offscreen restart | #176 |
| #18 | Native messaging host protocol v2, signature, ACLs, installer | #177 |
| #92 | Native host least privilege and optional rules service account | #202 |
| #37 | Rule validation CLI, dry-run corpus, conflict detection | #204 |
| #39 | Rule signing key ring and rotation | #205 |
| #34 | Fleet inventory status and MDM reader | #206 |
| #33 | Policy admin CLI, diff, simulator, sample tenant | #207 |
| #30 | Signed policy bundles with expiry and rollback | #208 |
| #31 | Emergency kill switch and revocation audit | #209 |
| #41 | Rule lifecycle, four eyes, hash-chained ledger | #210 |
| #42 | Rule distribution channels and 7-day offline grace | #211 |
| #43 | Rule diagnostics and privacy-safe hit counters | #212 |
| #44 | Custom entity labels end-to-end | #213 |
| #32 | Enforcement modes and per-site policy | #214 |
| #56 | Bypass resistance for paste/drop/IME/context menu | #215 |
| #45 | Rule test console | #216 |
| #58 | Additional sites and policy custom domains | #217 |
| #62 | Adapter health canary and diagnostics | #218 |
| #61 | OS coverage matrix | this PR |
| #60 | Chromium browser matrix (Chrome/Edge manual) | this PR, partial |
| #20 | Company-secrets, policy, and NMH tests | #178 |
| #21 | CI baseline on every PR and on `main` | #178 |
| #24 | Exact-origin matching for curated sites | #180 |
| #25 | Visible `protected`/`degraded`/`unprotected` page status and a managed `failClosed` paste gate | #184 |
| #23 | Optional AES-256-GCM vault envelope, passphrase wrap, lock/unlock, migration, privacy/DPIA docs | #186 |
| #22 | Local content-free audit log with hash chain, HMAC checkpoint, retention, JSON export, offline verifier | #187 |
| #19 | README/claim matrix cleanup, `check:docs` gate, generated `TEST_REPORT.md` | #189 |
| #15 | Automated Test 6 exact-origin fixture | #190 |
| #185a | Idle auto-lock clears the vault session key and records a metadata-only event | #191 |
| #185b | OS-keystore vault key wrap via NMH (DPAPI/Keychain/libsecret) with passphrase fallback | #192 |
| #72/#91/#121 | Signed build artifacts, CycloneDX SBOM, Sigstore bundles and verification docs | #195 |
| #86 | Sender-bound runtime message validation | #196 |
| #38 | Regex safety, ReDoS caps, and corpus | #197 |
| #88 | SAST (Semgrep) and DAST extension harness | #198 |
| #116 | Global and per-module coverage gates | #199 |
| #40 | Atomic company-rule apply, LKG, and rollback | #200 |
| #36 | Company rule schema v2 and v1 migration | #201 |

Current `main` after browser/OS matrix:

| Check | Result |
|---|---|
| Jest | 1286 / 1286 tests, 122 suites |
| Rust | 93 tests |
| Go | 93 tests |
| `tsc --noEmit` | pass |
| `check:svelte` | 0 errors, 0 warnings |
| `check:docs` | pass (links, claims, generated report) |
| `check:extension-id` | pass, ID `gpjhocajjbfabmaamiabdnnmckfapbkl` |
| CI | `validate`, `go`, `scans` on every PR; artifact job on `main` |

Open: Test 6 (#15). The dirty tree described above is still uncommitted and is not part of these results.

## Reproduction

```bash
git rev-parse --short HEAD
git status --porcelain
npx tsc --noEmit -p tsconfig.json
npm test -- --runInBand
```
