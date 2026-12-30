<!-- doc-face: internal -->
# To-dos for the agent — Enterprise Chrome Web Store submission

Date: 2026-12-30. Scope follows the review sections 1.1 (manifest and distribution identity), 1.2 (permissions and runtime features), 1.3 (legal, attribution, docs), plus packaging and operator work. Repo-side items were verified with the checks noted in the final column; operator and final-package checks remain open.

## 1.1 Manifest and distribution identity

| # | Issue | Consequence | What the agent can do in-repo | Manual / operator action | State |
| --- | --- | --- | --- | --- | --- |
| 1.1.1 | Enterprise item name and key | Without them the Enterprise build reuses the public name/key and cannot be a separate item | `manifest.enterprise.json` sets `name`, aligned `description` and `key`; `scripts/build-manifest.js` allows and validates `name`, `description` and `key`; `scripts/extension-id.js` checks both IDs; `check:extension-id` passed | Confirm output for both manifests on the final tree | Done in repo |
| 1.1.2 | Separate Enterprise ID `kbjpjdaankeccmhcpkcleimcmhlahhlk` | Shares ID with public build or breaks managed-policy paths | Done in overlay, checker, native host allowlist, MSI/offline-bundle defaults and extension-id/check-permissions docs; generated private key stays gitignored at `release/privacy-guardrail-enterprise-cws.pem` | Confirm private PEM stays out of the ZIP and move it to the organisation secret manager | Done in repo; operator custody |
| 1.1.3 | Publisher identity | `[REQUIRED: ...]` placeholders cannot be submitted; wrong publisher breaks verification | Provider supplied: `Andreas Nahrgang`, `Delugstraße 9/4/4, 1190 Wien, Austria`, `andreas.nahrgang@gmail.com`; CWS publisher account `Andreas Nahrgang`; operator-reported CWS Publisher-ID `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692`; provider/legal block and source URL filled in the exact-text files | Verify the CWS publisher name matches and confirm the verified account email | Done in repo; operator confirmation |
| 1.1.4 | Store metadata immutability | Manifest metadata/permissions are fixed per upload; a change needs a new version | None | Verify the final ZIP before upload; keep prior versions | Operator |
| 1.1.5 | Visibility and beta naming | A parallel beta listing needs the required `DEVELOPMENT BUILD`/`BETA` suffix and description prefix; duplicate listings risk spam review | Text for the production listing only | Decide Public / Unlisted / Private; if a second test listing is used, apply the beta naming rule | Operator decision |
| 1.1.6 | Store status snapshot | `store-status.json` says `unknown`; no submission is recorded | None (outside this pack) | Update status after the dashboard reflects submitted/approved | Open — external dashboard status required |

## 1.2 Permissions and runtime features

| # | Issue | Consequence | What the agent can do in-repo | Manual / operator action | State |
| --- | --- | --- | --- | --- | --- |
| 1.2.1 | `eval('require')` fallback | Remote-code/eval finding from upstream rejection history | Removed from `src/offscreen/ner/assets.ts`; `benchmark/detection-harness.ts` now uses a direct `require('../src/offscreen/detection')`; packaged ONNX Runtime embind helper rewritten at build time to an equivalent closure (`scripts/strip-embind-new-function.js`, `scripts/strip-embind-loader.js`, asyncify copy in `scripts/extension-packaging.js`); `ForbidDynamicCodePlugin` fails the build if any emitted `.js`/`.mjs` contains `eval(` or `new Function(`; model-free Enterprise build scan finds no `eval(`, `new Function(` or `require(` in shipped dist JS/MJS (covered by `reviewer-objections/06-eval-in-bundle.md`) | Inspect uploaded bundle for `eval(`/`require(`/`new Function(` and confirm CSP unchanged | Done in repo; verify final bundle |
| 1.2.2 | Permission set and justifications | Missing/weak justification slows or fails review | Exact-text files exist under `permission-justifications/`; `check:permissions` validates both manifests | Paste justifications verbatim into the privacy practices tab | Text ready |
| 1.2.3 | `nativeMessaging` | Sensitive additional permission; host is not in the package | Allowlist is fixed to Enterprise ID; justification and objection answers exist | Reviewer test instructions explain host absence and core flow | Text ready; review risk |
| 1.2.4 | `scripting` + optional `https://*/*` | Reviewer must see there is no wildcard grant or remote code | Text files explain 20-host cap, exact-origin user gesture, revocation | No action | Text ready; review risk |
| 1.2.5 | Host-side signed rules/policy fetch | Could be mistaken for remote code | Fail-closed signing implemented: Enterprise extension rejects unsigned/invalid rule and policy responses; Go host `requireSignedBuild` ldflag makes production builds require embedded keys; `build-intune.ps1 -RequireSigned` and workflow wiring added; Go and Jest signing tests pass; new Ed25519 policy key generated in gitignored `release/`; GitHub secrets `PG_RULES_SIGNING_KEY`, `PG_RULES_PUBLIC_KEY`, `PG_POLICY_PUBLIC_KEY` configured; temp production-flag Go host verified signed rules and signed policy and rejected unsigned rules | Run the real Windows `build-intune.ps1 -RequireSigned` package build and inspect the produced host/package; PowerShell not executed here | Implementation, secrets and temp host verification done; final Windows package build pending |
| 1.2.6 | SIEM and host disclosure | An unqualified "nothing leaves the device" claim would be inaccurate | Prepared disclosure and Limited Use files exist | Use accurate wording in the dashboard and privacy policy | Text ready |
| 1.2.7 | Managed policy schema | Extra review surface | `schemas/managed-policy.json` exists and checker covers fields | Confirm dashboard reviewer can see why schema is configuration only | Done in repo |
| 1.2.8 | Clipboard / `activeTab` | Unused permissions trigger questions | Neither permission is declared | None | Done in repo |

## 1.3 Legal, attribution and docs

| # | Issue | Consequence | What the agent can do in-repo | Manual / operator action | State |
| --- | --- | --- | --- | --- | --- |
| 1.3.1 | DFKI controller text in `PRIVACY.md`, `TERMS.md`, `IMPRESSUM.md` | Publishing DFKI as controller of a third-party Enterprise listing is inaccurate and a legal risk | Rewrote `PRIVACY.md`, `TERMS.md`, `IMPRESSUM.md`, `SUPPORT.md`, `SECURITY.md` and the website pages for provider Andreas Nahrgang (Austrian law/Vienna, no invented registration/VAT/phone); DFKI is upstream attribution only (Apache-2.0), no endorsement claimed | None in-repo; review the rewritten legal text before publishing the URLs | Done in repo |
| 1.3.2 | Placeholders in listing copy | Cannot paste incomplete text | Provider, publisher account and source URL filled; the three public HTTPS URLs in [detailed-description.md](public-store-listing/detailed-description.md) (privacy, terms, support) and the matching listing doc are filled with live `https://ai-browser-protect.com/` pages verified HTTP 200 | Verify the pasted URLs in the dashboard/private browser before submitting | Repo-side done; URLs live |
| 1.3.3 | DFKI attribution / no endorsement | Unauthorized implication of endorsement | `difference-from-dfki.md` and the legal/website texts state DFKI is upstream author only under Apache-2.0, not publisher or endorser; DFKI/DSA logos and "by DFKI" marks removed from the website/listing assets; written permission needed only if DFKI marks are later used | Keep the factual attribution; do not reintroduce DFKI marks | Done in repo |
| 1.3.4 | Duplicate content vs DFKI listing | Spam/duplicate rejection risk | Difference file and distinct feature description exist | Consider Unlisted/Private for first release; final duplicate-content decision | Operator decision; residual risk |
| 1.3.5 | Manifest description mismatch | Enterprise build inherits public description; short description differs between pack files | Resolved in repo: overlay now allows/validates `description` and sets the exact short description; `chrome-web-store-listing.md` reconciled to the exact-text pack | Paste the exact short description from the pack into the dashboard | Done in repo |
| 1.3.6 | `extension-id.md` and `chrome-permissions.md` stale for Enterprise | Administrators see the public ID for the Enterprise build | Updated both docs with separate Enterprise key/ID, native-host allowlist, and Enterprise packaging commands | Review after update | Done in repo |
| 1.3.7 | Website production domain | No verified public HTTPS URLs; site pages are DFKI-oriented | Rewrote website pages (`support.html`, `terms.html`, `impressum.html`, `datenschutz.html`, `en/privacy.html`, `index.html`, `produkte.html`, `en/index.html`) and `facts.json` for provider Andreas Nahrgang; removed DFKI/DSA logos; `sync:site`/`check-site-claims` pass; deployed static site at `https://ai-browser-protect.com/` (11 files, all key pages HTTP 200), replacing the three URL placeholders | Verify the live URLs in a private browser and Google Search Console | Domain deployed 2026-12-30; operator verification |
| 1.3.8 | Apache-2.0 / NOTICE / TERMS reuse | Must keep attribution and not overstate upstream rights | Reuse map under `Reuse in Enterprise/` documents what can and cannot be reused | Include upstream credit and NOTICE in shipped docs | Text ready |
| 1.3.9 | Limited Use sentence | Required by CWS User Data policy | Present verbatim as a single line in `PRIVACY.md` and the website privacy pages (`datenschutz.html`, `en/privacy.html`, `en/index.html`) | Ensure the published policy URL contains the verbatim sentence; live `datenschutz.html`, `en/privacy.html`, `en/index.html` and home page verified 2026-12-30 | Done in repo text; live pages verified |

## 1.4 Packaging, release and CI

| # | Issue | Consequence | What the agent can do in-repo | Manual / operator action | State |
| --- | --- | --- | --- | --- | --- |
| 1.4.1 | Enterprise packaging script | `package:release` builds the public ZIP only | Added `package:release:enterprise` / `package:dry-run:enterprise`; `package-release.js --enterprise` builds `build:wasm` + `build:ext:enterprise` + pgscan and emits `ai-browser-protect-enterprise-<version>.zip`/`.sha256`; Enterprise dry-run passed; tests cover arg parsing, artifact names and build selection | Commit/tag a clean tree, run the real package build, and verify the ZIP (release mode refuses a dirty worktree) | Done in repo; final build pending |
| 1.4.2 | Enterprise validation/CI | No Enterprise build gate verified | `validate:ci` now includes a model-free Enterprise extension build; `version:check` accepts Enterprise artifact names; release/version/offline-bundle tests pass | Run full `npm run validate:ci` on the final tree | Done in repo; full run pending |
| 1.4.3 | Stale `privacy-guardrail-enterprise-0.6.0-dev.zip` | Wrong artifact could be uploaded | Moved the five local stale `0.6.0-dev` files to gitignored `release/archive-0.6.0-dev/`; `version:check` passes | Upload only the 0.7.0 Enterprise ZIP (`ai-browser-protect-enterprise-0.7.0.zip`) | Done locally |
| 1.4.4 | Version alignment | Version must be consistent across manifests/package | `scripts/version.js --check` covers `0.7.0` and rejects `-dev`/mismatches; tests pass | Keep the release tag/artifact version aligned | Verified in repo |
| 1.4.5 | Final bundle checks | Eval fallback, native host binary, dev files must not ship | Use `release-contents.js` forbidden prefixes; dry-run reports 267 included / 204 excluded and pgscan present | Unzip and inspect final ZIP manifest/contents | Verify final bundle |
| 1.4.6 | No CWS rollback | A bad submission needs a higher version | None | Prepare next-version fix path and keep previous ZIPs; see G3 in the checklist | Plan needed |

## 1.5 Store account and operator actions

| # | Action | Why | Evidence |
| --- | --- | --- | --- |
| 1.5.1 | Pay the one-time developer fee and enable 2FA on the publisher account | CWS publishing prerequisites | Fee operator-reported paid 2026-12-30 (Publisher-ID `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692`); 2FA still to confirm |
| 1.5.2 | Verify publisher contact email and publisher name | Prevents review/account block | Dashboard + email confirmation |
| 1.5.3 | Complete DSA trader / non-trader declaration | Required listing declaration | Dashboard status |
| 1.5.4 | Verify the publisher website URL in Search Console | Required for the verified publisher URL | Search Console verification |
| 1.5.5 | Paste all exact-text fields and upload the correct ZIP | Submission | Screenshots/notes of the filled listing |
| 1.5.6 | Submit for review and monitor email | Review communication | Submission confirmation |
| 1.5.7 | Update `docs/status/store-status.json` after real status is known | The snapshot must reflect reality | Dated status update |

## Not in this task

Do not edit files outside `docs/release/chrome-web-store-submission/`, other conversion lanes' subdirectories, or commit anything as part of this pack.
