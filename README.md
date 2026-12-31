# ai browser protect

Local PII review for AI chat, with optional enterprise policy and company rules. ai browser protect is the enterprise build (formerly Privacy Guardrail Enterprise); the public build and the upstream project by DFKI remain named Privacy Guardrail.

> **Status: public beta, assistive tool.** Privacy Guardrail helps you find, review, and replace
> personal data before you paste it into a supported AI chat. It is **not a compliance product**
> and holds **no certification**. Detection can miss or misclassify content. Review the final text
> yourself.

## What it does

- Detects personal data **locally** in pasted text using pattern recognizers and, where available,
  a packaged local NER model.
- Shows a review overlay so you decide which detections to replace, ignore, or keep.
- Replaces accepted values with typed placeholders (`[PERSON_1]`) or realistic synthetic values.
- Restores placeholders in model responses locally through a banner or copy toast.
- Keeps an optional **identity vault** for consistent replacements across sessions and providers.
  The vault can be encrypted with AES-256-GCM under a passphrase, with an optional OS-keystore
  unlock path through the native messaging host (enterprise build).
- Accepts **managed policy** from Chrome managed storage for enterprise deployments.
- Supports an optional **native messaging host** for signed, validated company rule bundles and
  OS-keystore wrapping of the vault data key.
- Offers a policy-controlled **fail-closed** paste gate for fields the extension cannot verify.
- Keeps a local, **metadata-only audit log** with a hash chain and an HMAC checkpoint.

Detection, replacement, storage, policy handling, and the audit log run in your browser. The
extension does not send prompts, responses, detected entities, vault data, or audit events to the provider or a server controlled by it.

## What it does not do

- **No full DLP and no network sensor.** It is not a replacement for a network DLP, CASB, or proxy.
- **No complete input interception.** It reviews pasted text (`text/plain`), text drag-and-drop,
  and IME composition events; typing review is opt-in (default off, ADR 0020). A `failClosed`
  policy can block unverified paste targets, but file/image drops, autofill, dictation, and
  programmatic inserts remain uncovered. See the generated
  [capability matrix](docs/status/capability-matrix.md).
- **No mandatory SIEM forwarding and no incident reporter.** SIEM forwarding is opt-in (enterprise build, metadata-only via the NMH; ADR 0021, mTLS implemented and tested); the audit log stays local by default and incident reporting is not implemented (ADR 0007).
- **No compliance certification.** Nothing in this repository certifies ISO 27001, ISO 42001,
  EU AI Act conformity, KRITIS/BSI compliance, or any other framework. See the
  [claim matrix](docs/status/claim-matrix.md) for what is implemented and what is not.
- **No public-key audit signature.** Audit exports use HMAC-SHA-256 and the key is not exported.

## Structured paste (tables) — active

Stage A of [ADR 0012](docs/adr/0012-structured-paste-detection.md) extends the existing paste review to spreadsheet selections: read the table from the clipboard's `text/html`, review it cell by cell, and emit TSV. The table parser, TSV cell redaction, cell-matrix overlay model, and the shared WASM cell scan (`detect_company_cells` with per-cell `complete`/`partial`/`skipped`) are in the tree. **The paste path reads `text/plain` and `text/html` and routes parsed tables through `parsePastedTable`; the cell path is active, not behind a feature flag (audited 2026-12-22: `src/content/paste-interceptor.ts:238-253`; 7 suites/95 tests green; `check-structured-tables` exit 0; see `docs/status/capability-matrix.md`).**

Limits by design:

- **Paste only.** No file-upload or file-drop inspection, no `.xlsx`/`.docx`/PDF parsing, and no file redaction.
- The parser caps tables at 2,000 rows, 20,000 cells, 10,000 characters per cell, and 200,000 characters per table. A table over a cap falls back to the plain-text path with a visible label; nothing is truncated.
- Cell mode is deterministic (built-in patterns and company rules); the local NER model does not run on individual cells.

## Supported sites

- `https://chatgpt.com`
- `https://chat.openai.com`
- `https://claude.ai`
- `https://gemini.google.com`

Managed policy can list up to 20 extra hosts; a user grants each exact
origin in the options page. See [site coverage](docs/security/site-coverage.md).

The exact-origin matching rule is documented in
[docs/security/url-matching.md](docs/security/url-matching.md).

## Quick start

### Prerequisites

- Node.js 20 or newer (CI uses 22)
- Rust stable with the `wasm32-unknown-unknown` target
- `wasm-bindgen-cli` 0.2.129
- Chrome or Edge 111 or newer (the manifest minimum; WebGPU for Local AI needs 113+). Officially supported is Chrome desktop stable – Edge is best effort, see [browser support matrix](docs/status/browser-support-matrix.md).

### Build

```bash
npm ci

# Build the WASM crate and the extension
npm run build

# Or build only the extension when the WASM package already exists
npm run build:ext

# Enterprise overlay (same code, enterprise manifest)
npm run build:ext:enterprise
```

Load `dist/` as an unpacked extension from `chrome://extensions`.

The public build's extension ID is fixed by its manifest key:

- Public build (`manifest.json`, name `Privacy Guardrail`):
  `gpjhocajjbfabmaamiabdnnmckfapbkl`
- Enterprise build (`manifest.enterprise.json`, name `ai browser protect`): keyless
  (no `key`; the build strips the inherited public key and rejects an overlay
  `key`), so it has no key-derived ID. A keyless Enterprise copy gets a browser
  path-derived unpacked ID or the store-assigned CWS item ID. The legacy keyed
  local/development ID is `kbjpjdaankeccmhcpkcleimcmhlahhlk`.

Enterprise deployments and policy paths use the Enterprise extension ID for
the installed copy (the store-assigned CWS item ID for a store install, or the
path-derived ID for an unpacked keyless build). Build the Enterprise release
with `npm run package:release:enterprise` or `npm run package:cws:enterprise`.
See [docs/release/extension-id.md](docs/release/extension-id.md).

The Chrome Web Store rejects a manifest `key` field. Every release ZIP is
keyless by construction (`scripts/package-release.js` strips `key` from
`manifest.json` in every archive and hard-fails if any packaged manifest still
contains `key`), so `package:release:enterprise` and `package:cws:enterprise`
both produce upload-safe archives. The current single-file upload is
`release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` (SHA-256
`939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`); upload
only that file. The old rejected keyed ZIP is quarantined in
moved out of `release/` to a local backup. The Chrome Web Store assigns its own item
ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm`). The native-host
reference allowlist retains the legacy keyed local/development origin
`chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/` for backward
compatibility; after the store assigns the CWS item ID, add its origin to the
host allowlist with `install.ps1 -CwsExtensionId <CWS_ITEM_ID>` or
`PG_CWS_EXTENSION_ID` (MSI: `build-msi.ps1 -CwsExtensionId <CWS_ITEM_ID>`)
before relying on Enterprise native-messaging features from a CWS-installed
copy.

### Development

```bash
npm run dev
```

Model assets and the WASM build are described in
[docs/developer/building.md](docs/developer/building.md) and
[docs/developer/model-assets.md](docs/developer/model-assets.md).

## Tests

```bash
npm test                 # Jest unit and integration tests
npm run test:coverage    # Jest with the blocking coverage gates
npm run test:rust        # Rust crate tests
npm run check:svelte     # Svelte and TypeScript component checks
npm run validate:ci      # Full local CI: WASM, Jest, Svelte, version, permissions,
                         # privacy boundary, extension ID, docs, Rust, extension build
npm run test:test6       # Test 6 policy regression in Docker (needs Docker + enterprise build)
npm run sbom             # Local production-npm CycloneDX SBOM
npm run sbom:report      # Regenerate tracked SBOM component inventory (docs/release/sbom.md)
```

`TEST_REPORT.md` is generated by `npm run test:report`. Do not edit it by hand. The
[claim matrix](docs/status/claim-matrix.md) maps every enterprise-facing claim to code, a test, or
a tracked issue.

## Enterprise deployment

### Managed policy

Chrome managed storage uses the Enterprise namespace for the installed copy's
extension ID: `3rdparty.extensions.<extension-ID>` (the store-assigned CWS item
ID for a store install, e.g. the existing draft
`ebpchenpepepljlgohbjljiiaddmhkbm`, or the browser path-derived ID for an
unpacked keyless build). The legacy keyed local/development namespace is
`3rdparty.extensions.kbjpjdaankeccmhcpkcleimcmhlahhlk`.

The public build (`manifest.json`) has no managed policy schema. Policy values in the Enterprise
build are validated against [schemas/managed-policy.json](schemas/managed-policy.json) and
locked in the UI. Supported deployment paths:

- **Windows:** registry under `HKLM\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\<id>`.
  Intune must write these registry values through a platform script or a custom OMA-URI. This is
  **not** a standard ADMX policy.
- **macOS:** managed preferences for Chrome.
- **Linux:** JSON files in the Chrome or Chromium managed-policy directory.

The manual test plan covers schema acceptance, precedence, locks, fail-closed, and audit retention:
[docs/release/managed-policy-test-plan.md](docs/release/managed-policy-test-plan.md).

### Company rules and native messaging host

The optional native messaging host validates signed company rule bundles and exposes them to the
extension over local IPC. It does not receive prompts, responses, or original PII. Build, install,
and Windows packaging steps are in
[native-messaging-host/README.md](native-messaging-host/README.md).

The Company Secrets baseline is a managed-policy selector
(`companySecrets.baseline`: `none`, `core10`, `extended20`; default `core10`).
It filters only baseline concept rules whose id starts with the reserved `cs-`
prefix; identifier rules such as `project-code` and customer rules without that
prefix stay active. The 20 concept rules ship as inline policy examples under
`examples/company-secrets/`; there is no signed concept pack yet. Open points
are tracked in [the baseline review](docs/release/company-secrets-baseline-review.md).

## Configuration

The managed policy schema is the source of truth for available keys. Frequently used options:

| Option | Purpose |
|---|---|
| `enabled` | Master protection toggle |
| `minConfidence`, `sensitivityMode`, `groupThresholds` | Detection sensitivity |
| `groupsEnabled` | Detection categories |
| `identityVaultEnabled`, `defaultReplacementMode` | Cross-session vault behavior |
| `companySecrets` | Company rule sync, baseline selector, and fallback |
| `failClosed` | Block pastes into editable targets that cannot be verified |
| `auditEnabled`, `auditRetentionDays`, `auditMaxEntries` | Local audit log and retention |

## Product family and ongoing development

Privacy Guardrail is a product family with one shared detection core. The browser extension is
the current lead product; additional products and variants build on the same WASM engine, engine
contract, and guard chain. Roadmaps, gates, and maintenance routines are documented in German:

- **MCP server (Channel A)** — a local stdio MCP server for CLI agents; A1 is running.
  Roadmap and maintenance: [docs/status/mcp-server-weiterentwicklung-maintenance.md](docs/status/mcp-server-weiterentwicklung-maintenance.md)
- **VS Code extension (Channel B)** — B0–B2 implemented as of 2026-12-10 (ADR 0015);
  39/39 tests, VSIX built, editor E2E open per the owner test plan.
  Roadmap and maintenance: [docs/status/vs-plugin-weiterentwicklung-maintenance.md](docs/status/vs-plugin-weiterentwicklung-maintenance.md)
- **AI gateway plugin (in development, not released)** — a deployment variant for enterprises
  that route LLM traffic through a gateway (LiteLLM, Bifrost, Azure APIM). The tenant-local
  detection service is a spike; the Bifrost Go plugin is implemented as a thin shim, with
  response restore and MCP hook still open. There is no release commitment; gateway claims are
  separate from the extension's device-local claims (tenant-local, not device-local).
- **KI Blocker / AI Site Shield (newest product, in development, not released)** — blocks or
  warns AI directories and wrappers from a signed registry so company secrets and PII do not
  flow to them. Status: P0/P1 foundation, no pilot, no GA. Registry manifest validation,
  capability fingerprints and risk tiers, policy normalization (`aiSiteShield`), DNR rule
  generation as pure logic, canary/rollout logic, a seed catalog, the JSON schema and the
  managed-policy namespace are in the tree (commit e51eca7). The DNR permission and extension
  wiring, interstitial page, sync scheduler, registry service and package transport are not
  implemented yet.
- **Anonymized management reporting („Anonymisiertes Management-Reporting", cross-cutting)** —
  aggregate-only management metrics for the product family: noisy (Laplace), bucketed,
  k-suppressed, with no content and no device IDs. The engine is implemented in
  `src/shared/reporting/` (10 metrics across browser, MCP, VS Code, gateway, and AI blocker)
  and is tested; real telemetry capture in the products, the aggregation server, and the
  console admin UI are still open. The metric catalog and the interface mockup live
  under `docs/management/` as internal documents.

The A1 status and evidence record is [docs/status/mcp-server-a1-status.md](docs/status/mcp-server-a1-status.md).
Every variant shares the WASM engine, the engine contract, and the guard chain, and every
public claim follows the [claim matrix](docs/status/claim-matrix.md).

## Documentation

| Document | Description |
|---|---|
| [Claim matrix](docs/status/claim-matrix.md) | Every enterprise claim and its evidence |
| [Baseline](docs/status/baseline.md) | Measured test and build baseline |
| [P0 truth pass](docs/archive/p0-truth-pass.md) | Board vs. implementation reconciliation |
| [Test strategy](docs/status/test-strategy.md) | Test pyramid, CI matrix, coverage gates |
| [Threat model v2](docs/security/threat-model-v2.md) | Enterprise deployment threats and controls |
| [Protection status](docs/security/operations.md) | Page states and the fail-closed paste gate |
| [Vault encryption](docs/security/vault-encryption.md) | Envelope, key custody, lock/unlock, limits |
| [Audit log](docs/security/audit-log.md) | Event schema, hash chain, export, offline verifier |
| [Regex safety](docs/security/regex-safety.md) | RE2 subset, ReDoS limits, corpus |
| [SAST and DAST](docs/security/sast-dast.md) | Semgrep gate and extension harness |
| [Company rule bundles](docs/security/company-rule-bundles.md) | Schema v2, migration, atomic apply, LKG, rollback |
| [Rule validation](docs/security/rule-validation.md) | CLI, dry-run corpus, conflict detection |
| [Rule signing](docs/security/rule-signing.md) | Ed25519, key-aware signatures, rotation runbook |
| [Fleet inventory](docs/security/operations.md) | Redacted local status for MDM, no PII |
| [Policy admin CLI](docs/security/policy-admin.md) | Validate, sign, diff, simulate, sample tenant |
| [Signed policy bundles](docs/security/signed-policy.md) | Signature, key ID, expiry, rollback counter |
| [Emergency kill switch](docs/security/kill-switch.md) | Disable detection and clear rules within one policy sync |
| [Rule lifecycle](docs/security/rule-lifecycle.md) | Draft/review/approve/publish/retire, four eyes, hash-chained ledger |
| [Rule distribution](docs/security/rule-distribution.md) | MDM, NMH, HTTPS, 7-day offline grace, LKG |
| [Rule diagnostics](docs/security/rule-diagnostics.md) | Local per-rule hit counters, last sync, error count |
| [Custom entity types](docs/security/custom-entity-types.md) | Custom labels through WASM, placeholders, overlay, diagnostics |
| [Enforcement modes](docs/security/operations.md) | assistive/warn/block, per-site policy, locks |
| [Bypass resistance](docs/security/bypass-resistance.md) | Paste, drop, IME, context menu coverage and limits |
| [Rule test console](docs/security/rule-test-console.md) | Local synthetic sample, matches, no upload |
| [Site coverage](docs/security/site-coverage.md) | Four built-in hosts, policy custom domains, per-origin access grants |
| [Adapter health](docs/security/operations.md) | Local selector canaries and stale-report view |
| [Browser/OS matrix](docs/status/browser-os-matrix.md) | Chrome/Edge/Chromium and three OS in CI, limits |
| [Native host least privilege](docs/security/least-privilege.md) | ProgramData ACL, optional rules service account |
| [DPIA draft](docs/security/dpia-draft.md) | Data-protection impact assessment draft |
| [DPO review package](docs/security/dpo-review-package.md) | Evidence map, residual risks, decisions requested |
| [Privacy policy](PRIVACY.md) | Data processing, storage keys, retention, deletion |
| [Security policy](SECURITY.md) | Reporting and security expectations |
| [User guide](docs/user/README.md) | Installation, usage, limits, troubleshooting |
| [Building](docs/developer/building.md) | Local build and test setup |
| [Releasing](docs/developer/releasing.md) | Packaging and release checks |
| [Managed policy test plan](docs/release/managed-policy-test-plan.md) | Real-browser policy tests |
| [Chrome permissions](docs/release/chrome-permissions.md) | Permission audit and justifications |
| [Verifying artifacts](docs/release/verifying-artifacts.md) | Checksums, Sigstore signatures, SBOM |
| [Tracked SBOM component inventory](docs/release/sbom.md) | Human-readable component list refreshed from lockfiles by workflow |
| [KRITIS readiness package](docs/release/kritis-package/README.md) | Customer evidence pack and per-item checklist; not a certification |

## Security and compliance posture

Privacy Guardrail **supports** compliance work; it does not certify it. The following table
summarizes the current state. The claim matrix is authoritative.

| Area | State | Evidence |
|---|---|---|
| Local detection and replacement | Implemented | `src/`, Jest tests |
| Review overlay and restoration | Implemented | `src/ui/`, tests |
| Managed policy and locks | Implemented | `src/shared/managed-policy.ts`, test plan |
| Company rules via NMH | Implemented | `native-messaging-host/`, Go tests |
| Fail-closed paste gate | Implemented (paste only) | `docs/security/operations.md` |
| Vault encryption | Implemented (passphrase + optional OS keystore) | `docs/security/vault-encryption.md` |
| Local audit log | Implemented (metadata only) | `docs/security/audit-log.md` |
| Sender-bound message validation | Implemented (extension ID, URL context, payload schema) | `src/background/message-validation.ts`, `tests/background/message-validation.test.ts` |
| Regex safety and ReDoS limits | Implemented (RE2 engines, caps, corpus) | `docs/security/regex-safety.md` |
| SAST and DAST | Implemented (Semgrep ERROR gate, Playwright harness) | `docs/security/sast-dast.md` |
| Coverage gates | Implemented (global + critical modules) | `jest.config.js`, `docs/status/test-strategy.md` |
| Atomic company-rule apply / LKG / rollback | Implemented | `src/shared/company-rule-bundle.ts`, `docs/security/company-rule-bundles.md` |
| Company rule schema v2 and v1 migration | Implemented | `src/shared/company-rule-schema.ts`, native host `loadRules` |
| Rule validation CLI and dry run | Implemented | `native-messaging-host/cmd/validate-rules`, `rules/`, `docs/security/rule-validation.md` |
| Signed company rules with key rotation | Implemented | Ed25519 key ring, `rulesKeyId`, rotation runbook; `docs/security/rule-signing.md` |
| Fleet inventory for MDM | Implemented | Redacted per-user status snapshot, `REPORT_STATUS`, Intune reader script; `docs/security/operations.md` |
| Policy admin CLI and simulator | Implemented | `scripts/admin-cli.ts`, sample tenant, redacted diff, signature tools; `docs/security/policy-admin.md` |
| Signed policy bundles | Implemented | Host-verified Ed25519 bundle with key ID, expiry, rollback counter; `docs/security/signed-policy.md` |
| Emergency kill switch | Implemented | `killSwitch` policy disables detection, clears rules, writes a critical audit event; `docs/security/kill-switch.md` |
| Rule lifecycle and four eyes | Implemented | `rules` lifecycle CLI, hash-chained ledger, self-approval rejection; `docs/security/rule-lifecycle.md` |
| Rule distribution and offline grace | Implemented | MDM inline rules, NMH signed file, NMH HTTPS fetch, 168-hour LKG; `docs/security/rule-distribution.md` |
| Rule diagnostics and hit counters | Implemented | Per-rule counters, last sync/error count, local options card; `docs/security/rule-diagnostics.md` |
| Custom entity types for company rules | Implemented | Custom label through Rust, placeholders, overlay, diagnostics; `docs/security/custom-entity-types.md` |
| Company rule display labels | Implemented | `displayLabel` in review overlay and rule test console; ADR 0010 |
| Context narrowing and per-rule allowlists | Implemented | Rust matcher, Go host, and extension; pack checker enforces the 0.6.0 version floor; ADR 0010 |
| Rule examples as a semantic authoring gate | Implemented | `scripts/checks/check-company-packs.js` |
| Severity-driven review enforcement | Implemented | High-severity company matches locked in the overlay; managed `companySecrets.enforceSeverity` widens to medium; ADR 0010 |
| Signed pack installer and rollback | Implemented | `install-pack.ps1` plus Windows CI `test-install.ps1`; `docs/release/company-secrets-deployment.md` |
| Pack lifecycle audit events | Implemented | `pack.applied` / `pack.rejected` in the metadata-only audit log; `docs/security/audit-log.md` |
| Configurable signed-policy sync interval | Implemented | `policySyncIntervalMinutes`; `docs/security/kill-switch.md` |
| Enforcement modes and per-site policy | Implemented | assistive/warn/block, exact-host overrides, policy locks, audit; `docs/security/operations.md` |
| Bypass resistance | Implemented (paste/drop/IME/context menu) | Capture-phase interception, warn/block, fail-closed, audit; typing is covered only by the opt-in Typing review (default off; ADR 0020); file/image drops remain out of scope; `docs/security/bypass-resistance.md` |
| Rule test console | Implemented | Local WASM sample, rule matches/placeholders, no upload or audit; `docs/security/rule-test-console.md` |
| Additional sites and custom domains | Implemented (grant per origin, enterprise build) | Policy `customSites`, dynamic registration after a per-origin user grant; custom hosts use the generic selector adapter; `docs/security/site-coverage.md` |
| Adapter health canary | Implemented | Local per-host reports, missing-input audit, options view; `docs/security/operations.md` |
| Browser/OS matrix | Implemented for Chromium across Windows/macOS/Linux; Chrome/Edge manual | CI matrix; branded Chrome/Edge not automated; `docs/status/browser-os-matrix.md` |
| Native-host least privilege | Implemented | Installer ACLs, optional rules service account, `docs/security/least-privilege.md` |
| Release artifacts and SBOM | Implemented (Sigstore keyless + CycloneDX); tracked SBOM inventory and KRITIS evidence package maintained under `docs/release/` | `docs/release/verifying-artifacts.md`, `docs/release/sbom.md`, `docs/release/kritis-package/README.md` |
| OS-wrapped vault key | Implemented in the enterprise build via the NMH (DPAPI/Keychain/libsecret) | ADR 0006, `native-messaging-host/` |
| SIEM forwarding (metadata-only webhook via the NMH) | Implemented (opt-in, enterprise build, managed policy) | `native-messaging-host/siem/`, `src/background/siem-export.ts`, `docs/security/audit-log.md` |
| Incident reporter | Not implemented | ADR 0007 |
| Typing review (opt-in, default off) | Implemented (pre-send gate) | `src/content/composer-observer.ts`, `src/content/send-gate.ts`, ADR 0020, `docs/status/capability-matrix.md` |
| Drag-and-drop (text) | Implemented | `src/content/paste-interceptor.ts` (`handleDrop`), `docs/status/capability-matrix.md` |
| File/image drop | Not covered | `docs/status/capability-matrix.md` |
| Structured paste (tables) | Implemented (active, no feature flag; audited 2026-12-22) | `src/content/paste-interceptor.ts` (`parsePastedTable`), ADR 0012, `docs/status/capability-matrix.md` |
| Compliance certification | None | Claim matrix |

## License

The repository is licensed under the **Apache License, Version 2.0**. See [LICENSE](LICENSE) and
[NOTICE](NOTICE). ai browser protect is a modified version of the Privacy Guardrail project by DFKI; changes were made, and DFKI does not publish, sponsor, or endorse this modified version.

The public core is open source under Apache-2.0. Separately delivered enterprise-only modules and
services may be offered under commercial terms behind a clear build boundary. The decision is
recorded in [ADR 0009](docs/adr/0009-license-apache-2.md), which supersedes ADR 0008.

Third-party dependencies retain their own licenses. Keep `LICENSE`, `NOTICE`,
`THIRD_PARTY_NOTICES.md`, and generated third-party license sidecars in release artifacts.

## Support

- **Issues:** [GitHub Issues](https://github.com/andreasnahrgang/ai-browser-protect/issues)
- **Security and privacy reports:** `andreas.nahrgang@gmail.com` (see [SECURITY.md](SECURITY.md))
