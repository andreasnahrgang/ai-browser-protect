# Changelog

All notable public changes to Privacy Guardrail will be documented in this file.

The project follows public beta release notes for `0.x` versions.

## [Unreleased]

- Structured paste (Stage A) per ADR 0012 is active, not behind a feature flag (audited 2026-12-22: `src/content/paste-interceptor.ts:238-253` routes parsed tables through `parsePastedTable`; 7 suites/95 tests green; `check-structured-tables` exit 0; see `docs/status/capability-matrix.md`): a table parser with the ADR 0012 caps and a visible plain-text fallback, RFC-4180 TSV redaction that keeps a redacted cell from bleeding into its neighbour, a cell-matrix overlay model with merge anchors, and their parser/redaction/overlay tests. The shared WASM core gained `detect_company_cells`, which scans cells under one global time budget and reports `complete`, `partial`, or `skipped` per cell so an unscanned cell is never presented as clean. The paste path reads `text/plain` and `text/html`; file uploads, `.xlsx`/`.docx`/PDF parsing, and file redaction are not part of this work.
- Company Secrets gained a selectable baseline (`companySecrets.baseline`: `none`, `core10`, `extended20`; default `core10`). It filters only baseline concept rules whose id starts with the reserved `cs-` prefix; identifier rules and customer rules without that prefix stay active, the cache keeps the unfiltered set, and a tier change re-applies from the last known good rules. The options page has a baseline selector that is locked under managed policy and persists to `chrome.storage.sync` in demo mode. The 20 concept rules ship as inline managed-policy examples under `examples/company-secrets/` with a corpus gate; a signed concept pack is not available yet and needs the offline release signing key.

## [0.7.1] - 2027-01-01

- Chrome Web Store MV3 external-code hotfix: removed the bundled `@huggingface/transformers` jsDelivr `wasmPaths` fallback from emitted extension JavaScript and added a release build guard that rejects external runtime CDN URLs (`cdn.jsdelivr.net`, `unpkg.com`, `cdnjs.cloudflare.com`, `esm.sh`) in packaged JS/MJS. The extension already configured local `vendor/onnxruntime-web/...` assets; only the dead CDN fallback was removed. No license change.

## [0.7.0] - 2026-12-14

- The MCP server package now includes a Claude Code PreToolUse gate: `pg-hook-claude.mjs` (stdlib-only; canonical `hookSpecificOutput` deny JSON on stdout; deterministic fail-closed on unreadable input, scanner timeout, or missing scanner; metadata-only reasons and a JSONL audit trail) plus a consent installer for project or user settings (idempotent, backup, `onFailure: block`, timeout 10 s over an internal 4 s deny budget). The bypass matrix, calibration notes, and documented expansion options (Stop hook, `updatedInput`, `ask`; PreCompact deliberately not enabled) live in `mcp-server/README.md`. Editor-agnostic pre-commit and CI templates ship with the VS Code plugin and close the local-bypass paths as the second layer.
- An offline (air-gap) bundle assembler ships with the release tooling: `npm run package:offline-bundle` folds the built host staging, the signed pack with its trust root, and the reviewed extension ZIP into one folder with a per-file `SHA256SUMS` (covering the packaged detection models through the ZIP checksum) and an offline install README. The build workflow can assemble the same bundle on dispatch via `extension_zip_url`.
- The native messaging host now also ships as an MSI (`build-msi.ps1`, WiX): silent install, upgrade, and uninstall through `msiexec`, the same ProgramData layout, registry keys, detection values, and least-privilege ACLs as `install.ps1` (language-independent SDDL). The CI verify job exercises the silent paths; the package job uploads the MSI next to the `.intunewin`. Scope limits (build-time extension id, signed packs only) are documented in the deployment guide.
- The host gained an offline verifier: `CompanySecretsHost.exe -verify <pack> [-keys <trust-root>]` runs the same trust-root, revocation, and signature checks as the rules request, prints a JSON summary, and reports the verdict in the exit code. It closes the pre-deployment gap listed in the deployment guide and ships in the offline bundle README.
- The Windows integration test now covers pack rotation and the endpoint-side rollback, with a timer asserting the one-hour budget; the deployment guide documents the staged rollout ring model (pilot, ring 1, ring 2, broad, with exit gates and pinning) and the full rollback runbook.
- A migration test pins the upgrade from public 0.5.0: a full 0.5.0 storage state (settings, plaintext vault, feedback, conversation records) loads into the current build with no field loss, and enabling vault encryption migrates every record into the envelope. Downgrading after encryption is documented as unsupported: remove encryption or export plaintext before installing an older tag.
- The CI chain now runs an ESLint correctness gate (`npm run lint`, wired into `validate.js ci` and `release-strict`). Formatting stays out of the gate: introducing a formatter would re-churn every file without a behaviour change.
- A manifest test now pins the extension CSP for both builds: local scripts only (`'self'` plus WASM), identical in the public and enterprise manifests, and not forokable through the enterprise overlay.
- The DPO and legal review package reflects the implemented SIEM stage 2a (opt-in, metadata-only, default off, host-side bearer webhook; mTLS remains open; Stand 2026-12-22: mTLS implementiert/getestet, ADR 0021), and `PRIVACY.md` states that the public store build ships no forwarding.
- A works-council briefing (`docs/security/betriebsrat-briefing.md`) documents the monitoring-relevant points for employee representations before an enterprise rollout.
- Documentation files under `docs/` now declare their doc face in line 1 (`internal`, `evidence`, or `external`, ADR 0013), enforced by `npm run check:docs`: the claim word guard follows the external face, and no external or evidence document may link to an internal one, so planning vocabulary cannot be cited as a product claim.
- A local stdio MCP server for CLI agents (official MCP SDK) ships with four tools — `scan_text`, `scan_files`, `redact`, `policy_check`; every response is metadata-only (no original values in any response field, enforced by tests), the policy file is read fail-closed, and 13/13 tests pass, including a real stdio protocol smoke. Client registration snippets for CLAUDE.md/AGENTS.md live in mcp-server/README.md.
- `pgscan`, a Rust CLI, scans stdin or files with `--min-confidence`, prints metadata-only JSON on stdout, and exits 0 for clean, 2 for findings, 1 for error; cargo test reports 0 failures.
- A shared engine contract (schemas/engine.contract.md) now documents the boundary between the WASM engine and every channel — extension, MCP server, editor — with contract tests on both sides.
- The VS Code extension implements phases B0–B2: on-open/on-save incremental scanning with the WASM engine in process, diagnostics with a typed-placeholder quick fix, a "Scan workspace" command and status item, Copilot MCP hosting of the same stdio server (VS Code 1.102+), a consent-based Copilot PreToolUse hook gate that denies high severity with a metadata-only reason and always exits 0, a pre-commit consent installer for lefthook/husky, GitHub/GitLab CI templates that fail on severity, and paste redaction offered via DocumentPasteEditProvider — offered, never forced, because the API replaces pasted content and has no deny path. 39/39 tests pass in 10 suites.
- Per-call performance logging on the MCP server (engine init measured separately, warm/cold split) is summarized by `node scripts/latency-report.js <log>`.
- The VSIX (privacy-guardrail-vs-0.1.0.vsix, ~5 MB, including the hook, the templates and LICENSE) is built; Marketplace publication is pending owner steps (publisher account and naming).

## [0.6.0] - Public Beta

- A company's own rules now arrive as a signed pack that the machine verifies before any rule is applied. The Intune package installs the pack, its signature, and the tenant's public key in one step; the build refuses a package whose pack has no verifying key, and a failed rollout can be undone by pointing back at the previous pack file. Rotation, key installation, and revocation stay local file operations owned by the administrator.
- Company rules can now be narrowed and suppressed: a rule may require one of its keywords to appear near a match, and a rule's allowlist keeps known-safe values from being reported. Packs that use either declare the extension version that first enforces them, so an older extension refuses the pack rather than applying it without its narrowing.
- A rule's severity now means something in the review: matches from high-severity rules stay selected and cannot be deselected, retyped, or dismissed in the review overlay, and managed policy can extend the lock to medium severity. Detection itself is unchanged, and pasting the original text remains the deliberate way out.
- The pack checker now fails a rule whose own examples disagree with it: every positive example must match the rule's pattern, and no negative example may. A rule that does not do what its author documented is refused at the gate instead of shipping.
- Rules may carry a display label, which now appears in the review overlay and the rule test console. The text actually inserted remains label-based placeholders, as before.

## [0.5.0] - Public Beta

- Privacy Guardrail now recognizes a chat by what is on the page instead of by its web address. It used to carry a list of what a conversation's address looks like on each site, and a site quietly changing that shape was enough to lose your replacements — which happened twice in two releases. A replacement is now filed under a conversation when it is actually seen in that conversation's messages, so a site renaming a chat, redesigning its pages, or serving you a different layout no longer costs you anything. This also works on chat sites the extension has no specific knowledge of.
- Placeholders that come back unchanged can now be restored even when Privacy Guardrail has no record of the conversation at all. Previously a chat it had lost track of offered nothing; the worst case is now that placeholders the AI has garbled — different capitalization, missing brackets — are not offered, while intact ones still are.
- Privacy Guardrail now reviews pastes on a chat page even when it no longer recognizes the site's message box, by using the box you actually pasted into. It used to let those pastes through unreviewed. The popup says quietly when it is working this way, so you can tell that something about the site has changed, and the stronger on-page warning is now reserved for pastes that genuinely were not reviewed.
- The reveal banner now appears on replies even when a site has changed how it marks them up, and its count grows as Privacy Guardrail recognizes more of the conversation instead of being fixed at the moment the banner appeared. Reveal never writes into the message box or any other field you can type in.
- Privacy Guardrail no longer stores your original values against a conversation. What it remembers about a conversation is now only which replacements were used in it; the original values live solely in the identity vault, where the options page lets you see and edit them. A conversation recorded against the wrong page can no longer reveal anything.
- With cross-session memory switched off, no original values are written to durable storage at all. They previously went to a store with no way to inspect them, which meant the setting relocated your data rather than stopping it being kept. Restoration still survives reloading a page and moving between conversations for as long as the browser is open, and nothing outlives the browser session.
- Conversations recorded by earlier versions keep working after the update. Nothing is migrated, rewritten or deleted, and conversations broken by the previous address matching start working again as soon as their placeholders are seen on the page.
- Fixed pastes not being reviewed on chat pages whose message box is inside an encapsulated editor, which read as no message box at all.
- Fixed reviewed text being inserted in the wrong place, or lost, when a site rebuilt its page while the review was running. It now goes back to the box the paste came from.
- Fixed replaced values being forgotten on ChatGPT, in the layout ChatGPT now also serves to signed-in users on the desktop. Version 0.4.2 fixed this for the classic layout, but the newer one gives a conversation a web address of a different shape, which the extension did not recognize as a conversation at all. Sending the first message therefore looked like a switch to a different chat: the replacements recorded while composing were discarded instead of moved across, so replies came back with placeholders that could no longer be turned back into your original values. Beyond the missing reveal, this also reset the numbering, so a later paste in the same chat could reuse a label such as the first person placeholder for a different person. Chats started before this fix still have their replacements filed under the "new chat" screen, but they are no longer lost: intact placeholders in those chats are recognized again from the identity vault.
- Fixed Local AI marking the wrong text in a paste, and missing most of a long one. Detected values were located by searching the paste for each fragment the model returned, so a fragment that occurs more than once could be marked at the wrong occurrence, and the surrounding words could be swept in with it. Positions now come from the model's own tokens. Long text was also split by character count rather than by how much the model can read at once, so roughly the last two thirds of a long paste was never scanned; it is now split by what the model actually reads, including a token-limit check on the final inputs when alignment needs a fallback.
- Hardened Local AI span recovery: identifier repairs preserve confident detections, email-domain repairs keep adjacent companies separate, and literal tokenizer control strings no longer shift highlights onto the wrong occurrence. Multiword confidence now considers each word instead of only the opening word.

## [0.4.2] - Public Beta

- Fixed replaced values being forgotten once a new chat got its own address. Starting a chat, pasting something that was replaced and sending it moves the page from the "new chat" screen to the conversation's own URL, and the replacements stayed filed under the screen you left — so after a reload the reply could no longer be turned back into your original values. They now move with the conversation, and switching between existing chats without a page reload loads the right conversation's replacements.
- Fixed the reveal banner missing replies that arrive in bursts. A reply that paused mid-stream for longer than half a second was only inspected up to that pause, and a reply that was still empty when first checked was written off for good — in both cases the replaced values that arrived afterwards were never offered for reveal.
- Fixed Privacy Guardrail not recognizing the message box on ChatGPT when signed out, so no review was offered before pasting. That ChatGPT layout renders the message box as a plain text field instead of the rich editor the extension was built against. Both layouts are now recognized, and pasting keeps the cursor where you left it in either.
- Fixed the de-anonymization banner not appearing on ChatGPT replies in that same layout.
- Fixed chat sites added by a later release staying inactive for existing installs. The list of supported sites is kept in your settings, and once it had been written it was never reconciled with the sites a newer version knows about — so on a newly supported site the toolbar icon stayed inactive and Local AI never warmed up, while pastes were still reviewed. Updating now adds the sites a release brings with it, without dropping anything already in the list.
- Privacy Guardrail now tells you when it cannot find a chat page's message box. Chat sites change their layout, and when one changes enough that the extension no longer recognizes where you type, pastes went through without review while the extension still looked healthy. Pasting into a page it cannot attach to now shows a warning on the page and a status note explaining that pastes there are not reviewed, until reloading the page restores it.
- Privacy Guardrail now tells you when it has switched itself off. If it fails to start on a page, pastes are no longer reviewed for the rest of that page's visit, and it previously gave no sign of this at all — so you could keep pasting while believing you were covered. It now shows a warning on the page and asks you to reload.
- Renamed the **Intercept clipboard** setting to **Intercept copy**. It only ever governed the offer to restore original values when you copy text out of a chat; it never affected the review of text you paste, which follows the master protection toggle. The old name suggested it covered both directions.
- The privacy policy now has a Clipboard Access section spelling out when the extension reads or writes clipboard content, that it holds no clipboard permissions, and that it runs only on the supported chat sites.

## [0.4.1] - Public Beta

- Reduced the packaged extension from about 408 MB to about 167 MB by shipping the optimized Local AI model. Version 0.4.0 added the tooling for this but still packaged the unoptimized model assets.
- The bundled tokenizer is now 5.6 MB instead of 16.8 MB, and the 4-bit model weights 167 MB instead of 433 MB, because the model vocabulary is restricted to Latin, Greek, and Cyrillic scripts and word embeddings are stored as int8.
- Local AI's vocabulary now covers Latin, Greek, and Cyrillic only. Names and addresses written in other scripts, for example Chinese, Japanese, or Arabic, are less likely to be flagged by Local AI. Pattern detection is unchanged.
- Corrected documentation that still described a selectable full-precision (fp16) model. The extension ships a single 4-bit (q4f16) build for both the WebGPU and the CPU/WASM path.

## [0.4.0] - Public Beta

- Fixed ChatGPT paste interception so the local review flow blocks the native paste before the user approves it.
- Reduced the shipped Local AI package size by deduplicating WASM assets, pruning the tokenizer vocabulary, and quantizing embedding weights to int8.
- Added reproducible tooling and documentation for preparing the optimized BardsAI model assets.

## [0.3.2] - Public Beta

- Added terms of use, release legal notices, and packaged legal documents for GitHub release artifacts
- Surfaced legal and support links in the popup and options UI

## [0.3.1] - Public Beta

- Reused the stored system compatibility check for WebGPU detection, avoiding an extra adapter probe that could fail while Local AI loads
- Improved the supported-page status chip: Local AI model load failures now show the underlying error detail, and CPU fallback is surfaced when Local AI is running without WebGPU
- Made content-script runtime messages best-effort so stale page scripts do not surface errors after the extension is reloaded
- Clarified privacy policy and Chrome Web Store listing wording

## [0.3.0] - Public Beta

Version 0.2.4 was an internal version bump that was never published; its changes are included here.

- Reduced Local AI memory use: both WebGPU model files now ship in ONNX external-data format, removing the multi-gigabyte memory spike while the model loads
- Added a GPU model precision choice to the Local AI model picker (popup and options page): a compact 4-bit (q4f16) default that keeps Local AI around 1 GB of RAM while loaded, and a full-precision (fp16) option that uses slightly more RAM and roughly twice the GPU memory
- Switching the model or precision now reloads Local AI immediately so the change takes effect right away
- Added automatic Local AI warmup while active on a supported chat page on capable systems, with options to control retention and the inactivity unload timeout
- Surfaced raw Local AI model labels in debug output
- Migrated toast notifications to the design system
- Updated privacy and legal disclosures

## [0.2.3] - Public Beta

- Added BETA badge to the popup and options page headers
- Filled in Impressum legal notice with provider, project, and DPO contacts
- Adjusted accent color
- Removed the GitHub Actions CI workflow (validation runs locally via `npm run validate:ci`)

## [0.2.2] - Public Beta

- Shortened extension description to fit the Chrome Web Store 132-character limit

## [0.2.1] - Public Beta

- Reframed extension description and popup messaging
- Added Impressum / legal notice link to README

## [0.2.0] - Public Beta

Initial public beta placeholder.

Planned release notes will cover:

- Chrome desktop beta support for ChatGPT, Claude, and Gemini.
- Local assistive PII review before paste.
- Pattern-based detection and optional packaged Local AI detection.
- Local placeholder mapping and restoration support where available.
- Public documentation for privacy, security, support, contribution, and release workflows.

This beta does not guarantee complete detection, prevention of disclosure, or regulatory compliance.
