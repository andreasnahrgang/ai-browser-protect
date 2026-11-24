# Privacy Guardrail

Privacy Guardrail is a Chrome extension that reviews text **before it reaches LLM chat pages** (ChatGPT, Claude, Gemini). It runs entirely on your device: local pattern recognition in a Rust/WASM pipeline, optional local transformer inference for names, organizations, locations and more, and a local native host for managed company rules. Nothing leaves the device.

It has two core concepts:

1. **Personal-data review.** Reviews a paste, shows what was detected, replaces selected items with placeholders or synthetic values, and restores the originals locally when a reply comes back.
2. **Company Secrets.** Reviews organization-specific identifiers — project codes, ticket IDs, internal references, and custom secrets — from a **signed, versioned rules pack**. The pack, trusted keys, and revocation list stay on the device; a Windows native-messaging host serves the active pack, and Intune can deploy it. The starter pack is a generic 10-rule reference and is **off by default** for consumer installs; a managed host can activate a tenant pack.

Both concepts are **assistive**, not a guarantee. Detection can miss content or flag harmless text, and neither feature claims legal anonymization, data-loss prevention, or regulatory compliance.

**Status:** public beta for Chrome desktop on supported chat sites. Company Secrets is an early second core concept: the pack contract, local trust chain, detection semantics, and Windows/Intune deployment path are implemented and tested, while tenant rollout remains an operator-managed step. Honest limitations and per-category caveats are in [`docs/user/detected-categories-and-limitations.md`](docs/user/detected-categories-and-limitations.md).

[![CI](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/actions/workflows/ci.yml/badge.svg)](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

## How it works

1. You paste; the content script intercepts and shows a review overlay with what was detected.
2. Detection runs locally: Rust/WASM pattern recognizers (with checksum validation and context scoring) plus an optional Local AI model (Transformers.js, WebGPU when available, CPU/WASM otherwise) for names, organizations, locations and more.
3. You confirm; the text enters the chat with placeholders or synthetic values, and the originals are kept in per-conversation scope and (optionally) the local identity vault.
4. When a reply contains your placeholders, a de-anonymization banner lets you restore the originals — resolved locally, never sent anywhere.

When a Company Secrets pack is active, its rules join the same review pass. Company matches outrank generic pattern matches but not structured PII (credit cards, IBANs, and similar) or your manual keep/replace decisions; severity only orders the review list.

## Supported sites

- `chat.openai.com` / `chatgpt.com`, `claude.ai`, `gemini.google.com`
- These four origins are the complete set the manifest grants host access to. Other chat-style pages are not covered by a generic fallback; see the release notes on [host permissions](docs/release/chrome-permissions.md).

For install-from-store, first-run orientation and troubleshooting see [`docs/user/`](docs/user/).

## Development

Prerequisites: Node.js 20.9+ (`engines.node` in `package.json`; CI pins Node 22), Rust (stable) with the `wasm32-unknown-unknown` target, Go (optional, native host).

```bash
npm ci
npm run build:wasm    # Rust -> wasm-bindgen -> crate/pkg
npm run dev           # webpack watch; load dist/ unpacked in chrome://extensions
```

Useful scripts:

| Script | What it does |
|--------|--------------|
| `npm test` | Main Jest suite (unit/integration, CJS) |
| `npm run test:components` | Svelte component tests (`@testing-library/svelte`, ESM/jsdom) |
| `npm run test:rust` | `cargo test` in `crate/` |
| `npm run build` | WASM + production extension build into `dist/` |
| `npm run check:svelte` | `svelte-check` (0 errors is the gate) |
| `npm run check:coverage-denominator` | Asserts every `src/**/*.ts` module appears in the coverage report (run after `npm test -- --coverage`) |
| `npm run lint` / `npm run fmt` | ESLint / Prettier |
| `npm run validate:ci` | Full CI gate: lint, format, tests with a coverage ratchet, svelte-check, version alignment, permission/privacy-boundary audits, Rust tests, bundle build, production-advisory report, and a blocking check for high advisories on direct runtime dependencies |

### Test standing

All suites run inside `npm run validate:ci`. The coverage ratchet lives in `jest.config.js` — raise it as gaps close, never lower it. `TEST_REPORT.md` carries the last measured run, including the per-suite counts.

Dependency updates arrive through `.github/dependabot.yml` (weekly npm and cargo pull requests; the inference runtime pair moves together). `npm audit --omit=dev` runs inside `validate:ci` and prints every production advisory. A high or critical advisory that a package in `dependencies` carries itself fails the run, because that is a bump this repository can make; inherited and transitive advisories stay informational so upstream noise does not block unrelated pull requests.

## Company Secrets

Company Secrets is the second core concept: a local, signed rules layer for identifiers that are sensitive to an organization but are not personal data. It runs on the same review overlay and the same local detection pipeline as personal-data review.

**What a pack contains.** A schema v2 pack carries identity (`packId`, `packVersion`, `publisher`, `keyId`), a compatibility range, and up to 1,000 enabled rules. Each rule names one of four entity types (`PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`, `CUSTOM_SECRET`), a pattern, and optional metadata: display label, replacement template, priority, severity, context keywords and window, allowlist, and positive/negative examples. Replacement templates expand `$1`/`${name}` captures; an empty template keeps the normal placeholder path.

**Trust and deployment are local.** A pack is signed with Ed25519 over its exact bytes. The Windows native host verifies the detached signature against administrator-owned trusted keys, applies the revocation list, and fails closed. There is no remote fetch, key server, or telemetry. The installer stores each version under `%ProgramData%\PrivacyGuardrail\packs\<packId>\<version>\`, verifies it with the host, switches `current.json` atomically, supports rollback, and restricts writes to SYSTEM/Administrators. The starter pack's detached signature verifies against the bundled default public key.

The starter pack is deliberately generic and **off by default** for consumer installs. A managed Windows/Intune install can activate the starter pack or a tenant pack through the host; tenant packs are organization-specific and are not part of this repository. Deployment is Windows/Intune-only in this cycle.

**Limits.** Rules are regular expressions with optional context and allowlist gates, so they can over-match or miss. Severity only orders review items; it never auto-approves or blocks. A templated replacement is a fixed label with no original value to restore, whereas a placeholder replacement remains restorable through the local vault when that setting is enabled. A tenant pack can encode organizational policy, but only the organization can validate that policy.

See the [pack authoring and trust guide](docs/developer/company-secrets-packs.md), the [Windows/Intune deployment guide](docs/release/company-secrets-deployment.md), and [ADR-0002](docs/adr/0002-company-secret-packs.md).

Operational notes:

- `native-messaging-host/build-intune.ps1` stages the Win32 package; wrapping into `.intunewin` needs the Microsoft Win32 Content Prep Tool, which Microsoft distributes as source only (`-IntuneWinAppUtilPath <path>` locally, or `-SkipWrap`).
- `install.ps1` takes a mandatory `-ExtensionId` (a 32-character `[a-p]` Chrome extension ID) and bakes it into the native messaging manifest.
- The Go host only forwards enabled rules; it does not judge regex validity. Its engine has a different dialect from Rust, so the extension submits enabled rules to the WASM pipeline and the pipeline's accept/reject report is the single authority on what runs.
- Host tests: `cd native-messaging-host && go test ./...` (also run by `build-company-secrets.yml` on host changes).

## Contributing

Branch from a topic, keep tests green (`npm run validate:ci`), and use Conventional Commits. Code style is enforced: ESLint and Prettier configs live at the repo root — `npm run fmt && npm run lint` before pushing. Rust follows `cargo fmt` + `cargo clippy` (0 warnings is the gate). See [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

| Path | Contents |
|------|----------|
| [`docs/user/`](docs/user/) | Install, first steps, troubleshooting (~chrome scope), detected categories and limits, Local AI explained, managing local data, safe bug reports |
| [`docs/developer/`](docs/developer/) | Building, model assets, architecture and import direction, releasing |
| [`docs/release/`](docs/release/) | Store listing, permissions rationale, privacy boundary, Company Secrets deployment, smoke-test checklist |
| [`docs/security/threat-model.md`](docs/security/threat-model.md) | Threat model |
| [`docs/adr/`](docs/adr/) | Architecture decision records |
| [PRIVACY.md](PRIVACY.md) / [SECURITY.md](SECURITY.md) / [SUPPORT.md](SUPPORT.md) | Data policy, security policy, support contact |
| [TEST_REPORT.md](TEST_REPORT.md) | Test report with current numbers |

## License

Apache License 2.0 — see [LICENSE](LICENSE). Third-party licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [NOTICE](NOTICE).

## Contact

Security-relevant reports: `pii@dfki.de` (see [SECURITY.md](SECURITY.md)). General support and bug reports: [GitHub Issues](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues) — for anything involving PII, read [`docs/user/reporting-issues-safely.md`](docs/user/reporting-issues-safely.md) first.
