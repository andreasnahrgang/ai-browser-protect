<!-- doc-face: internal -->
# ai browser protect — Enterprise Chrome Web Store submission pack (index)

Principal-reviewer pack for the Chrome Web Store submission of the **ai browser protect** Enterprise listing (`0.7.0`). All classifications are based on the repository state on 2026-12-30 and on the sibling exact-text files in this directory. Nothing here confirms Chrome Web Store account state.

## Status legend

| Status | Meaning |
| --- | --- |
| **COPY-READY** | Final text; can be pasted after a proofread. No placeholder, no open repo action. |
| **PLACEHOLDER** | Text awaiting bracketed `[REQUIRED: ...]` fields; no listing file currently uses this status after the 2026-12-30 domain deployment. |
| **EVIDENCE** | Internal review/supporting document. Do not paste into the dashboard. |
| **OPEN** | Repo, packaging, legal, or operator action is still needed before clicking Submit. |

## Top-level files

| File | Role | Status |
| --- | --- | --- |
| [CWS-REGISTRATION-1TO1.md](CWS-REGISTRATION-1TO1.md) | Consolidated paste-ready Chrome Web Store registration pack: store listing fields, privacy practices, permissions, test instructions, links, screenshot/asset status, DSA/account gates; labels paste-ready vs human/dashboard-only. | COPY-READY text; human gates OPEN |
| [chrome webstore extension submission.md](<chrome webstore extension submission.md>) | Principal-reviewer report: evidence baseline, blockers, item-by-item comparison tables, CWS policy references, challenges, permission defensibility. | EVIDENCE |
| [to-dos for the agent.md](<to-dos for the agent.md>) | Issue-by-issue split of in-repo work vs manual/operator actions. | EVIDENCE |
| [Commented step-by-step plan.md](<Commented step-by-step plan.md>) | Operator plan from release candidate to submit, with a comment on why each step exists. | EVIDENCE |
| [Reuse in Enterprise.md](<Reuse in Enterprise.md>) | Map of what can be reused from the DFKI upstream material and what must change; links to the 7 per-row files under `Reuse in Enterprise/`. | EVIDENCE |
| [Minimum evidence checklist before clicking Submit.md](<Minimum evidence checklist before clicking Submit.md>) | Point-by-point checklist with why each point matters and how to evidence it. | EVIDENCE |
| [Reuse in Enterprise/](<Reuse in Enterprise/>) | Per-row reuse analysis (`01`–`07`). | EVIDENCE |

Repo-side work verified on 2026-12-30: keyless Enterprise manifest and docs, manifest description override, `eval` fallback removal and build-time ONNX Runtime embind `new Function` rewrite with a dynamic-code build gate, Enterprise packaging/version/CI support with keyless-all-releases packaging and a fail-closed `key` guard, signing fail-closed enforcement, provider legal/website rewrite, and stale local `0.6.0-dev` artifacts moved out of `release/` to a local backup. A keyless upload ZIP is built at `release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` (SHA-256 `939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`, manifest no `key`); the old rejected keyed ZIP was moved out of `release/` to a local backup. Provider details supplied by Andreas Nahrgang: `Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria, andreas.nahrgang@gmail.com`. Production domain `ai-browser-protect.com` was purchased and the website deployed over HTTPS on 2026-12-30; operator-reported CWS registration fee paid (Publisher-ID `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692`), post-rename screenshot capture/recapture (01–06, 08, 07/09/10), final signed host package build, and DSA/CWS submission remain open. No Chrome Web Store dashboard submission has been performed; `docs/status/store-status.json` remains `unknown`.

## Verification evidence (2026-12-30 working tree)

| Command | Result |
| --- | --- |
| `npm run check:docs` | exit 0 — docs, metrics, IDs, compatibility, key separation, supply chain, browser APIs, structured tables, store status, release docs, site claims, capability claims |
| `npm run check:permissions` | exit 0 — public and enterprise builds |
| `npm run check:extension-id` | exit 0 — `manifest.json extension ID: gpjhocajjbfabmaamiabdnnmckfapbkl` and `manifest.enterprise.json has no "key" (CWS assigns the extension ID).` |
| `npm run check:privacy-boundary` | exit 0 — only allowed network primitive is local packaged-asset existence check |
| `npm run version:check` | exit 0 — version `0.7.0` aligned; tag warning only |
| `npx jest ...` targeted suites | exit 0 — 9 suites, 114 tests: build-manifest, extension-id, version, release-packaging, package-offline-bundle, signed-policy-sync, company-secrets-sync, message-router company rules, detection-harness |
| `cd native-messaging-host && go test ./...` | exit 0 — all host packages pass, including fail-closed signing tests |
| `npm run build:ext:enterprise` | exit 0 — emitted keyless Enterprise manifest with aligned description/permissions (no `key`); dist JS/MJS scan found no `eval(`, `new Function(` or `require(` (embind `new Function` helper rewritten at build time; build gate forbids dynamic code) |
| `node scripts/package-release.js dry-run --enterprise` | exit 0 — `release/ai-browser-protect-enterprise-0.7.0.zip` would include 267 files, exclude 204, pgscan present |
| `npm run sync:site` / `node scripts/check-site-claims.js` | exit 0 — website pages/facts synchronized; 6 products match facts register |
| Signed host build/run (temp Go darwin + windows binaries with embedded rules/policy keys and `requireSignedBuild=true`) | exit 0 — `HEALTH`, `GET_RULES`, `GET_POLICY` returned `signatureRequired:true`, `signatureValid:true`, rules keyId `6d3a6b9cef96244a4b8abd812727aefb`, policy keyId `8b86d88fc09b689942c089fcf5aa6a9a`; unsigned-rule negative test rejected by host log |
| `docs/status/store-status.json` | unchanged (`unknown`) — no real dashboard status exists; must only be updated after actual submission status |

Not run on this tree: full `npm run validate:ci`, PowerShell/WiX MSI/host packaging (no `pwsh`/Windows here), and all Chrome Web Store dashboard/account actions. The keyless upload ZIP in `release/STORE_UPLOAD_ONLY/` was built and inspected separately (manifest no `key`).

## Copy-ready exact-text subdirectories

| Directory | Files | Status |
| --- | --- | --- |
| `public-store-listing/` | [item-name.md](public-store-listing/item-name.md), [short-description.md](public-store-listing/short-description.md), [single-purpose-description.md](public-store-listing/single-purpose-description.md), [detailed-description.md](public-store-listing/detailed-description.md) | item name, short description, single purpose and detailed description are COPY-READY (production URLs filled and verified 2026-12-30) |
| `permission-justifications/` | [storage.md](permission-justifications/storage.md) (merged with managed-policy schema), [offscreen.md](permission-justifications/offscreen.md), [tabs.md](permission-justifications/tabs.md), [host-permissions.md](permission-justifications/host-permissions.md), [alarms.md](permission-justifications/alarms.md), [nativeMessaging.md](permission-justifications/nativeMessaging.md) (condensed), [scripting.md](permission-justifications/scripting.md), [optional-host-permissions.md](permission-justifications/optional-host-permissions.md), [remote-code-statement.md](permission-justifications/remote-code-statement.md), [storage-managed-schema.md](permission-justifications/storage-managed-schema.md) (supporting), [clipboard-statement.md](permission-justifications/clipboard-statement.md) (supporting) | COPY-READY for review; CWS may still request changes |
| `reviewer-notes/` | [additional-permissions-policy-note.md](reviewer-notes/additional-permissions-policy-note.md) | COPY-READY (supporting note) |
| `privacy-practices/` | [local-processing-and-non-transmission.md](privacy-practices/local-processing-and-non-transmission.md), [siem-and-native-host-disclosure.md](privacy-practices/siem-and-native-host-disclosure.md), [limited-use-and-no-sale.md](privacy-practices/limited-use-and-no-sale.md) | COPY-READY for dashboard / supporting text |
| `dfki-difference/` | [difference-from-dfki.md](dfki-difference/difference-from-dfki.md) | COPY-READY (provider and source URL filled) |
| `test-instructions/` | [reviewer-test-instructions.md](test-instructions/reviewer-test-instructions.md) | COPY-READY (short dashboard version in `CWS-REGISTRATION-1TO1.md`; full guide supporting) |
| `reviewer-objections/` | [01-native-messaging.md](reviewer-objections/01-native-messaging.md), [02-scripting-and-optional-hosts.md](reviewer-objections/02-scripting-and-optional-hosts.md), [03-not-all-urls.md](reviewer-objections/03-not-all-urls.md), [04-data-leaves-device.md](reviewer-objections/04-data-leaves-device.md), [05-separate-from-dfki.md](reviewer-objections/05-separate-from-dfki.md), [06-eval-in-bundle.md](reviewer-objections/06-eval-in-bundle.md), [07-remote-rules.md](reviewer-objections/07-remote-rules.md) | COPY-READY response drafts; use only if a reviewer asks the matching question |

## Placeholders resolved

The final public-store listing fields were completed on 2026-12-30 after deploying the website to `https://ai-browser-protect.com/`:

| Field | Live URL | Verification |
| --- | --- | --- |
| Privacy policy | `https://ai-browser-protect.com/datenschutz.html` | HTTP 200 |
| Terms | `https://ai-browser-protect.com/terms.html` | HTTP 200 |
| Support | `https://ai-browser-protect.com/support.html` | HTTP 200 |

The three placeholders in [public-store-listing/detailed-description.md](public-store-listing/detailed-description.md) and the matching rows in [docs/release/chrome-web-store-listing.md](../chrome-web-store-listing.md) now contain these live URLs. Also filled on 2026-12-30: legal publisher/provider `Andreas Nahrgang`, `Delugstraße 9/4/4, 1190 Wien, Austria`, `andreas.nahrgang@gmail.com`; Chrome Web Store publisher account `Andreas Nahrgang`; Enterprise source/releases `https://github.com/andreasnahrgang/ai-browser-protect`. [PRIVACY.md](../../../PRIVACY.md), [TERMS.md](../../../TERMS.md), [IMPRESSUM.md](../../../IMPRESSUM.md), [SUPPORT.md](../../../SUPPORT.md), [SECURITY.md](../../../SECURITY.md) and the website pages name Andreas Nahrgang as provider/controller; DFKI is upstream attribution only (Apache-2.0), with no DFKI marks, publishing claim, or endorsement. The local preview remains at `http://localhost:8080/`; the production site is live with `datenschutz.html`, `terms.html`, `support.html`, `impressum.html`, `en/index.html` and `en/privacy.html`.

## Repo inconsistencies resolved

1. Enterprise manifest `description`: `scripts/build-manifest.js` now permits and validates `description` in the overlay, and `manifest.enterprise.json` sets it to the exact short description from `public-store-listing/short-description.md`.
2. [docs/release/chrome-web-store-listing.md](../chrome-web-store-listing.md) is reconciled to the exact texts in `public-store-listing/` (short, detailed, single purpose) and no longer claims DFKI publishes the Enterprise item.
3. [docs/release/extension-id.md](../extension-id.md) and [docs/release/chrome-permissions.md](../chrome-permissions.md) now describe the keyless Enterprise manifest (no `key`), keyless-all-releases packaging, the store-assigned CWS item ID, the legacy keyed local/development ID `kbjpjdaankeccmhcpkcleimcmhlahhlk` retained in native-host reference defaults/installer backward compatibility, and the optional CWS item origin parameter (`-CwsExtensionId` / `PG_CWS_EXTENSION_ID`).
4. Enterprise packaging and validation exist: `package:release:enterprise` / `package:dry-run:enterprise` and `package:cws:enterprise` / `package:dry-run:cws:enterprise` all emit keyless upload-safe ZIPs — `scripts/package-release.js` strips `key` from `manifest.json` in every archive and hard-fails if any packaged manifest still contains `key`; `manifest.enterprise.json` has no `key` and `scripts/build-manifest.js` strips an inherited public key and rejects an overlay `key`. `version:check` accepts both artifact names, and `validate:ci` includes a model-free Enterprise build. The current single-file upload is `release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` (SHA-256 `939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`, 409,498,800 B, 267 entries, manifest no `key`); `release/STORE_UPLOAD_ONLY/` contains only that ZIP, its `.sha256` and `README.txt`. The old rejected keyed ZIP was moved out of `release/` to a local backup. The Chrome Web Store assigns the item its own ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm`; duplicate `hbfkppohmfengbidhkcmeehgacighcja` still to delete).
5. Provider/legal block and website rewritten to Andreas Nahrgang as controller/publisher, with local pages for support, privacy, terms and legal notice; DFKI logos/DSA marks removed and DFKI attribution limited to factual upstream authorship under Apache-2.0. No DFKI endorsement or permission is claimed.
6. Signing: new Ed25519 policy key created in gitignored `release/`; rules public key installed as `native-messaging-host/trusted-keys/6d3a6b9cef96244a4b8abd812727aefb.pub`; GitHub secrets `PG_RULES_SIGNING_KEY`, `PG_RULES_PUBLIC_KEY`, `PG_POLICY_PUBLIC_KEY` configured. A temp native host built with production `requireSignedBuild=true` and both keys served signed rules and a signed policy bundle.
7. Keyless release archives and fail-closed guard: the Chrome Web Store rejects a manifest `key` field (`Das Feld "key" ist im Manifest nicht zulässig.`). `scripts/package-release.js` strips `key` from `manifest.json` in every release ZIP (default and `--cws`) and hard-fails if any packaged manifest still contains `key`. Tests cover keyless packaging and the Enterprise manifest having no `key`. The store assigns the uploaded item its own ID; an unpacked keyless build gets a path-derived ID. The native messaging host reference allowlist retains `chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/` for legacy keyed local/development installs and appends the store-assigned CWS origin via `install.ps1 -CwsExtensionId <CWS_ITEM_ID>` or `PG_CWS_EXTENSION_ID` (MSI: `build-msi.ps1 -CwsExtensionId <CWS_ITEM_ID>`); after upload, update/repackage the host with that ID before relying on Enterprise native-messaging features from a CWS-installed copy.

## Remaining verification and operator gates

1. Commit/tag the final tree, then build a keyless release ZIP with `npm run package:release:enterprise` or `npm run package:cws:enterprise` (the release script refuses a dirty Git worktree; use `package:dry-run:enterprise` and `package:dry-run:cws:enterprise` for contents checks before committing). All release ZIPs are keyless by construction and fail closed on a packaged `key`. Inspect the upload ZIP (`release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip`, or the fresh build): manifest description, name, permissions, no `key`, absence of host binaries/keys and of `eval(`, `new Function(` and Node-require fallbacks in shipped JS/MJS, and SHA-256. Upload only that file; the Chrome Web Store assigns the item ID. After upload, record the store-assigned item ID and add its origin to the native messaging host allowlist (`install.ps1 -CwsExtensionId <CWS_ITEM_ID>` or `PG_CWS_EXTENSION_ID`; MSI: `build-msi.ps1 -CwsExtensionId <CWS_ITEM_ID>`) before relying on Enterprise native-messaging features from a CWS-installed copy; `kbjpjdaankeccmhcpkcleimcmhlahhlk` is the legacy keyed local/development default.
2. Production domain `ai-browser-protect.com` is live over HTTPS since 2026-12-30; the three URL placeholders in `public-store-listing/detailed-description.md` (privacy, terms, support) and the matching listing-doc tables were replaced with the verified live URLs, and all deployed pages returned HTTP 200. Remaining operator check: verify them in a private browser window and Search Console before submitting.
3. Signing fail-closed is implemented in the extension sync paths and production Go host build; the policy public key and rules keys/secrets are configured, a production-flag temp host was verified with signed rules/policy, and an unsigned-rule negative check was rejected. Remaining operator step: run the actual Windows `build-intune.ps1 -RequireSigned` packaging on a Windows/pwsh machine (PowerShell/WiX unavailable on the authoring machine), inspect the resulting host package, and confirm expiry/rollback plus purge or expiry of any pre-existing unsigned `companySecretsCache` entries.
4. Frames 01, 02, 03, 05, 06 and 08 in `screenshots/staging/` were captured on 2026-12-30 from the renamed Enterprise build (commit `c3e7950`) and OCR-checked for sidebar/account/IP redactions; frame 04 remains pending a throwaway Claude test account (logged-out `claude.ai/new` redirects to login/Cloudflare); frames 07, 09 and 10 were recaptured from commit `98492d2`; all nine frames await operator visual signoff. Complete the DSA trader/non-trader declaration, 2FA/email verification, private-browser URL check and Search Console verification, then submit through the Chrome Web Store dashboard.
5. Update `docs/status/store-status.json` only after a real dashboard status exists; until then it remains `unknown`.

## Related repository documents

- [docs/release/chrome-web-store-listing.md](../chrome-web-store-listing.md) — listing copy reconciled to the exact-text pack.
- [docs/release/chrome-permissions.md](../chrome-permissions.md) — permission audit for both builds.
- [docs/release/extension-id.md](../extension-id.md) — key and ID custody for public and Enterprise builds.
- [docs/release/reviewer-test-guide.md](../reviewer-test-guide.md) — existing reviewer guide.
- [docs/release/privacy-boundary.md](../privacy-boundary.md) — privacy boundary check.
- [docs/status/store-status.json](../../status/store-status.json) — store status snapshot (`unknown`).
- [manifest.enterprise.json](../../../manifest.enterprise.json) and [manifest.json](../../../manifest.json) — build inputs.
