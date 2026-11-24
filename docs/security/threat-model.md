# Threat Model

Privacy Guardrail is a public beta Chrome extension for local, assistive PII review before text is pasted into supported LLM chat apps. This document describes the intended security and privacy boundary for the public source at `git@github.com:andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets.git`.

## Assets

The extension handles:

- Clipboard text being pasted into supported chat inputs.
- Detected entity spans and category labels.
- Placeholder maps used to replace sensitive text with stable placeholders.
- Identity vault records used for consistent local placeholder restoration.
- Local settings, allow/block lists, Local AI state, and feedback/correction records when enabled.
- Company Secrets packs: rule patterns, display labels, replacement templates, context keywords, allowlists, and pack identity.
- The local Company Secrets trust root (trusted Ed25519 public keys and the revocation list), the active-version pointer, and the content-free pack status/cache.
- The pack-signing private key, which is held off-endpoint by release custody and is never part of the extension or repository.
- Packaged WASM, ONNX Runtime Web, and local model assets.

These assets should remain local to the browser profile unless the user deliberately exports or shares sanitized information outside the extension.

## Trust Boundaries

### Extension Pages

The popup, options page, background service worker, and offscreen document run as extension pages. They can use extension storage and message passing. Extension pages must not add telemetry, analytics, automatic crash uploads, remote feedback upload, or remote model inference without a new privacy and security review.

### Content Scripts

Content scripts run on the supported beta sites:

- `chatgpt.com`
- `chat.openai.com`
- `claude.ai`
- `gemini.google.com`

They should limit interaction to supported chat UI behavior needed for paste interception, review display, placeholder insertion, page status, and restoration where supported.

### Page Context Script

The clipboard interceptor includes a page-world script where needed to observe paste behavior. Treat this boundary as exposed to page behavior: only pass the minimum data needed, validate messages, and avoid trusting page-provided state for security decisions.

### Local Model Runtime

Transformer NER runs locally using packaged model and ONNX Runtime Web assets. The release package should include reviewed local assets. Runtime code must not fetch a remote model or send model input to a remote service.

### Native Messaging Host and Company Secrets Trust Root

A Windows native-messaging host reads the active Company Secrets pack from `%ProgramData%\PrivacyGuardrail` and returns enabled rules to the extension over the local native-messaging channel. The host is the authority on pack identity and signature state. It must not fetch packs or keys over the network, and the extension must treat the host reply as untrusted input that is validated before use.

The install tree is administrator-owned. `SYSTEM` and `Administrators` have full control; ordinary users have read and execute only, so the per-user browser process can launch the host and read the active pack but cannot change the pack, signature, pointer, trusted keys, or revocation list.

## In Scope Threats

- Accidental upload of pasted text, prompts, responses, detected entities, identity maps, vault data, feedback logs, or model input.
- Overbroad extension permissions or host access.
- Unsupported-site behavior being mistaken for supported beta protection.
- Silent Local AI degradation that leaves users with weaker detection without a clear state.
- Unsafe public issue reports containing real personal data, secrets, prompts, responses, or private documents.
- Supply-chain and license risk from bundled model/runtime assets.
- Extension storage exposure through browser profile compromise or local machine compromise.
- A tampered, substituted, or rolled-back Company Secrets pack changing what is detected or replaced.
- A malicious or careless tenant pack over-matching, missing identifiers, or using pathological patterns that degrade responsiveness.
- Compromise of a trusted public key or the off-endpoint pack-signing private key.
- Company Secrets status or cache leaking matched text, prompts, responses, or other user content.
- Deployment drift: a revoked, unsigned, stale, or failed-upgrade pack remaining active while the endpoint looks healthy.

## Non-Goals

Privacy Guardrail does not claim to:

- Prevent every sensitive-data disclosure.
- Provide legal or regulatory compliance.
- Protect against a compromised browser, operating system, Chrome profile, or malicious extension with broader permissions.
- Protect content after the user sends it to a third-party site.
- Support generic/custom sites in the first public beta.
- Replace organizational data-loss prevention controls.
- Guarantee that a tenant-authored Company Secrets pack is correct, complete, or lawful for that organization.
- Protect against a compromised `SYSTEM` account, a malicious administrator, or an attacker who can rewrite the administrator-owned trust root and pack files together.

## Controls

- Local deterministic detection runs through the bundled Rust/WASM engine.
- Local transformer detection uses packaged assets when available.
- Company Secrets packs are signed with Ed25519 over their exact bytes. The host verifies a detached `.sig` against administrator-owned trusted keys, rejects unknown or malformed keys, applies a revocation list, and fails closed on a missing, unsigned, tampered, unsupported, or revoked pack.
- The installer stages a pack under a versioned directory, asks the host to verify it, and only then switches `current.json` through a temp-file rename. A failed verification leaves the previous version active; explicit rollback re-verifies its target.
- The `%ProgramData%\PrivacyGuardrail` tree grants write access only to `SYSTEM` and `Administrators`; ordinary users are read-and-execute. Language-neutral SIDs keep the ACLs correct on localized Windows installs.
- The Intune detection script checks the active pointer, pack/pointer version agreement, signature shape, trusted key, registry signature state, and the host's own verification instead of treating file existence as health.
- Pack rules pass through the same typed validation and WASM accept/reject report as other detection input. Per-pattern and total compile budgets reject pathological packs with `compile budget exceeded`; a `RegexSet` prefilter limits capture work to matching patterns; context windows and per-rule allowlists reduce false positives.
- Company Secrets status is content-free: pack identity, rule count, signature state, last sync, rejected-rule reasons, and a bounded error code. Matched values, prompts, responses, and rule contents are never put in status or logs.
- The public beta support scope is limited to Chrome desktop stable and the supported sites listed above.
- Public docs and issue templates require synthetic or sanitized examples.
- Sensitive security/privacy reports are routed through `SECURITY.md`.
- Generated model assets, local model sources, local test corpora, and private planning docs are excluded from Git.
- Release validation must include permission review, source-boundary review, model-free checks, strict model-asset checks, manual site smoke tests, and package review.

## Residual Beta Risks

- Detection can miss sensitive content or flag harmless content.
- Supported sites can change their DOM or paste behavior without notice.
- Local AI may be unavailable on some systems or may fall back to slower CPU/WASM execution.
- Local storage persists in the browser profile until the user clears it or the extension removes it.
- Model/runtime dependencies may require renewed license and provenance review before each public release.
- Manual Chrome Web Store upload can select the wrong artifact unless the package checksum is checked against the GitHub pre-release.
- A tenant pack can be syntactically valid and still over-match, miss an identifier, or encode a policy the organization later disputes.
- Revocation and key rotation reach the endpoint through an administrator action; the extension does not poll a remote authority.
- A fixed replacement template is not reversible. Users who need restoration should leave the template empty so the placeholder/vault path applies.
- The Windows/Intune deployment path is the only managed path in this cycle; other platforms have no native host.
