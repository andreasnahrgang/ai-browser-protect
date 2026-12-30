<!-- doc-face: internal -->
# Final pre-submission review — ai browser protect Chrome Web Store listing

Date: 2026-12-30
Reviewer posture: critical, detail-obsessed principal reviewer
Verdict: **CONDITIONAL GO** — do not click Submit until the critical gates in section 2 are closed.

This review covers the Chrome Web Store registration pack, all submission documents, the live website, the clean-tree Enterprise ZIP, the screenshot staging set, the GitHub/Actions state, and the Microsoft/KRITIS rollout findings. It is an engineering/compliance review, not legal advice.

## 1. Exact paste-ready source

Use this document as the single source of truth while filling the dashboard:

- **Primary 1:1 paste pack:** [`CWS-REGISTRATION-1TO1.md`](./CWS-REGISTRATION-1TO1.md)
- **Listing copy mirror:** [`../chrome-web-store-listing.md`](../chrome-web-store-listing.md)
- **Provider/legal block:** [`Reuse in Enterprise/07-provider-legal-block.md`](<./Reuse in Enterprise/07-provider-legal-block.md>)
- **Reviewer test instructions:** [`test-instructions/reviewer-test-instructions.md`](./test-instructions/reviewer-test-instructions.md)
- **Permission justifications:** [`permission-justifications/`](./permission-justifications/)
- **Privacy practices:** [`privacy-practices/`](./privacy-practices/)
- **Reviewer objections/rebuttals:** [`reviewer-objections/`](./reviewer-objections/)
- **Difference from DFKI upstream item:** [`dfki-difference/difference-from-dfki.md`](./dfki-difference/difference-from-dfki.md)
- **Operator checklist:** [`Minimum evidence checklist before clicking Submit.md`](<./Minimum evidence checklist before clicking Submit.md>)
- **Microsoft/KRITIS rollout findings:** [`../Microsoft-KRITIS-rollout-findings.md`](../Microsoft-KRITIS-rollout-findings.md)

## 2. Critical gates before clicking Submit

### GATE-1 (BLOCKER): GitHub repository is private while the listing/website claim open source and link the source repo

Verified 2026-12-30:

- `https://github.com/andreasnahrgang/ai-browser-protect` returns `isPrivate: true` via GitHub CLI.
- The live website says **Open Source** / **Quellcode auf GitHub** and links to `https://github.com/andreasnahrgang`.
- The CWS detailed description says **Open source** and the dashboard source/release URL points to `https://github.com/andreasnahrgang/ai-browser-protect`.

Why this is a denial risk: a reviewer or user clicking the source link gets a private/404 repository while the listing claims open source/source code availability. Chrome Web Store reviewers also assess whether the listing accurately describes the submitted item and whether linked policies/source pages work.

Choose one before submitting:

- **Preferred:** make `andreasnahrgang/ai-browser-protect` public with explicit owner approval, verify the repo has no secrets/private customer data, then open the URL in an incognito window and confirm it is readable. GitHub redirects for old repo names are not relevant to this visibility check.
- **Alternative:** remove/adjust every open-source/source-code claim and remove inaccessible repository links from the listing, website, and reviewer instructions. This is a larger copy + website change and weakens reviewer trust; prefer public visibility if the repository is intended to be public open source.

Do not change repository visibility silently or upload a listing that links to an inaccessible private repo.

### GATE-2 (Human signoff): screenshot redaction signoff is still pending in `capture-log.md`

All captured staging frames have `redactions confirmed: operator review pending`. The automated/OCR checks confirm synthetic content and clean layout, but the documented process requires operator (and ideally second reviewer) visual signoff before upload.

- Review the PNGs in `screenshots/staging/` visually at full size.
- Confirm no sidebar, account/avatar, workspace name, prior chat, IP/location, browser profile, URL token, or notification is visible.
- Update the capture-log signoff field only after the human review; do not fabricate signoff.
- Frame **04** is pending because signed-out `claude.ai/new` redirects Chromium to login/Cloudflare. It is not required for the Chrome Web Store minimum of 3 screenshots, but it is an internal shot-list gap. Frame 09/07/10 and 01/02/03/05/06/08 are available (9 frames total). Chrome Web Store allows up to 5 screenshots; recommended upload order: **02, 03, 05, 07, 10** (or 01 instead of 10 if you want the idle state; keep at least one review overlay, one placeholder result, one popup, one support/legal proof).

### GATE-3 (Dashboard/account): remaining account gates

Operator-reported 2026-12-30:

- One-time Chrome Web Store developer fee: **paid**.
- Publisher-ID: `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692`.

Still open (must be done in the dashboard/Google account):

1. Enable 2-step verification on the publishing Google account.
2. Verify the publisher contact email and confirm publisher name `Andreas Nahrgang`.
3. Complete the EU DSA **trader/non-trader declaration truthfully** (if you sell/monetize commercially, review the trader definition; trader declarations can make your trader details publicly visible).
4. Verify `https://ai-browser-protect.com` in Google Search Console for the publishing Google account if the dashboard asks for verified website ownership / to show verified publisher.
5. Confirm the account has no blocking rejection, policy hold, or pending enforcement.
6. Decide item visibility: **Public**, **Unlisted**, or **Private**. Do not create a beta listing unless you follow the CWS beta naming rule (`DEVELOPMENT BUILD`/`BETA` suffix and beta-testing description prefix).

### GATE-4 (Upload exact artifact): use the built clean-tree ZIP

Verified artifact:

- Path: `release/ai-browser-protect-enterprise-0.7.0.zip`
- SHA-256: `006bd998e8e5caaf91f5cba4a230f80de119375dcd4ddb675dd54d5437586c3c`
- Size: 391 MB, 267 entries, uncompressed 490,631,332 bytes
- Manifest: name `ai browser protect`, version `0.7.0`, description exact short description, key present, permissions `storage, offscreen, tabs, alarms, nativeMessaging, scripting`, CSP `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`, 0 files with `eval(`/`new Function(`, 0 suspicious host-key/private-key files.
- Enterprise extension ID: `kbjpjdaankeccmhcpkcleimcmhlahhlk`; public build remains `Privacy Guardrail` and must not be uploaded to this listing.

Verify locally before upload:

```bash
cd /Users/andreasnahrgang/Github/privacy-guardrail-enterprise/release
shasum -a 256 -c ai-browser-protect-enterprise-0.7.0.sha256
```

If the ZIP or docs changed after commit `c3e7950`, rebuild from a clean committed tree with `PATH="$HOME/.cargo/bin:/opt/homebrew/bin:$PATH" npm run package:release:enterprise` and use the new checksum. Never upload an untracked/dirty-tree local build or a re-zipped copy.

## 3. Risk register — denial reasons and how each is addressed

| ID | Risk | Severity | Evidence/current state | Mitigation / action | Pre-submit status |
|---|---|---|---|---|---|
| R1 | Private source repo contradicts Open Source/source link | **Critical** | GitHub visibility PRIVATE; website/CWS claim Open source and link repo | Make repo public (owner approval) or remove open-source claims + links; verify incognito | **OPEN — blocker** |
| R2 | Brand/impersonation or DFKI confusion | High | Provider is Andreas Nahrgang; DFKI attribution only; no DFKI/DSA logos in Enterprise website/manifest; separate Enterprise ID/key; DFKI public item ID different | Keep factual upstream attribution + no endorsement; use `ai browser protect` everywhere; never upload to DFKI item; paste `difference-from-dfki.md` and provider block if asked | Addressed in docs; verify dashboard text |
| R3 | Remote code / `eval` / `new Function` policy violation | High | Shipped dist has 0 `eval(`/`new Function(`; build gate `ForbidDynamicCodePlugin`; CSP blocks dynamic code; rules are signed JSON data not code | Paste `permission-justifications/remote-code-statement.md`; mention static packaging transform and no remote scripts; point reviewer to code and CSP | Addressed; verify uploaded ZIP checksum |
| R4 | Broad permissions / `scripting` / `nativeMessaging` / `optional_host_permissions: https://*/*` | Medium-High | Manifest requests storage/offscreen/tabs/alarms/nativeMessaging/scripting; optional host permission is not granted at install; four required host permissions only | Paste exact justifications for every permission from `permission-justifications/` + `additional-permissions-policy-note.md`; explain optional admin custom hosts with per-origin user grant | Addressed in pack; paste all fields |
| R5 | Privacy practices say Not collected while Enterprise SIEM/native host can send metadata | High | Privacy categories all Not collected; optional admin-configured native host can forward metadata to customer endpoint; local config default off | Paste `privacy-practices/siem-and-native-host-disclosure.md` and exact disclosure note; verify live privacy pages contain Limited Use wording; do not claim cloud/no egress beyond actual behavior | Addressed in pack; verify paste |
| R6 | Missing / inconsistent / privacy-leaking screenshots | Medium | 9 clean frames staged (01,02,03,05,06,07,08,09,10); 04 blocked by Claude login; OCR clean; human redaction signoff pending | Operator visual review + log signoff; upload max 5 recommended frames; never use sidebar/IP frames; do not fabricate 04 | **OPEN — human signoff** |
| R7 | Old brand / old repo URL / DFKI logos in website or screenshots | Medium | Live website all 8 pages use `ai browser protect`, new logo/icon, `github.com/andreasnahrgang`; 0 old brand/old slug on live pages; old DFKI/DSA website logos deleted; 07/09/10 recaptured after rename | Upload only post-rename screenshots; do not upload old assets; verify live incognito | Addressed; recheck live |
| R8 | Manifest/name/version/ID/key mismatch or wrong build uploaded | High | Clean ZIP verified: name `ai browser protect`, version 0.7.0, Enterprise key/ID, exact description, permissions/CSP; public build separate | Upload exact `ai-browser-protect-enterprise-0.7.0.zip`; verify checksum before and after dashboard upload; do not rename zip unless dashboard requires | Addressed; verify checksum |
| R9 | Broken legal/support/privacy links or placeholders | Medium | Local website 119 internal refs checked, 0 broken after terms link fix; live pages all 200; 0 `[REQUIRED]` placeholders in listing files; provider address/email present | Paste exact URLs from 1:1 pack; open each URL in private window before submit; do not invent variants | Addressed; operator private-browser check |
| R10 | Account/DSA/2FA/Search Console/verification failure | High | Fee paid + Publisher-ID captured; 2FA/contact/DSA/Search Console not verified by this review | Complete dashboard gates truthfully; confirm no account hold; verify Search Console ownership | **OPEN — dashboard actions** |
| R11 | Duplicate/confusing listing vs DFKI public item | High | Separate Enterprise item, separate ID/key, public build remains Privacy Guardrail; docs explain difference; DFKI public item ID separate | Use exact item name `ai browser protect`; paste difference response; never overwrite/upload to DFKI item `mcfmihbghefbeeaapopamagaalkbanmp` | Addressed; verify item |
| R12 | Reviewer cannot test core behavior / native host absence | Medium | Reviewer test instructions provided; extension core works without native host; synthetic sample and expected fallback documented | Paste test instructions from pack; mention no license/login required; explain optional host and pattern fallback; keep test steps deterministic | Addressed; paste |
| R13 | Privacy policy / Limited Use compliance mismatch | High | Live privacy pages verified HTTP 200 and Limited Use wording present on `/`, `/datenschutz.html`, `/en/privacy.html`, `/en/index.html`; provider contact present | Use exact privacy URL and certification answers; disclose metadata-only SIEM path; do not claim data never leaves device without qualification | Addressed; verify paste |
| R14 | Terms/legal/trademark clearance risk | Medium | Terms DE/EN page live 200; provider Austrian address/email; DFKI attribution/no-endorsement; `ai browser protect`/domain not cleared by counsel | Operator legal review/trademark clearance before commercial launch; keep German binding terms/English convenience notice; do not promise approval | Residual; not CWS form blocker |
| R15 | Large model/package review delay or content scan objection | Low-Medium | 391 MB ZIP / 267 entries / local ONNX model and wasm; no remote model download; no suspicious host/private key files; 0 dynamic code | Upload exact ZIP; keep source visible (GATE-1); point reviewer to local-processing/privacy boundary docs | Addressed; monitor review |
| R16 | Store icon/asset mismatch with legacy icon | Low-Medium | Store icon mapping points to new `website/public/assets/ai-browser-protect-icon.png`; legacy `dist/assets/icons/icon128.png` and old DFKI logos must not be uploaded | Upload new 128x128 icon; optional promo uses new `ai-browser-protect-logo.png`; never use DFKI marks | Addressed in docs; verify upload |
| R17 | Website source/link/icon cache mismatch | Low | Live pages all 200 with new hashes; terms broken relative link fixed and redeployed; cache may serve old asset briefly | Hard-refresh/private window check; if stale, clear Hostinger cache (`hosting_cache_clear`) and recheck; use new asset filenames | Addressed; recheck live |
| R18 | Microsoft/Windows/KRITIS rollout mistaken for CWS blocker | Low | Windows signed-host workflow failed because GitHub Actions billing annotation; no signed `.intunewin`/MSI yet; Azure Artifact Signing/OV cert not purchased | Schedule rerun after GitHub renewal Jan 1 2027 09:00 Europe/Vienna; fix billing; acquire Authenticode signing; test Defender/WDAC; treat as separate distribution gate | Not CWS blocker; open rollout gate |

## 4. Website and live-content audit

Live site: `https://ai-browser-protect.com/` (static deployment from `website/public/` via Hostinger CLI; `.hostinger/site.json` local/ignored).

Verified 2026-12-30:

- `/` title `ai browser protect – Schutz vor Datenabfluss an KI-Werkzeuge`
- `/produkte.html`, `/support.html`, `/impressum.html`, `/datenschutz.html`, `/terms.html`, `/en/index.html`, `/en/privacy.html`: HTTP 200
- New assets `/assets/ai-browser-protect-logo.png` and `/assets/ai-browser-protect-icon.png`: HTTP 200
- No old `Privacy Guardrail` / `Privacy Guardrail Enterprise` brand on live pages; no old repo slug; profile links `https://github.com/andreasnahrgang`; provider `Andreas Nahrgang`, Delugstraße 9/4/4, 1190 Wien, Austria; `andreas.nahrgang@gmail.com`
- Privacy pages carry Limited Use/no-sale wording and local-processing disclosure; terms page has German binding version + English convenience translation; terms broken relative Browser-Support-Matrix link replaced with profile link and redeployed
- Local link check: 119 internal refs, 0 broken; `node scripts/check-site-claims.js` exit 0

Remaining website risk: open-source/source claims require GATE-1 repo visibility fix. Optional improvements: canonical URL/OG/Twitter metadata absent; `www.ai-browser-protect.com` serves without apex redirect; `/en/terms.html` and `/en/impressum.html` are 404 (only German terms/impressum exist; CWS links use German pages). These are quality improvements, not proven CWS blockers, but be ready if reviewer asks for English terms/impressum.

## 5. Screenshot inventory and redaction status

Staging directory: `screenshots/staging/` (gitignored; operator uploads selected reviewed frames).

| Frame | File / SHA-256 | Source/build | Status |
|---|---|---|---|
| 01 Extension active on ChatGPT | `01-extension-active-on-chatgpt@1280x800.png` — `f23cfeb9f6aa6f42df7afaba8ee09c2b17c51d9ed24fe6bc2e0d6f75fd9d4554` | Real ChatGPT, commit `c3e7950` | Captured; redaction layout clean; operator signoff pending |
| 02 Review overlay ChatGPT | `02-review-overlay-with-synthetic-spans@1280x800.png` — `51397429bf8ba14a9cb55e005e3bfb1d89f99af862da5d9050d43593225e9bf0` | Prompt 01, commit `c3e7950` | Captured; 4 items; operator signoff pending |
| 03 Placeholder insertion | `03-placeholder-insertion@1280x800.png` — `28b311baa24967bbcba3f7c1f221357f4cc19f4cd9ff6d5c82ab9838a5cf1b8b` | ChatGPT, commit `c3e7950` | Captured; placeholders visible; operator signoff pending |
| 04 Review overlay Claude | — | `claude.ai/new` | **Missing** — signed-out Chromium redirected to login/Cloudflare; needs throwaway test account; not required for minimum 3 but internal shot-list gap |
| 05 Review overlay Gemini | `05-review-overlay-on-gemini@1280x800.png` — `b12f3de93390fd4307b64a8e928a76574d917c35e65e1fa7a454f9042f415942` | Gemini `/app`, commit `c3e7950` | Captured; sidebar/Graz IP hidden; OCR clean; operator signoff pending |
| 06 Degraded pattern-only | `06-degraded-pattern-only-mode@1280x800.png` — `34721776f61483e1a7be53348fe15d0c9c1c3eb5e24b039b677fc3323aa3700b` | ChatGPT, Prompt 04, commit `c3e7950` | Captured; 3 pattern items/degraded note; operator signoff pending |
| 07 Popup Local AI ready | `07-popup-local-ai-ready@1280x800.png` — `38e2245cd9b5f1c61c711fb946376daaba3afb921ec1087f4e2f38171a569ad2` | Enterprise dist, commit `98492d2` | Captured; new brand; operator signoff pending |
| 08 Popup Local AI failed | `08-popup-local-ai-failed-with-retry@1280x800.png` — `039d3a5b32bcdefb44dda8f62382c9fe77a60836e7829169c61e548539a2478d` | Enterprise dist, commit `c3e7950` | Captured; retry CTA; operator signoff pending |
| 09 Options system compatibility | `09-options-page-system-compatibility@1280x800.png` — `0672dfe85c1f63dd57926d2d0d82911be7b97a1418c372a475bbb41a473ee0ee` | Enterprise dist, commit `98492d2` | Captured; clean; operator signoff pending |
| 10 Support links | `10-support-links@1280x800.png` — `a4f92548071b679f263cbe74c965e2c928b1493f95ad340d52fdf522ab555c6c` | Enterprise dist, commit `98492d2` | Captured; new repo/source link; operator signoff pending |

CWS permits up to 5 screenshots; choose reviewed frames intentionally. Recommended set: **02 (overlay), 03 (placeholder result), 05 (Gemini variant), 07 (popup ready), 10 (support links)**. If you prefer showing idle state, use **01** in place of 05 or 10. Do not upload raw uncropped exploratory shots or any image containing Claude/Google/ChatGPT account identity, sidebar, IP location, or the legacy brand.

## 6. Click-by-click Chrome Web Store execution checklist

### Before opening the dashboard

- [ ] Close GATE-1: make GitHub repo public (preferred) or remove all open-source/source-code claims & links; verify `https://github.com/andreasnahrgang/ai-browser-protect` in incognito.
- [ ] Review staging PNGs visually; record human redaction signoff; decide 5 upload frames (recommended 02, 03, 05, 07, 10); copy `ai-browser-protect-icon.png` path.
- [ ] Verify `shasum -a 256 -c ai-browser-protect-enterprise-0.7.0.sha256` = `006bd998e8e5caaf91f5cba4a230f80de119375dcd4ddb675dd54d5437586c3c`.
- [ ] Open `docs/release/chrome-web-store-submission/CWS-REGISTRATION-1TO1.md` in a second window for copy/paste.
- [ ] Open live site URLs in a private window: `https://ai-browser-protect.com/`, `/datenschutz.html`, `/terms.html`, `/support.html`; confirm HTTP 200 and correct provider/contact text.

### Account and new item

1. Go to `https://chrome.google.com/webstore/devconsole`.
2. Sign in with the publishing Google account (publisher `Andreas Nahrgang`); confirm Publisher-ID `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692` appears in account/profile.
3. Open Account/Settings: enable 2-step verification; verify contact email `andreas.nahrgang@gmail.com`; check no rejected/hold banner.
4. Complete the DSA trader/non-trader declaration truthfully; save.
5. Click **+ New item** / **Add new item**.
6. Choose Upload file / select `release/ai-browser-protect-enterprise-0.7.0.zip`; upload; wait for processing; confirm draft item name `ai browser protect`, version `0.7.0`.
7. Open the item; go to **Store listing**. Fill fields exactly from `CWS-REGISTRATION-1TO1.md`:
   - Item name: `ai browser protect`
   - Short description: exact line from pack (≤132 chars)
   - Detailed description: paste full exact block from pack
   - Category: `Productivity`; Language: select `English` (listing copy is English)
   - Homepage URL: `https://ai-browser-protect.com/` (or pack value)
   - Source/release URL: `https://github.com/andreasnahrgang/ai-browser-protect` (only after GATE-1)
   - Privacy policy URL: `https://ai-browser-protect.com/datenschutz.html`
   - Terms/support URL fields: paste `https://ai-browser-protect.com/terms.html` / `https://ai-browser-protect.com/support.html` where dashboard asks.
8. Graphics: upload store icon `website/public/assets/ai-browser-protect-icon.png` (128x128 new shield); upload the reviewed screenshots (up to 5; recommended order 02, 03, 05, 07, 10); skip/upload optional promo only with new `ai-browser-protect-logo.png`, never DFKI/DSA assets.
9. **Privacy practices** tab:
   - Single purpose: paste exact text from pack.
   - Data usage categories: select **Not collected** for each listed category per pack, and include the Enterprise native-host/SIEM metadata disclosure note; do not omit it.
   - Certify the exact Limited Use/no-sale statements and remote-code/no-remote-code answers from `privacy-practices/` and `permission-justifications/remote-code-statement.md`.
10. **Permissions justification** tab: paste each exact justification from `permission-justifications/` for `storage`, `offscreen`, `tabs`, `alarms`, `nativeMessaging`, `scripting`, optional host permissions (`https://*/*`), required host permissions (four sites), managed policy schema, remote code, clipboard statement. Paste `reviewer-notes/additional-permissions-policy-note.md` if a free-text reviewer note field exists.
11. **Test instructions** field: paste exact `test-instructions/reviewer-test-instructions.md`. Confirm it states no license/account required, native host optional, synthetic sample values, expected permission behavior, and local/no-content-egress checks.
12. **Distribution / visibility**: choose Public (or Unlisted/Private per decision); select all regions unless intentionally limited; pricing free; confirm no accidental beta label unless using beta naming rule; save draft.
13. Open Preview; click every URL and screenshot; confirm no old brand/sidebar/IP/private repo link; confirm provider block and DFKI attribution/no-endorsement read correctly.
14. Save all tabs; re-open draft; verify item name `ai browser protect`, version 0.7.0, Enterprise ID/key not public build; check warnings/errors on each tab are cleared; do not upload again unless replacing exact artifact.
15. Click **Submit for review**; confirm dialog; record submission confirmation screenshot/date/time and final dashboard status. Update `docs/status/store-status.json` only from the real dashboard state (currently `unknown`).
16. After submission: monitor email/dashboard for rejection/questions; respond using `reviewer-objections/` and `dfki-difference/` texts. Do not claim review will pass.

## 7. Windows/KRITIS rollout and separate automation

- Windows signed-host GitHub Actions run `52782114453` failed before steps because of a GitHub billing/spending-limit annotation (`The job was not started because recent account payments have failed or your spending limit needs to be increased`). Package job skipped.
- User reports GitHub Actions renews 2027-01-01. Automation `aut_2c7b40cc9001Nm59LkWyeR8cbw` is active for **2027-01-01 09:00 Europe/Vienna** to dispatch `gh workflow run build-company-secrets.yml --repo andreasnahrgang/ai-browser-protect --ref main -f version=0.7.0 -f rules_file=company-secrets.json`, inspect the run, verify signed `.intunewin`/MSI and release tag, and report evidence. Verify automation still exists before that time; if GitHub account billing is fixed earlier, rerun manually the same command.
- Windows/KRITIS rollout requires public trusted Authenticode signing + RFC 3161 timestamp for MSI/EXE/helpers/PowerShell scripts; `.intunewin` itself is not Authenticode-signed. Use Azure Artifact Signing (~US$9.99/mo, paid Azure + Entra, 1–30 business-day identity validation) or OV cert + HSM (~US$150–300/yr); EV premium not needed for SmartScreen. Signing purchase/approval is an external account/legal gate and cannot be completed from this repo.
- Intune Win32 LOB has no Microsoft code-signing cert requirement from Intune docs, but customer WDAC/AppLocker/Defender/SmartScreen can block unsigned code. Implement CI signing, sign `.ps1` scripts, build `.intunewin` with Win32 Content Prep Tool, test on Win11/Win10 ESU with customer policies, and prepare security evidence pack (architecture/data flow, SBOM, secure dev summary, vulnerability contact/incident/update/signing process, support period, model license/integrity, limitations, DPA/GDPR/works-council review).
- KRITIS/NIS2: vendor is not automatically a regulated entity; operator duties under BSIG 2025/KRITISDachG are the customer's. No mandatory vendor certification. ISO/IEC 27001, SOC 2, TISAX, SBOM, pen test/supplier assessments are useful evidence; C5 is cloud-only and not applicable to this local-only extension/host; M365 App Compliance is not applicable; Microsoft Hardware Dev Center/HLK only for drivers.
- Edge Add-ons: separate free Partner Center registration with MSA, company verification 3–5 business days (can take weeks), separate Edge extension ID, native messaging `allowed_origins` must include both IDs; no code-signing cert required. Treat as later distribution wave, not CWS submission blocker.
- Full details, sources, costs, and open questions: [`../Microsoft-KRITIS-rollout-findings.md`](../Microsoft-KRITIS-rollout-findings.md).

## 8. Open operator-only items and residual risk

These cannot be truthfully closed from the repo alone:

- GitHub repo visibility decision/public switch (GATE-1) and GitHub Actions billing renewal.
- CWS 2FA, contact email verification, DSA declaration, Search Console verification, account hold check, visibility choice, upload/submit.
- Human screenshot redaction signoff; frame 04 Claude test account; final screenshot selection.
- Legal/trademark clearance for `ai browser protect` / `ai-browser-protect.com`; DPA/works-council review for customer deployments.
- Purchase/configure Azure Artifact Signing or OV certificate + HSM and test signed MSI/host against customer Defender/WDAC/SmartScreen/Intune policies.
- Optional Keychain custody move for `release/privacy-guardrail-enterprise-cws.pem`, Edge listing, and future family rename.

Residual risk after following this checklist is primarily policy/review discretion (permissions/native messaging/optional hosts/large local model), trademark/name clearance, and Windows/KRITIS deployment trust/signing acquisition. The listing pack is internally consistent and the uploaded artifact is clean-tree, verified, and checksum-pinned; do not bypass the critical gates to save time.
