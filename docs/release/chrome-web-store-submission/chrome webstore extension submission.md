<!-- doc-face: internal -->
# ai browser protect — Chrome Web Store submission review

Date: 2026-12-30
Scope: principal-reviewer report for a separate Chrome Web Store listing of **ai browser protect** (`0.7.0`).
Companion files: [README](README.md) · [to-dos](<to-dos for the agent.md>) · [step-by-step plan](<Commented step-by-step plan.md>) · [reuse map](<Reuse in Enterprise.md>) · [minimum evidence checklist](<Minimum evidence checklist before clicking Submit.md>)

## 1. Evidence baseline

| Fact | Value | Source |
| --- | --- | --- |
| Upstream project | DFKI Privacy Guardrail, `dfki-dsa/pii-guardrail-browser-extension` | [upstream GitHub](https://github.com/dfki-dsa/pii-guardrail-browser-extension) |
| Upstream baseline commit | `45fc25af4e12bb38cb2707049e5fadb743b470f3` | Approved baseline for this pack |
| Upstream license | Apache-2.0, plus `NOTICE` and `TERMS.md` restrictions | [NOTICE](../../../NOTICE), [TERMS.md](../../../TERMS.md) |
| Upstream store item | `mcfmihbghefbeeaapopamagaalkbanmp`, v0.5.2, DFKI GmbH | [live CWS item](https://chromewebstore.google.com/detail/mcfmihbghefbeeaapopamagaalkbanmp) |
| Local version | `0.7.0` in `package.json`, `manifest.json` | [package.json](../../../package.json), [manifest.json](../../../manifest.json) |
| Public build identity | `Privacy Guardrail`, ID `gpjhocajjbfabmaamiabdnnmckfapbkl` | [extension-id.js](../../../scripts/extension-id.js) |
| Enterprise identity | `ai browser protect`; keyless Enterprise manifest (`manifest.enterprise.json` has no `key`; build strips inherited public key); store-assigned CWS item ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm`); legacy keyed local/development ID `kbjpjdaankeccmhcpkcleimcmhlahhlk` retained only in native-host reference defaults/installer backward compatibility | [manifest.enterprise.json](../../../manifest.enterprise.json), [extension-id.js](../../../scripts/extension-id.js), [package-release.js](../../../scripts/package-release.js) |
| Enterprise permission surface | `storage`, `offscreen`, `tabs`, `alarms`, `scripting`, `nativeMessaging`; optional host `https://*/*`; managed schema over four chat host permissions | [manifest.enterprise.json](../../../manifest.enterprise.json), [build-manifest.js](../../../scripts/build-manifest.js) |
| Store status snapshot | `unknown` | [store-status.json](../../status/store-status.json) |
| Verification boundary | Repo files were read and targeted repo checks were then run on 2026-12-30 (see G1 evidence). No real Enterprise package build or store-dashboard action was executed. | This report |

### 1.1 Repo-side changes verified in the working tree

| Change | State | Evidence |
| --- | --- | --- |
| Enterprise overlay sets `name`/`description` and has no `key` | Implemented | [manifest.enterprise.json](../../../manifest.enterprise.json) |
| Build overlay accepts and validates `name`/`description`, strips an inherited public `key`, and rejects an overlay `key` | Implemented | [build-manifest.js](../../../scripts/build-manifest.js) |
| Extension ID check verifies public key/ID and asserts the Enterprise manifest has no `key` | Implemented | [extension-id.js](../../../scripts/extension-id.js) |
| Native host `allowed_origins` | Reference default retains the legacy keyed local/development origin `kbjpjdaankeccmhcpkcleimcmhlahhlk`; `install.ps1 -CwsExtensionId` / `PG_CWS_EXTENSION_ID` and `build-msi.ps1 -CwsExtensionId` append the store-assigned CWS origin | [com.privacyguardrail.secrets.json](../../../native-messaging-host/com.privacyguardrail.secrets.json), [install.ps1](../../../native-messaging-host/install.ps1), [build-msi.ps1](../../../native-messaging-host/build-msi.ps1) |
| `eval('require')` Node fallback removed from offscreen asset probe; packaged ONNX Runtime embind `new Function` helper rewritten at build time | Implemented in `src/`; benchmark now uses direct `require` (no `eval`); static build-time rewrite uses `scripts/strip-embind-new-function.js` and `strip-embind-loader.js`; `ForbidDynamicCodePlugin` fails the build on `eval(`/`new Function(` in emitted JS/MJS | [src/offscreen/ner/assets.ts](../../../src/offscreen/ner/assets.ts), [benchmark/detection-harness.ts](../../../benchmark/detection-harness.ts), [strip-embind-new-function.js](../../../scripts/strip-embind-new-function.js); shipped scan finds no `eval(`, `new Function(` or `require(` |
| Permission check validates both builds | Implemented | [check-extension-permissions.js](../../../scripts/check-extension-permissions.js) |
| Dedicated Enterprise release packaging / validation | Implemented: `package:release:enterprise`, `package:dry-run:enterprise`, `package:cws:enterprise` / `package:dry-run:cws:enterprise`; every release ZIP strips `key` from `manifest.json` and hard-fails if a packaged manifest still contains `key`; Enterprise-aware version check, model-free Enterprise build in `validate:ci`; Enterprise dry-run passed | [package.json](../../../package.json), [package-release.js](../../../scripts/package-release.js), [validate.js](../../../scripts/validate.js) |
| Enterprise manifest description | Implemented: overlay allows/validates `description` and sets the exact short description | [build-manifest.js](../../../scripts/build-manifest.js), [manifest.enterprise.json](../../../manifest.enterprise.json) |
| Enterprise signing fail-closed | Implemented in extension sync paths and production Go host; Go/Jest signing tests pass | [signed-policy-sync.ts](../../../src/background/signed-policy-sync.ts), [company-secrets-sync.ts](../../../src/background/company-secrets-sync.ts), [rules.go](../../../native-messaging-host/rules.go), [policy_loader.go](../../../native-messaging-host/policy_loader.go) |
| Enterprise privacy/legal identity, URLs, publisher account | Repo-side rewritten for provider `Andreas Nahrgang` (address/contact supplied, CWS publisher `Andreas Nahrgang`, source URL filled); public HTTPS URLs live and verified HTTP 200 on 2026-12-30: `https://ai-browser-protect.com/datenschutz.html`, `https://ai-browser-protect.com/terms.html`, `https://ai-browser-protect.com/support.html` | [PRIVACY.md](../../../PRIVACY.md), [IMPRESSUM.md](../../../IMPRESSUM.md), [detailed description](public-store-listing/detailed-description.md) |
| Enterprise policy signing key and host verification | Implemented and verified: new Ed25519 policy key generated in gitignored `release/`, rules public key installed under `native-messaging-host/trusted-keys/`, GitHub secrets `PG_RULES_SIGNING_KEY`, `PG_RULES_PUBLIC_KEY`, `PG_POLICY_PUBLIC_KEY` set; temp production-flag Go host served signed rules and a signed policy bundle and rejected unsigned rules | [signing-key-custody.md](../signing-key-custody.md), [trusted-keys/README.md](../../../native-messaging-host/trusted-keys/README.md) |
| Enterprise ID wording in `extension-id.md` and `chrome-permissions.md` | Updated for keyless Enterprise manifest, keyless-all-releases packaging, store-assigned CWS item ID, legacy keyed local/development ID note, and host allowlist update | [extension-id.md](../extension-id.md), [chrome-permissions.md](../chrome-permissions.md) |
| Stale local `0.6.0-dev` artifacts | Moved out of `release/` to a local backup outside the repository; `version:check` passes for `0.7.0` | Local backup outside the repository (not committed) |

## 2. Verdict

The exact-text pack is complete for every dashboard field after the production site went live at `https://ai-browser-protect.com/` and the three public HTTPS URLs (privacy, terms, support) were filled and verified HTTP 200 on 2026-12-30. The item is **not submitted**: a keyless upload ZIP now exists in `release/STORE_UPLOAD_ONLY/` (`AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip`, manifest no `key`, all release ZIPs keyless by construction), but the final Windows signed host package, remaining real-site screenshots (01–06, 08), recapture of frames 07/09/10 after the brand rename, and CWS account actions are open, and several review risks remain. Repo-side packaging, signing fail-closed, provider legal/website rewrite, ID docs and listing-description inconsistencies were resolved. Do not click Submit until the [minimum evidence checklist](<Minimum evidence checklist before clicking Submit.md>) passes.

## 3. Hard blockers and risks

| # | Blocker / risk | Why it blocks or risks rejection | Owner / state |
| --- | --- | --- | --- |
| 1 | Legal publisher/provider | Repo-side resolved: `PRIVACY.md`, `TERMS.md`, `IMPRESSUM.md`, `SUPPORT.md`, `SECURITY.md` and the website now name `Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria, andreas.nahrgang@gmail.com` as provider/controller; CWS publisher account is `Andreas Nahrgang`. Legal review of the rewritten text and publisher-account confirmation remain operator actions. | Repo-side done; operator confirmation |
| 2 | Public HTTPS URLs missing | Resolved on 2026-12-30: the website was deployed at `https://ai-browser-protect.com/` and the three URL fields in `detailed-description.md` were replaced with `https://ai-browser-protect.com/datenschutz.html`, `https://ai-browser-protect.com/terms.html` and `https://ai-browser-protect.com/support.html`; all pages returned HTTP 200. | Site/repo done; operator verifies pasted links in dashboard |
| 3 | DFKI attribution and no-endorsement | Repo-side resolved: DFKI is credited factually as upstream author under Apache-2.0 only; DFKI/DSA logos and "by DFKI" marks were removed from the website and listing assets; no endorsement is claimed. Written DFKI permission is needed only if DFKI marks are later used. | Repo-side done |
| 4 | Duplicate content vs DFKI listing | CWS spam policy penalizes duplicate or near-duplicate listings. Mitigate with the distinct feature set, separate ID, [difference-from-dfki.md](dfki-difference/difference-from-dfki.md), and a distribution decision (Public vs Unlisted vs Private). | Risk — text ready |
| 5 | Enterprise packaging and validation | Resolved in repo: `package:release:enterprise`/`package:dry-run:enterprise`, `package:cws:enterprise`/`package:dry-run:cws:enterprise`, Enterprise-aware `version:check`, and a model-free Enterprise build in `validate:ci` exist; every release ZIP is keyless by construction (`package-release.js` strips `key` and hard-fails on a packaged `key`); stale local `0.6.0-dev` artifacts were moved out of `release/`. Current upload: `release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` (manifest no `key`, 267 entries, SHA-256 `939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`); old rejected keyed ZIP moved out of `release/` to a local backup. | Repo — implementation done; upload ZIP built; store assigns item ID |
| 6 | Reviewer cannot exercise host-backed features | The native host is not in the CWS package and reviewers will not install it. Core paste review must work without it; host-backed features must be described as optional and inert. | Risk — mitigated by test instructions |
| 7 | `nativeMessaging`, `scripting`, optional `https://*/*` review | Extra permissions trigger manual review and must be strictly justified. Managed policy + exact-origin user grant + per-origin revocation evidence is in the justification files. | Risk — review expected |
| 8 | Host-side fetching of signed rules/policy | Reviewer may read it as remote code. It is JSON data verified with Ed25519; fail-closed signing is enforced in Enterprise extension sync and production Go host builds. Secrets are configured and a temp production-flag Go host verified signed rules/policy and rejected unsigned rules; the final Windows `build-intune.ps1 -RequireSigned` package build remains. | Risk — implemented and temp-verified; final Windows package pending |
| 9 | Manifest description and listing copy mismatch | Resolved in repo: overlay sets the exact Enterprise short description as manifest `description`; `chrome-web-store-listing.md` matches the exact-text pack. | Repo/doc — DONE |
| 10 | Enterprise ID documentation stale | Resolved in repo: `extension-id.md` and `chrome-permissions.md` now describe the keyless Enterprise manifest, keyless-all-releases packaging, store-assigned CWS item ID, legacy keyed local/development ID, and host allowlist update via `install.ps1 -CwsExtensionId` / `PG_CWS_EXTENSION_ID` or `build-msi.ps1 -CwsExtensionId`. | Docs — DONE; post-upload host allowlist open |
| 11 | No one-click CWS rollback | A bad release can only be fixed by uploading a higher version. Prepare a next-version fix path and keep prior ZIPs/checksums. | Operator — plan needed |
| 12 | Trader/DSA and account prerequisites | Publishing needs a paid, 2FA-protected, email-verified publisher account, a trader/non-trader declaration, and a Search Console-verified publisher URL. | Operator reported fee paid 2026-12-30, Publisher-ID `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692`; 2FA/DSA/email/Search Console OPEN |
| 13 | Beta parallel listing naming rule | A second beta/test listing must carry the required name suffix and description prefix; otherwise it is indistinguishable from the real item. | Operator decision |
| 14 | Store status unknown | No store-side confirmation exists; `store-status.json` remains `unknown` until the operator updates it. | Operator — OPEN |

## 4. Item-by-item comparison tables

### 4.1 Manifest and distribution identity

| Attribute | Upstream DFKI (0.5.2) | Local Enterprise (0.7.0) | Privacy consequence | CWS rule / review consequence |
| --- | --- | --- | --- | --- |
| Item name | `Privacy Guardrail` | `ai browser protect` | Clear separation between consumer and enterprise surfaces | Distinct item avoids implying DFKI publishes the Enterprise build; reduces duplicate-content confusion |
| Version | `0.5.2` | `0.7.0` (package and manifest) | No privacy effect | Version must increase for updates; upload metadata is fixed per uploaded package |
| Extension ID / key | Public key gives `gpjhocajjbfabmaamiabdnnmckfapbkl` | Keyless Enterprise manifest (no `key`; build strips inherited public key). CWS install: store-assigned item ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm`); unpacked keyless build: path-derived ID. Legacy keyed local/development builds used `kbjpjdaankeccmhcpkcleimcmhlahhlk`. | Separate keyless Enterprise identity isolates permissions and managed-policy paths; the store-assigned ID must be used in host allowlists for CWS installs | Separate IDs prevent the Enterprise item from inheriting the DFKI listing's install base or reviewed surface; keyless packaging keeps the archive upload-safe |
| Manifest description | Local detection/review summary, assistive-only caveat | Overlay sets the exact Enterprise short description from the pack | Neutral; matches what users see in the listing pack | Store summary and manifest description now align |
| Required permissions | `storage`, `offscreen`, `tabs`, `alarms` | Same plus `scripting`, `nativeMessaging` | Enterprise adds local host bridge and custom-site registration | Additional-permission review; `nativeMessaging` is a sensitive permission |
| Host permissions | Four chat sites | Same four chat sites | Minimal site access | No `<all_urls>`; lowered rejection risk |
| Optional host permissions | None | `https://*/*` (requested one exact origin at a time) | User grants only the exact origin an admin listed | Optional-host review; no install-time wildcard grant |
| Managed schema | None | `storage.managed_schema`: `schemas/managed-policy.json` | Admin configuration only, no user content | Extra review surface; schema must validate cleanly |
| Background / content scripts | MV3 module service worker; two content scripts on four sites | Same, plus dynamic registration on granted custom origins | Same local review flow | Must demonstrate user-gesture grant before registration |
| CSP | `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'` | Unchanged | No remote script loading; WASM needs `wasm-unsafe-eval` | Remote-code policy: no eval fallback in production bundle |
| Distribution | Public consumer listing | New item; Public / Unlisted / Private are all reviewed | Unlisted/Private limits exposure without skipping review | Duplicate-content and visibility decision still open |

### 4.2 Permissions and runtime features

| Permission / feature | Public build (upstream baseline) | Enterprise 0.7.0 | Privacy consequence | CWS rule / review consequence |
| --- | --- | --- | --- | --- |
| `storage` | Yes | Yes | Local settings, vault, audit, managed policy cache remain on device | Standard justification |
| `offscreen` | Yes | Yes | Required for packaged WASM/ONNX inference off the service worker | Standard justification; no remote inference |
| `tabs` | Yes | Yes | Icon state and settings broadcast on supported tabs; no page-content reads for other sites | Must not be used for browsing-history collection |
| `alarms` | Yes | Yes | Local periodic sync and auto-lock scheduling | Top-level registration explains why the permission is unavoidable |
| Four host permissions | Yes | Yes | Content scripts only on the four declared chat sites | Narrow host scope |
| `scripting` | No | Yes | Registers the two bundled scripts on admin-listed custom origins after user grant | Manual review; needs the user-gesture and 20-host cap explanation |
| `optional_host_permissions` | No | `https://*/*` | No install-time access; exact origin requested from the Options page | Manual review; confirm the requested pattern is not treated as broad access by reviewers |
| `nativeMessaging` | No | Yes | Local pipe to one fixed customer-installed host; no host shipped in the package | Highest-scrutiny permission; host absence in package must be explicit |
| Managed policy schema | No | Yes | Admin-deployed configuration only | Fields are configuration, not content; locked UI fields are expected |
| `eval` / `require` fallback | Upstream history included an eval fallback issue | Removed from `src/offscreen/ner/assets.ts`; benchmark uses direct `require`; packaged ONNX Runtime embind helper is rewritten at build time to an equivalent closure; model-free Enterprise build scan finds no `eval(`, `new Function(` or `require(` in shipped dist JS/MJS | No dynamic code compilation remains in shipped JS/MJS; the static transform does not load remote code and CSP does not permit JS eval/`new Function` | Answer via `06-eval-in-bundle.md`; build fails on `eval(`/`new Function(` in emitted JS/MJS; final ZIP scan still required |
| Remote code | None intended | None: model, runtime, WASM, scripts are packaged | No remote execution | Remote-code statement provided; CSP is local-only apart from WASM |
| Hidden remote loading | Upstream rejection history involved remote CDN loading | Host may fetch signed JSON rules/policy; production build verifies Ed25519 signatures | Endpoint can see request metadata (IP, headers) but no prompts/entities/patterns | Reviewer must understand data-only fetch by the separate host, not remote code |
| Local audit log | Local by default in base docs | Local metadata only; SIEM off by default | Content-free metadata; optional host-mediated export | Disclose optional SIEM and never claim "no data leaves device" unconditionally |
| Custom chat sites | Not in public build | Up to 20 admin-listed HTTPS hosts, per-origin user grant | User explicitly grants each origin | Must show no wildcard grant and revocation path |
| Vault encryption | Local vault | Optional OS-keystore wrapping via the separate host | Key stays local; host receives the 32-byte key over the local pipe | Disclose host role; false "never leaves browser" claim must be avoided |
| Clipboard | No clipboard permission | No clipboard permission | Event-scoped paste/copy handling only | Explain no polling or background reads |
| `activeTab` | Removed | Removed | Least privilege | Unused permission should stay removed |

### 4.3 Legal, attribution and docs

| Item | Upstream DFKI baseline | Enterprise pack state | Privacy/legal consequence | CWS rule / review consequence |
| --- | --- | --- | --- | --- |
| License | Apache-2.0 | Repo retains license; attribution required | Fork must preserve license and NOTICE | Store review expects accurate attribution |
| `NOTICE` / `TERMS.md` | DFKI notices and restrictions | Unchanged; [Reuse row 07](<Reuse in Enterprise/07-provider-legal-block.md>) documents the boundary | Reusing DFKI notices or marks beyond the license terms is a legal risk | Listing must not imply DFKI endorsement |
| Privacy policy | DFKI controller (`PRIVACY.md`) | Rewritten for provider Andreas Nahrgang; live URL `https://ai-browser-protect.com/datenschutz.html` (HTTP 200, 2026-12-30) | Policy names the actual provider | User Data policy requires an accurate, accessible privacy policy |
| Terms of use | DFKI `TERMS.md` | Rewritten for provider Andreas Nahrgang (Austrian law, Vienna); live URL `https://ai-browser-protect.com/terms.html` (HTTP 200, 2026-12-30) | Same as above | Dashboard terms link must resolve |
| Legal notice | DFKI `IMPRESSUM.md` | Rewritten for provider Andreas Nahrgang; no invented phone/VAT/registration | Provider identity now consistent | Publisher verification must match the listed operator |
| Limited Use sentence | Present in `PRIVACY.md` | Preserved | Required disclosure for user-data handling | Must remain verbatim in the published policy |
| Single purpose | Local review before pasting into chat | Added Enterprise policy/custom-host/host-backed features fit the same single purpose in the prepared text | Narrowing helps review | Mismatch between listing and actual permissions is a rejection trigger |
| DFKI credit | DFKI is upstream author | Factual credit in detailed description and difference file; logos/marks removed | Credit stays factual, not endorsement | Attribution strengthens the duplicate-content defense |
| Support / security contact | DFKI contact points in upstream | `andreas.nahrgang@gmail.com`, live support URL `https://ai-browser-protect.com/support.html` (HTTP 200, 2026-12-30), and fork issues URL `https://github.com/andreasnahrgang/ai-browser-protect/issues` | Users get a working contact | CWS requires a working contact/support surface |
| Trader / DSA status | N/A for the pack | Not recorded | Affects what is displayed on the listing | Required declaration before publishing |
| Docs consistency | Public build only in several docs | `chrome-web-store-listing.md` matches the exact-text pack; `extension-id.md` and `chrome-permissions.md` describe the keyless Enterprise manifest, legacy keyed ID note, allowlist and keyless packaging; manifest description matches the short description | Wrong ID or stale copy in docs misleads administrators and users | Docs now consistent; keep reviewed before linking from the listing or Support page |

## 5. Permission defensibility

| Permission | Why it is needed | Least-privilege evidence | Honest caveat |
| --- | --- | --- | --- |
| `storage` | Settings, vault, audit metadata, managed policy cache, session key | All local to the extension; no server storage | Local data can persist on the device; users should know the vault and audit stay local |
| `offscreen` | Long-lived WASM/ONNX runtime cannot live in an MV3 service worker | Packaged model/runtime; only local-asset HEAD probe | The offscreen document exists for inference, not remote compute |
| `tabs` | Icon state, settings broadcast, opening internal pages | URL read only to detect supported site | Reviewers may ask why `tabs` is needed instead of `activeTab`; the answer is the four-site icon/broadcast flow |
| `alarms` | Top-level alarm registration and periodic sync/auto-lock | No web-content access | Without it the service worker throws at load even when features are off |
| Four host permissions | Content scripts and WASM assets on the four supported chat sites | Exact four origins, no broader host | Any future site expansion requires a manifest change and review |
| `scripting` | Registers the bundled scripts on admin-listed custom origins after user grant | Only two packaged scripts; no code injection from network | Enterprise-only; a reviewer may challenge the combination with optional hosts |
| `optional_host_permissions` `https://*/*` | Chrome cannot let managed policy grant host access silently | Exact origin requested per user gesture; max 20; revocable | The declared pattern looks broad even though it is optional; rely on the per-origin behavior and explanation |
| `nativeMessaging` | Optional OS-keystore wrapping, signed rules/policy delivery, fleet status, audit anchor, SIEM | One fixed host name; `sendNativeMessage` only; host origin allowlist limited to the Enterprise CWS origin (legacy keyed local/dev default retained) | The host is not in the CWS package; core review works without it, so reviewers cannot test host features directly |
| Managed policy schema | Admin configuration through Chrome managed storage | Configuration only; no user content fields | Policy can change behavior (e.g. kill switch, custom hosts); reviewers should see the schema |
| Clipboard handling | Paste/copy interception in the content script | No clipboard permission; event-scoped only | Reviewer may look for hidden clipboard monitoring; the statement file answers this |

## 6. CWS policy references

- Register as a Chrome Web Store developer: https://developer.chrome.com/docs/webstore/register
- Set up a developer account (fee, 2FA, publisher details): https://developer.chrome.com/docs/webstore/set-up-account
- Prepare an extension for publish (package, metadata): https://developer.chrome.com/docs/webstore/prepare
- Publish flow: https://developer.chrome.com/docs/webstore/publish
- Store listing fields: https://developer.chrome.com/docs/webstore/cws-dashboard-listing
- Privacy practices tab: https://developer.chrome.com/docs/webstore/cws-dashboard-privacy
- Test instructions: https://developer.chrome.com/docs/webstore/cws-dashboard-test-instructions
- Distribution / visibility: https://developer.chrome.com/docs/webstore/cws-dashboard-distribution
- Program policies: https://developer.chrome.com/docs/webstore/program-policies/policies
- Permission policies (including additional permissions): https://developer.chrome.com/docs/webstore/program-policies/permissions
- Spam and duplicate-content FAQ: https://developer.chrome.com/docs/webstore/program-policies/spam-faq
- Trader verification FAQ: https://developer.chrome.com/docs/webstore/program-policies/trader-verification-faq
- User data FAQ (Limited Use): https://developer.chrome.com/docs/webstore/program-policies/user-data-faq
- Review process: https://developer.chrome.com/docs/webstore/review-process
- Enterprise (Chrome Enterprise) publishing context: https://developer.chrome.com/docs/webstore/cws-enterprise

## 7. Challenges and prepared answers

1. **Duplicate content vs the DFKI listing.** The Enterprise item shares the upstream core. The prepared answer is [difference-from-dfki.md](dfki-difference/difference-from-dfki.md): separate ID, Enterprise-only managed policy, custom HTTPS hosts, audit, optional host and SIEM. Recommended distribution for a first release is a conscious choice (Public vs Unlisted vs Private); all three go through the same review.
2. **`nativeMessaging` review.** Answer: local host `com.privacyguardrail.secrets`, allowlisted to the store-assigned CWS item origin (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm`) when set via installer/build parameter, with the legacy keyed local/development origin `kbjpjdaankeccmhcpkcleimcmhlahhlk` only as a backward-compatibility default; `sendNativeMessage` only, no host in the package, core review works without it. See [nativeMessaging.md](permission-justifications/nativeMessaging.md) and [01-native-messaging.md](reviewer-objections/01-native-messaging.md).
3. **`scripting` and optional `https://*/*`.** Answer: up to 20 admin-listed HTTPS hosts, exact-origin user grant from the Options page, no wildcard grant, bundled scripts only, revocable. See [scripting.md](permission-justifications/scripting.md), [optional-host-permissions.md](permission-justifications/optional-host-permissions.md), [02-scripting-and-optional-hosts.md](reviewer-objections/02-scripting-and-optional-hosts.md), [03-not-all-urls.md](reviewer-objections/03-not-all-urls.md).
4. **Reviewer cannot test the native host.** The Test instructions state the host is not included and core paste review works without it; host-backed features are described as optional and inert. See [reviewer-test-instructions.md](test-instructions/reviewer-test-instructions.md).
5. **SIEM / host disclosure.** Optional SIEM is off by default and runs in the host, metadata-only to a customer endpoint, never to the provider. Do not use an unqualified "no data leaves the device" claim. See [siem-and-native-host-disclosure.md](privacy-practices/siem-and-native-host-disclosure.md) and [limited-use-and-no-sale.md](privacy-practices/limited-use-and-no-sale.md).
6. **Publisher and URLs.** Provider identity (`Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria, andreas.nahrgang@gmail.com`), CWS publisher account (`Andreas Nahrgang`) and source URL (`https://github.com/andreasnahrgang/ai-browser-protect`) are filled; the three public HTTPS URLs are live at `https://ai-browser-protect.com/` (`/datenschutz.html`, `/terms.html`, `/support.html`, verified HTTP 200 on 2026-12-30). The published policy names the real provider. See [07-provider-legal-block.md](<Reuse in Enterprise/07-provider-legal-block.md>).
7. **Release and CI.** `npm run package:release:enterprise` / `package:dry-run:enterprise` and `npm run package:cws:enterprise` / `package:dry-run:cws:enterprise` all produce keyless release ZIPs: `scripts/package-release.js` strips `key` from `manifest.json` in every archive and hard-fails if any packaged manifest still contains `key`; `validate:ci` includes a model-free Enterprise build. Current upload: `release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` (SHA-256 `939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`, 409,498,800 B, 267 entries, manifest no `key`); the old rejected keyed ZIP was moved out of `release/` to a local backup. The operator must verify the upload file contains the Enterprise manifest/description, version `0.7.0`, no manifest `key`, no host binary, no keys/dev files, no `eval(`, `new Function(` or Node `require(` fallback in shipped JS/MJS, and the expected SHA-256. The Chrome Web Store assigns the item ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm`; duplicate `hbfkppohmfengbidhkcmeehgacighcja` still to delete). After upload, update the native messaging host allowlist with `install.ps1 -CwsExtensionId <CWS_ITEM_ID>` or `PG_CWS_EXTENSION_ID` (MSI: `build-msi.ps1 -CwsExtensionId <CWS_ITEM_ID>`) before relying on Enterprise native-messaging features from a CWS-installed copy; `kbjpjdaankeccmhcpkcleimcmhlahhlk` is the legacy keyed local/development default.
8. **Beta label rule.** If a parallel beta/test listing is created, the CWS beta rule requires the `DEVELOPMENT BUILD`/`BETA` name suffix and the description prefix `THIS EXTENSION IS FOR BETA TESTING`. This pack does not use that suffix because it targets the production listing.
9. **Visibility and review.** Public, Unlisted, and Private items all go through the same review. Unlisted/Private can reduce public confusion but not review effort.
10. **No CWS rollback.** There is no one-click rollback. Prepare a higher-version fix and keep prior packages/checksums.
11. **Remote rules.** Rules/policy are JSON data fetched by the separate host; production builds verify Ed25519 signatures and reject unsigned or tampered bundles. The extension loads no remote code. See [06-eval-in-bundle.md](reviewer-objections/06-eval-in-bundle.md) and [07-remote-rules.md](reviewer-objections/07-remote-rules.md).
12. **Manifest metadata is fixed per upload.** Changing permissions or manifest metadata requires a new version upload and review; verify the final ZIP before submitting.
13. **Legal-document reuse.** DFKI's original `PRIVACY.md`, `TERMS.md`, `IMPRESSUM.md` were not reused; the Enterprise documents were rewritten for provider Andreas Nahrgang; see [07-provider-legal-block.md](<Reuse in Enterprise/07-provider-legal-block.md>).

## 8. Sibling exact-text map

| Field / question | File |
| --- | --- |
| Item name | [public-store-listing/item-name.md](public-store-listing/item-name.md) |
| Short description | [public-store-listing/short-description.md](public-store-listing/short-description.md) |
| Single purpose | [public-store-listing/single-purpose-description.md](public-store-listing/single-purpose-description.md) |
| Detailed description | [public-store-listing/detailed-description.md](public-store-listing/detailed-description.md) |
| Permission justifications | `permission-justifications/` (storage, offscreen, tabs, host-permissions, alarms, nativeMessaging, scripting, optional-host-permissions, storage-managed-schema, remote-code-statement, clipboard-statement) |
| Additional permission note | [reviewer-notes/additional-permissions-policy-note.md](reviewer-notes/additional-permissions-policy-note.md) |
| Privacy practices | [privacy-practices/](privacy-practices/) |
| Difference from DFKI | [dfki-difference/difference-from-dfki.md](dfki-difference/difference-from-dfki.md) |
| Reviewer test instructions | [test-instructions/reviewer-test-instructions.md](test-instructions/reviewer-test-instructions.md) |
| Reviewer objections | [reviewer-objections/](reviewer-objections/) |

## 9. Placeholders and unverified items

Placeholders resolved in the pack on 2026-12-30:

- `public-store-listing/detailed-description.md`: privacy policy, terms and support URLs filled with live HTTPS pages on `https://ai-browser-protect.com/` (`/datenschutz.html`, `/terms.html`, `/support.html`), all verified HTTP 200.
- Provider/publisher/contact/source fields and `dfki-difference/difference-from-dfki.md` are filled and have no remaining placeholders.

Unverified in this review:

- Targeted repo checks and a model-free Enterprise extension build were run on 2026-12-30 (see the submission evidence record); the full `validate:ci`/heavy packaging build was not run. The model-free build scan found no `eval(`, `new Function(` or `require(` in `dist` JS/MJS; the embind helper is rewritten at build time into an equivalent closure and the build fails if any emitted JS/MJS contains `eval(` or `new Function(` (see `reviewer-objections/06-eval-in-bundle.md`).
- No CWS dashboard or account state was inspected.
- Production signing enforcement was verified in a temp Go host built with production flags (`requireSignedBuild=true`, embedded rules/policy public keys): signed rules and a signed policy bundle were served and unsigned rules rejected. The real Windows `build-intune.ps1 -RequireSigned` package build was not executed (no `pwsh`/WiX here).
- Exact upstream text at commit `45fc25af...` was not re-fetched; citations use the approved baseline plus local copies in this repository.
- A keyless upload ZIP exists in `release/STORE_UPLOAD_ONLY/` (verified 2026-12-30: manifest no `key`, 267 entries, SHA-256 `939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`); the full `validate:ci` and a fresh clean-tree build remain to be re-run on the final tree.

## 10. Verification limits

The verification for this pack is file-content verification only. Behavior claims about permissions, privacy boundary, and host signing come from code and documents read in the repository; they still need to be confirmed by the release gates in the [minimum evidence checklist](<Minimum evidence checklist before clicking Submit.md>).
