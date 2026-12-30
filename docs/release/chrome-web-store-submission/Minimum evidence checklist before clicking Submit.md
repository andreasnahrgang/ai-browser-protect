<!-- doc-face: internal -->
# Minimum evidence checklist before clicking Submit

Date: 2026-12-30. Item: **ai browser protect** `0.7.0`. Each line has: the check, why it matters, and how to evidence it. A box is only ticked when the evidence exists for the final uploaded package, not for the repo draft. Repo-side fixes completed on 2026-12-30 include the keyless Enterprise manifest and docs, manifest description override, Enterprise packaging/version/CI support, keyless-all-releases packaging with a fail-closed `key` guard, signing fail-closed, and the listing reconciliation; boxes remain unticked until the final package/account evidence exists.

Legend: `[ ]` not yet evidenced · `[x]` evidenced for the final package.

## A. Identity and legal

- [ ] **A1. No `[REQUIRED: ...]` placeholder remains in any field to be pasted.**
  - Why: the dashboard rejects/stalls on missing legal, policy, support or publisher fields; an outdated controller is a legal and policy defect.
  - How: the three public HTTPS URLs in `public-store-listing/detailed-description.md` (privacy, terms, support) were replaced on 2026-12-30 with live pages on `https://ai-browser-protect.com/` and verified HTTP 200; no `[REQUIRED: ...]` placeholder remains in any pasted listing field. Read the final listing text end to end before pasting into the dashboard.
- [ ] **A2. Legal publisher/provider identity is decided and matches the CWS publisher account.**
  - Why: publisher verification and the privacy policy controller must describe the real operator.
  - How: provider supplied as `Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria, andreas.nahrgang@gmail.com`; `PRIVACY.md`, `TERMS.md`, `IMPRESSUM.md`, `SUPPORT.md`, `SECURITY.md` and the website pages were rewritten to that provider; verify the dashboard publisher name matches and record the operator confirmation.
- [ ] **A3. DFKI attribution and permission are settled.**
  - Why: the fork credits DFKI and reuses Apache-2.0 material; it must not imply DFKI publishes or endorses the Enterprise item.
  - How: DFKI is credited as upstream author only in [detailed-description.md](public-store-listing/detailed-description.md) and [difference-from-dfki.md](dfki-difference/difference-from-dfki.md); DFKI/DSA logos and "by DFKI" lockups were removed from the website/listing assets. Written permission is required only if DFKI marks are later used.
- [ ] **A4. Enterprise privacy policy, terms, support and source/release URLs exist and resolve over HTTPS.**
  - Why: CWS requires an accessible privacy policy and working support link; dead URLs fail review.
  - How: source/release URL is `https://github.com/andreasnahrgang/ai-browser-protect`; the public pages are live at `https://ai-browser-protect.com/datenschutz.html` (also `/en/privacy.html`), `https://ai-browser-protect.com/terms.html` and `https://ai-browser-protect.com/support.html`, all verified HTTP 200 on 2026-12-30. Still open in a private browser window and record the URL/status before submitting.
- [ ] **A5. The published privacy policy contains the required Limited Use statement.**
  - Why: User Data policy disclosure must be present on the policy URL.
  - How: search the live policy page for the sentence present in `[PRIVACY.md](../../../PRIVACY.md)` and `website/public/datenschutz.html` / `en/privacy.html`. Verified 2026-12-30: the verbatim Limited Use sentence is present on live `https://ai-browser-protect.com/datenschutz.html` and `https://ai-browser-protect.com/en/privacy.html`.

## B. Manifest and package

- [ ] **B1. The uploaded ZIP's `manifest.json` says `ai browser protect`, has the aligned Enterprise description, version `0.7.0`, and no `key` field.**
  - Why: manifest metadata is fixed for the upload; the Chrome Web Store rejects a manifest `key` (`Das Feld "key" ist im Manifest nicht zulässig.`).
  - How: upload ZIP in `release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip`; `unzip -p` its `manifest.json` and verify name, `description` matching `short-description.md`, version `0.7.0`, and absence of `key`. All release ZIPs are keyless by construction (`package-release.js` strips `key` in every archive and hard-fails if a packaged manifest still contains `key`).
- [ ] **B2. `manifest.enterprise.json` has no `key`; the build strips an inherited public key and rejects an overlay `key`; `npm run check:extension-id` asserts the Enterprise manifest is keyless.**
  - Why: the Enterprise manifest must stay keyless so the archive is upload-safe and the Chrome Web Store assigns the item ID; the public build keeps its key-derived ID `gpjhocajjbfabmaamiabdnnmckfapbkl`.
  - How: `npm run check:extension-id` output must show `manifest.json extension ID: gpjhocajjbfabmaamiabdnnmckfapbkl` and `manifest.enterprise.json has no "key" (CWS assigns the extension ID).` `kbjpjdaankeccmhcpkcleimcmhlahhlk` is only a legacy keyed local/development ID retained in existing native-host reference defaults/installer backward compatibility.
- [ ] **B3. Manifest permissions are exactly `storage`, `offscreen`, `tabs`, `alarms`, `scripting`, `nativeMessaging`, with optional host `https://*/*`, four chat host permissions and `storage.managed_schema`.**
  - Why: any unexpected permission is a new review item and a rejection risk.
  - How: `npm run check:permissions` output and the extracted `manifest.json`.
- [ ] **B4. The uploaded ZIP is `release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip`, not the public `package:release` ZIP, a stale `0.6.0-dev` ZIP, or a legacy keyed artifact.**
  - Why: the public ZIP has the wrong name/description and missing Enterprise permissions; every release ZIP is keyless by construction, and the old rejected keyed ZIP was moved out of the repository's `release/` tree to a local backup and must not be uploaded.
  - How: confirm `release/STORE_UPLOAD_ONLY/` contains only the ZIP, its `.sha256` and `README.txt`; record the checksum (`939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`, 409,498,800 B, 267 entries); extracted manifest inspected (no `key`).
- [ ] **B5. No native host binary, private key, `.pem`, dev-only or test-only files are in the uploaded keyless ZIP.**
  - Why: the host is customer-installed separately; shipping secrets or dev artifacts is a security and policy failure.
  - How: `unzip -l AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` and search the contents list against the forbidden package prefixes in `scripts/release-contents.js`; confirm no `key` in `manifest.json`.
- [ ] **B6. No `eval(`, `new Function(` or Node `require` fallback exists in shipped JS/MJS, and CSP is `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`.**
  - Why: upstream rejection history involved eval/remote-code findings; the final answer must match the uploaded code.
  - How: inspect extracted JS/MJS for `eval(`, `require(` and `new Function(`; the build fails if any emitted `.js`/`.mjs` asset contains `eval(` or `new Function(` (`ForbidDynamicCodePlugin` in `scripts/extension-packaging.js`), the packaged ONNX Runtime embind helper is rewritten at build time into an equivalent closure by `scripts/strip-embind-new-function.js`, and the model-free Enterprise build scan found no `eval(` or `new Function(` in shipped dist JS/MJS (see `reviewer-objections/06-eval-in-bundle.md`). Read CSP from the extracted manifest and run `npm run check:privacy-boundary`.
- [ ] **B7. Model, ONNX runtime, WASM and content scripts are packaged locally.**
  - Why: local inference must not depend on a remote URL.
  - How: list the extracted `models/`, `vendor/onnxruntime-web/`, `wasm/` and `content/` paths.

## C. Permissions and behavior evidence

- [ ] **C1. Every permission justification is pasted from the prepared exact-text files.**
  - Why: reviewers match each declared permission to a justification; gaps cause rejection.
  - How: compare the pasted dashboard fields with `permission-justifications/*.md`.
- [ ] **C2. The optional-host and `scripting` behavior is evidenced: no install-time wildcard, exact-origin grant from the Options page, 20-host cap, revocation possible.**
  - Why: these are the highest-scrutiny Enterprise-only permissions.
  - How: read [optional-host-permissions.md](permission-justifications/optional-host-permissions.md), [scripting.md](permission-justifications/scripting.md), [02-scripting-and-optional-hosts.md](reviewer-objections/02-scripting-and-optional-hosts.md); cite the code paths they reference.
- [ ] **C3. `nativeMessaging` scope is evidenced: one fixed host name, Enterprise-origin-only allowlist (store-assigned CWS origin), `sendNativeMessage` only, host not in the package.**
  - Why: sensitive permission; the reviewer cannot install the host.
  - How: [nativeMessaging.md](permission-justifications/nativeMessaging.md) and `native-messaging-host/com.privacyguardrail.secrets.json` (the reference default retains the legacy keyed local/development origin `kbjpjdaankeccmhcpkcleimcmhlahhlk` for backward compatibility).
- [ ] **C4. Production signing verification is confirmed in the final release build.**
  - Why: host-fetched rules/policy must be rejected when unsigned or tampered; the answer to a remote-rules question depends on it.
  - How: fail-closed extension sync plus Go host `requireSignedBuild` enforcement and `build-intune.ps1 -RequireSigned` are implemented; GitHub secrets `PG_RULES_SIGNING_KEY`, `PG_RULES_PUBLIC_KEY` and `PG_POLICY_PUBLIC_KEY` are configured; a temp Go host built with production flags served signed rules and a signed policy bundle and rejected unsigned rules. Remaining: run the real Windows `build-intune.ps1 -RequireSigned` package build, inspect the produced host, and record output/checksum.
- [ ] **C5. Data-use answers disclose optional host and SIEM behavior accurately.**
  - Why: an unqualified "nothing leaves the device" claim would contradict optional customer-controlled export.
  - How: compare with `privacy-practices/` and the exact wording in the dashboard.
- [ ] **C6. No clipboard permission and no `activeTab` permission.**
  - Why: unused permissions weaken the least-privilege case.
  - How: extracted manifest permissions list.
- [ ] **C7. The native messaging host allowlist includes the store-assigned CWS item origin before Enterprise native-messaging features are expected to work on a CWS-installed copy.**
  - Why: the uploaded Enterprise manifest has no `key` and the Chrome Web Store assigns the item ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm` if that draft is used); a keyless unpacked build gets a browser path-derived ID. The legacy keyed local/development origin `chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/` remains in reference defaults/installers for backward compatibility but does not match the CWS-installed extension.
  - How: after the store assigns the item ID, install or rebuild the host with `install.ps1 -CwsExtensionId <CWS_ITEM_ID>` or `PG_CWS_EXTENSION_ID` (MSI: `build-msi.ps1 -CwsExtensionId <CWS_ITEM_ID>`), or add `chrome-extension://<CWS_ITEM_ID>/` to `allowed_origins` in the installed `com.privacyguardrail.secrets.json` and reinstall/repackage the host; verify the installed manifest `allowed_origins`.

## D. Store listing fields and assets

- [ ] **D1. Item name, short description and detailed description are pasted from the final exact-text files.**
  - Why: these are the reviewer-facing claims; mismatches with the manifest cause questions.
  - How: compare the dashboard fields with `public-store-listing/`.
- [ ] **D2. The short-description source of truth is settled and present in the final manifest and dashboard.**
  - Why: the manifest description and dashboard summary must agree; pasting a different text creates inconsistency.
  - How: the exact text in `public-store-listing/short-description.md` is now also the Enterprise overlay manifest `description` and the reconciled listing doc; verify it in the extracted final manifest and the live dashboard after publishing.
- [ ] **D3. Single-purpose description is pasted.**
  - Why: required field; must match actual enterprise features.
  - How: compare with [single-purpose-description.md](public-store-listing/single-purpose-description.md).
- [ ] **D4. Category, language, icon and screenshots are provided.**
  - Why: listing requirements; screenshots must show the real UI.
  - How: dashboard preview and the screenshot shot list; Frames 01, 02, 03, 05, 06 and 08 in `screenshots/staging/` were captured on 2026-12-30 from the renamed Enterprise build (commit `c3e7950`) and OCR-checked for sidebar/account/IP redactions; frame 04 remains pending a throwaway Claude test account (logged-out `claude.ai/new` redirects to login/Cloudflare); frames 07, 09 and 10 were recaptured from commit `98492d2`; all nine frames await operator visual signoff. Do not fabricate screenshots.
- [ ] **D5. The listing visibly differs from the DFKI listing.**
  - Why: duplicate-content spam policy risk.
  - How: difference text in detailed description and [difference-from-dfki.md](dfki-difference/difference-from-dfki.md); side-by-side review with the DFKI item.

## E. Reviewer test path

- [ ] **E1. Test instructions are pasted from the prepared file.**
  - Why: the reviewer needs a reproducible no-account test path; the native host is absent.
  - How: compare the dashboard Test instructions field with [reviewer-test-instructions.md](test-instructions/reviewer-test-instructions.md).
- [ ] **E2. The synthetic sample works as documented.**
  - Why: the sample must contain only fake data and trigger visible review.
  - How: run the documented steps on a supported chat site with the uploaded build.
- [ ] **E3. Core paste review works without the native host.**
  - Why: the host is not in the package; core flow must not depend on it.
  - How: install the uploaded ZIP in a clean Chrome profile, follow the test instructions, record the result.

## F. Account and distribution

- [ ] **F1. Publisher account paid and 2-step verification enabled.**
  - Why: publishing prerequisite.
  - How: dashboard account settings.
- [ ] **F2. Publisher contact email and publisher name verified.**
  - Why: review communication and listing identity.
  - How: dashboard verification state.
- [ ] **F3. DSA trader / non-trader declaration completed.**
  - Why: required declaration; changes what is shown on the listing.
  - How: dashboard declaration status.
- [ ] **F4. Publisher website verified in Search Console.**
  - Why: verified publisher URL requirement.
  - How: Search Console verification record.
- [ ] **F5. Visibility is decided (Public / Unlisted / Private) and, if a parallel beta listing is used, its name suffix and description prefix follow the beta rule.**
  - Why: all visibilities are reviewed; beta naming is a policy requirement.
  - How: written decision in the submission record.
- [ ] **F6. Account has no blocking rejection/hold.**
  - Why: an account-level issue can block the new listing.
  - How: dashboard status screenshot.

## G. Gate output and final evidence record

- [ ] **G1. `npm run check:extension-id`, `npm run check:permissions`, `npm run check:privacy-boundary`, `npm run version:check`, `npm run validate:ci`, `npm run check:docs` (and tests where applicable) passed on the final tree.**
  - Why: these are the repo's own evidence that the claims are not only text.
  - How: save the command output in the release record; note the commit and date. Targeted checks (docs, site claims, permissions, extension ID, privacy boundary, version, signing tests, model-free Enterprise build, Enterprise package dry-run) pass on the current working tree; the full `validate:ci`, a fresh clean-tree keyless release ZIP build, and final Windows host package build remain for the release operator. `npm run check:extension-id` is expected to print `manifest.json extension ID: gpjhocajjbfabmaamiabdnnmckfapbkl` and `manifest.enterprise.json has no "key" (CWS assigns the extension ID).`
- [ ] **G2. Final package checksum and version are recorded.**
  - Why: proves what was uploaded and supports a later fix.
  - How: SHA-256 of `release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` (from its `.sha256`, `939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`, 409,498,800 B, 267 entries) and the version; store alongside the submission record.
- [ ] **G3. Response plan is ready.**
  - Why: no one-click CWS rollback; reviewer objections need a consistent answer.
  - How: keep `reviewer-objections/` and prepare the next version number before submitting.
- [ ] **G4. `docs/status/store-status.json` is updated only after a real dashboard status exists.**
  - Why: the snapshot must reflect reality.
  - How: dated status entry after submission with the dashboard status and reference.

## Minimum gate to click Submit

Only click Submit when **A1–A5, B1–B6, C1–C7, D1–D5, E1–E3, and F1–F6** are evidenced, and G1–G4 are recorded. Any open `[REQUIRED: ...]`, wrong ZIP identity, missing policy URL, or unverified publisher blocks submission.
