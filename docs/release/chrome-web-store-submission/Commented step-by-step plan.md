<!-- doc-face: internal -->
# Commented step-by-step plan — Enterprise Chrome Web Store submission

Operator plan from a release candidate to the submitted Enterprise item. Each step carries a comment on why it exists. Text to paste comes from the sibling exact-text files, not from this plan.

## 0. Freeze the release candidate

1. Confirm the version is `0.7.0` in `package.json` and both manifests, and that the Enterprise manifest stays keyless (no accidental `key` reversion).
   - Comment: the uploaded package and the dashboard version must match; the Enterprise manifest has no `key` so the store assigns the item ID.
2. Run `npm run check:extension-id`.
   - Comment: proves the public ID (`gpjh...`) derives from the committed public key and that `manifest.enterprise.json` has no `"key"` (expected: `manifest.enterprise.json has no "key" (CWS assigns the extension ID).`). `kbj...` is only the legacy keyed local/development ID kept in native-host reference defaults.
3. Run `npm run check:permissions`, `npm run version:check` (or `node scripts/version.js --check`), `npm run check:privacy-boundary`, `npm run validate:ci`, `npm run test` (or the project's full gate), and `npm run check:docs`.
   - Comment: these are the repository's own release gates; the pack's claims about permissions, privacy boundary and docs are only defensible if these pass.

## 1. Close legal and identity blockers

4. Confirm the production URL fields are filled and no production placeholder remains open in the pack. Provider identity (`Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria, andreas.nahrgang@gmail.com`), CWS publisher account, and source repository were supplied; [PRIVACY.md](../../../PRIVACY.md), [TERMS.md](../../../TERMS.md), [IMPRESSUM.md](../../../IMPRESSUM.md), [SUPPORT.md](../../../SUPPORT.md), [SECURITY.md](../../../SECURITY.md) and the website pages were rewritten for provider Andreas Nahrgang.
   - Comment: CWS rejects or stalls listings with missing policy/contact links; a privacy policy naming the wrong controller is a policy problem, not just a wording issue.
5. Keep DFKI attribution factual and non-endorsing (Apache-2.0 upstream author only). DFKI/DSA logos and "by DFKI" marks were removed; written permission is needed only if DFKI marks are later used.
   - Comment: the original DFKI legal documents were not reused; using DFKI marks without permission would imply endorsement.
6. Production domain is purchased and deployed at `https://ai-browser-protect.com/` with the Enterprise privacy policy, terms, support page and source/release links live over HTTPS; the three URL placeholders in [public-store-listing/detailed-description.md](public-store-listing/detailed-description.md) and the listing doc are replaced.
   - Comment: these are the exact URLs pasted into the listing; do not use placeholder or unverified domains. Verified live pages: `https://ai-browser-protect.com/datenschutz.html`, `https://ai-browser-protect.com/terms.html`, `https://ai-browser-protect.com/support.html` (HTTP 200, 2026-12-30). Local preview remains at `http://localhost:8080/`.
7. Verify the publisher website URL in Google Search Console.
   - Comment: the dashboard uses the verified publisher URL; unverified domains cannot be used.

## 2. Build and check the Enterprise ZIP

8. Inspect the Enterprise package contents with `npm run package:dry-run:enterprise` and `npm run package:dry-run:cws:enterprise`.
   - Comment: this applies `manifest.enterprise.json` (Enterprise name, description, permissions, optional hosts, managed schema); the public build would upload the wrong identity. Every release ZIP is keyless: `scripts/package-release.js` strips `key` from `manifest.json` in every archive and hard-fails if a packaged manifest still contains `key`.
9. Build and package the Enterprise artifacts for `0.7.0`: `npm run package:release:enterprise` and `npm run package:cws:enterprise` both emit upload-safe keyless ZIPs (`manifest.json` has no `key`; the `-cws` name is retained as an alias).
   - Comment: the Chrome Web Store rejects a manifest `key` (`Das Feld "key" ist im Manifest nicht zulässig.`), so the packaging strips it in every archive and fails closed on a packaged `key`. Do not reuse the public `privacy-guardrail-0.7.0.zip` or the archived stale `0.6.0-dev` artifacts. The Chrome Web Store assigns the uploaded item its own item ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm`); `kbjpjdaankeccmhcpkcleimcmhlahhlk` is only the legacy keyed local/development ID.
10. Unzip and inspect the final package:
    - the uploaded keyless ZIP `manifest.json` shows `ai browser protect`, version `0.7.0`, **no `key`**, `scripting`, `nativeMessaging`, optional host `https://*/*`, managed schema;
    - no key survives in any packaged manifest;
    - no native-host binary, no `release/` keys, no `.pem`, no test/benchmark-only files;
    - no `eval(`, `new Function(` or Node `require` fallback in shipped JS/MJS;
    - the model, ONNX runtime, WASM and content scripts are present.
    - Comment: the manifest and runtime contents are what the reviewer receives; a wrong field cannot be edited without a new upload.
11. Inspect the shipped JS/MJS for `eval(`, `require(` and `new Function(` and confirm the CSP is `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`.
    - Comment: upstream rejection history includes an eval/remote-code finding; the answer must be backed by the actual uploaded bundle. The development-only eval/require fallback is removed, the packaged ONNX Runtime embind helper is rewritten at build time into an equivalent closure, and the build fails if any emitted JS/MJS contains `eval(` or `new Function(`; scan the uploaded ZIP to confirm no occurrence remains (covered by `reviewer-objections/06-eval-in-bundle.md`).

## 3. Prepare the store account

12. Sign in to the Chrome Web Store Developer Dashboard with the publisher account; pay the one-time registration fee and enable 2-step verification.
    - Comment: operator reports the one-time developer fee is paid (Publisher-ID `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692`); 2-step verification and remaining account checks are still required before publishing.
13. Verify the publisher email and publisher name; complete the DSA trader or non-trader declaration.
    - Comment: these display on the listing and are required declarations; the legal provider must match the chosen publisher identity.
14. Confirm the developer account has no rejected-item hold that blocks a new submission.
    - Comment: an account-level rejection can reject the new listing regardless of its text.

## 4. Fill the store listing

15. Start a new item and upload the keyless Enterprise `0.7.0` ZIP `release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` (the only upload file in that folder; SHA-256 `939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`).
    - Comment: the uploaded manifest has no `key`; the Chrome Web Store assigns the item ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm` if that draft is used; delete the duplicate `hbfkppohmfengbidhkcmeehgacighcja`). The old rejected keyed ZIP was moved out of the repository's `release/` tree to a local backup and must not be uploaded. After upload, record the item ID and add its origin to the native messaging host allowlist with `install.ps1 -CwsExtensionId <CWS_ITEM_ID>` or `PG_CWS_EXTENSION_ID` (MSI: `build-msi.ps1 -CwsExtensionId <CWS_ITEM_ID>`) before relying on Enterprise native-messaging features from a CWS-installed copy; `kbjpjdaankeccmhcpkcleimcmhlahhlk` is the legacy keyed local/development default.
16. Paste the listing fields:
    - item name: [public-store-listing/item-name.md](public-store-listing/item-name.md);
    - short summary: [public-store-listing/short-description.md](public-store-listing/short-description.md);
    - detailed description: [public-store-listing/detailed-description.md](public-store-listing/detailed-description.md) — final copy with live production URLs;
    - category: Privacy & Security (dashboard German: `Datenschutz & Sicherheit`; `Productivity` is only a non-selectable group heading in the current dashboard).
    - Comment: these are the exact-text files; the Enterprise manifest description now matches the exact short description.
17. Add at least one screenshot and the required store icon from the prepared assets; check the screenshot list.
    - Comment: CWS requires images; screenshots must show the real extension UI, not mockups of unimplemented features. Frames 01/02/03/05/06/08 in `screenshots/staging/` were captured on 2026-12-30 from renamed Enterprise build commit `c3e7950`; frame 04 remains pending a throwaway Claude test account; frames 07/09/10 were recaptured from commit `98492d2`; all await operator visual signoff. Do not fabricate screenshots.
18. Paste the production privacy policy, terms, support and source/release URLs now that the domain and pages are live.
    - Comment: dead or mismatched URLs block review. The site was deployed on 2026-12-30 at `https://ai-browser-protect.com/`; the three URL placeholders are replaced with `https://ai-browser-protect.com/datenschutz.html`, `https://ai-browser-protect.com/terms.html` and `https://ai-browser-protect.com/support.html`, all verified HTTP 200.

## 5. Fill the privacy practices and reviewer fields

19. Paste the single-purpose description from [public-store-listing/single-purpose-description.md](public-store-listing/single-purpose-description.md).
    - Comment: the reviewer compares it with the permissions; it must match actual behavior.
20. Paste the permission justifications from `permission-justifications/` for `storage` (merged with the managed-policy schema note), `offscreen`, `tabs`, `host-permissions`, `alarms`, `nativeMessaging` (condensed to fit the dashboard limit), `scripting`, `optional-host-permissions`, plus the remote-code statement. The clipboard statement and full managed-policy schema text are supporting reviewer replies only, not separate dashboard fields.
    - Comment: every declared permission needs a justification; the two Enterprise-only extra permissions (`nativeMessaging`, `scripting`) are the main review risk.
21. Fill the data-use questions using `privacy-practices/` files (local processing, host/SIEM disclosure, Limited Use and no-sale). Do not use an unqualified "no data leaves the device" claim.
    - Comment: optional host/SIEM features exist in Enterprise deployments and must be disclosed accurately.
22. Paste the short dashboard test-instruction version from `CWS-REGISTRATION-1TO1.md` into Test instructions (≤500 characters); keep [test-instructions/reviewer-test-instructions.md](test-instructions/reviewer-test-instructions.md) as the supporting full guide.
    - Comment: reviewers cannot install the native host; the instructions must explain that core review works without it and include a no-account test path and synthetic sample.
23. Attach the DFKI difference note ([dfki-difference/difference-from-dfki.md](dfki-difference/difference-from-dfki.md)) if the dashboard provides an additional notes field, and put the same points in the detailed description.
    - Comment: duplicate-content review against the DFKI listing is a real rejection risk; the difference must be visible without hunting.

## 6. Choose distribution and submit

24. Choose visibility: Public, Unlisted, or Private.
    - Comment: all three go through the same review; Unlisted/Private reduce public confusion while testing an enterprise rollout. If a separate beta/test listing is created, the CWS beta rule requires the `DEVELOPMENT BUILD`/`BETA` name suffix and the `THIS EXTENSION IS FOR BETA TESTING` description prefix.
25. Run through [Minimum evidence checklist before clicking Submit.md](<Minimum evidence checklist before clicking Submit.md>) and record the evidence for each item.
    - Comment: a failed checklist item after submission can only be fixed by a new upload/version; there is no one-click rollback.
26. Submit for review and save the confirmation.
    - Comment: start of the review clock; monitor the publisher email.
27. If a reviewer objects, answer from the matching `reviewer-objections/` file and do not change permissions in the reply.
    - Comment: the answers exist because these are the expected questions; keep them consistent with the submitted package.
28. After a real dashboard status is known, update [docs/status/store-status.json](../../status/store-status.json) with the dated status and keep prior packages/checksums for a higher-version fix.
    - Comment: the store dashboard is the truth; the repo snapshot must not claim a status that does not exist.
