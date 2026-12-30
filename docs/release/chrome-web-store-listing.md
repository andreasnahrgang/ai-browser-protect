# Chrome Web Store Listing Copy

Prepared copy for the Chrome Web Store listing of **ai browser protect** (`0.7.0`): the exact texts from `docs/release/chrome-web-store-submission/public-store-listing/`, with provider identity, CWS publisher account, source repository and the deployed `https://ai-browser-protect.com/` privacy/terms/support URLs filled for Andreas Nahrgang. The public repo build remains `Privacy Guardrail`; the public build keeps its key-derived ID and the Enterprise manifest is keyless (the store assigns the Enterprise item ID) — see [extension-id.md](extension-id.md). Permission justifications below cover the Enterprise manifest, which merges `manifest.enterprise.json` on top of `manifest.json`. Live status is tracked in `docs/status/store-status.json` (currently unknown — no submission yet). The Chrome Web Store upload itself remains manual — this document only prepares the text and asset references the operator pastes into the Developer Dashboard.

## Item Name

```
ai browser protect
```

## Short Description (≤132 characters)

```
Local review of personal or company data before pasting into ChatGPT, Claude, or Gemini. Managed policy, no prompt uploads.
```

## Category

```
Privacy & Security
```

Dashboard UI (German): `Datenschutz & Sicherheit`. The generic `Productivity` label is only a non-selectable group heading in the current dashboard; the saved draft uses `Datenschutz & Sicherheit`.

## Detailed Description

```
ai browser protect — catch personal or company data before it reaches the AI

ai browser protect helps organizations review personal or sensitive data in text before it is pasted into a supported AI chat assistant. Detection and review run locally in the browser. The extension itself has no network egress for user content: prompts, responses, detected entities, vault contents, and company rule patterns are not uploaded by the extension.

ai browser protect builds on the open-source Privacy Guardrail project developed at the German Research Center for Artificial Intelligence (DFKI), Data Science and its Applications research department (upstream commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`). DFKI is credited as the upstream author under the Apache License 2.0. This Enterprise listing is separate from the DFKI public extension listing and does not claim DFKI publishing, sponsorship, or endorsement.

Detection is assistive. It can miss or misclassify content, and it is not a compliance product, a data loss prevention (DLP) product, or a certification of any framework. Always review the final text before sending it.

WHAT IT DOES

• Intercepts pastes on supported chat sites and offers a local review step.
• Highlights potentially personal or sensitive spans such as names, emails, phone numbers, addresses, IBANs, credit card numbers, IP addresses, organizations, locations, and organization-defined company identifiers.
• Lets you accept or ignore each detected span and inserts typed placeholders for the spans you accept.
• Keeps a local identity vault so the same value gets the same placeholder across a conversation, and supports restoration where the chat surface allows it. Restored values are highlighted in the AI response, and restoration never writes into the message box or any other field you can type in.
• Combines fast pattern recognizers with an optional local AI model that runs entirely in your browser through ONNX Runtime Web, using WebGPU when available and CPU/WASM otherwise. The model and runtime are packaged with the extension; there is no remote inference and no remote model fetch.
• Falls back to a clearly degraded pattern-only mode when local AI is unavailable, instead of silently pasting unchecked text.
• Keeps reviewing pastes when a chat site changes enough that the extension no longer recognizes its message box, and warns you on the page when a paste was not reviewed.

WHAT ENTERPRISE ADDS

• Managed policy. Administrators can deliver settings through Chrome managed storage using the included managed-policy schema: master protection, sensitivity and thresholds, detection groups, replacement mode, cross-session vault behavior, fail-closed paste handling, enforcement mode, allow/block lists, Local AI options, audit retention, kill switch, custom chat hosts, company-secrets settings, and optional SIEM forwarding. Policy is configuration, not user content, and policy-controlled settings are locked in the UI.
• Optional native messaging host. A separately installed local helper provides signed, validated company rule bundles and signed policy bundles, can fetch a signed JSON rule bundle and its detached signature from administrator-configured HTTPS URLs, can read a signed JSON policy bundle from its local install directory, can wrap the vault data key with the operating-system keystore (DPAPI, Keychain, or libsecret), and can anchor the local audit checkpoint. The host is not included in the Chrome Web Store package and is installed and managed by the customer.
• Company secrets detection. Administrators can define company rules for identifiers such as project codes, ticket IDs, internal references, or custom secret types. Rules can be delivered through managed policy, a local signed bundle read by the host, or a signed remote bundle fetched by the host. Production builds embed the trusted Ed25519 key and reject unsigned or tampered rule bundles.
• Custom chat sites. Managed policy can list up to 20 additional HTTPS hostnames. Each origin must be granted by the user in the Options page through Chrome's per-origin permission prompt; the extension then registers its bundled content scripts for that exact origin. There is no automatic grant, no wildcard access, and no remote code.
• Local audit log. Keeps a local, content-free, hash-chained audit log with an HMAC checkpoint. It records event type, counts, setting names, rule identifiers, fixed reason/error codes, timestamps, and HMAC-based pseudonymous actor/device identifiers. It never records prompt text, responses, original PII values, synthetic values, placeholder mappings, or rule patterns.
• Optional SIEM forwarding. Off by default. When an administrator enables it in managed policy and the native host is installed, the host sends metadata-only audit events to the customer-configured HTTPS endpoint (bearer token or host-side mTLS). The extension itself does not open a network connection for SIEM export, and no event is sent to the provider. On first enable, forwarding starts at the current audit head; earlier events are not forwarded retroactively.
• Encrypted vault. Optional vault encryption uses AES-256-GCM with a random 256-bit data key wrapped from a passphrase using PBKDF2-SHA-256 with 600,000 iterations. The unwrapped data key is held in chrome.storage.session while unlocked; OS-keystore wrapping is optional through the native host. There is no recovery key.

SUPPORTED CHAT APPS

• ChatGPT (chatgpt.com, chat.openai.com)
• Claude (claude.ai)
• Gemini (gemini.google.com)

Custom ChatGPT, Claude, Gemini, or generic websites are not supported by default. Enterprise administrators may define up to 20 custom HTTPS hosts in managed policy; each requires the user to grant that exact origin in the Options page. Custom hosts use a generic adapter and receive no site-specific DOM support.

PRIVACY POSTURE

• No publisher telemetry, no analytics, no advertising, no data-broker transfer, and no use for creditworthiness or lending decisions.
• No user account system and no paid plan or license key is required. You can use your own free consumer account on a supported chat site, or simply test paste review without signing in.
• The extension itself has no network egress for user content. The only runtime network primitive in extension code is a local packaged-asset HEAD probe in the offscreen NER path; no prompt, response, detected entity, vault value, or rule pattern is sent.
• No upload of clipboard text, prompts, responses, detected entities, identity maps, vault data, or feedback logs by the extension.
• No clipboard permissions. The extension sees clipboard text only in the paste or copy you make on a supported chat site, and cannot read your clipboard in the background or on other websites.
• Your original values are stored only in the local identity vault, which you can inspect and edit in the options page. What is recorded against a conversation is the placeholders it used, never the originals. Original values you choose to keep are stored in the local identity vault.
• With cross-session memory switched off, no original values are written to durable storage; restoration lasts only as long as the browser session.
• Administrator-managed policy, signed rules, the optional native host, and optional SIEM forwarding do not create a data flow to the provider. The native host may fetch signed JSON rule files from administrator-configured HTTPS URLs; those requests contain no prompts, responses, detected entities, vault data, or rule patterns. Signed policy bundles are read from host-local files. SIEM export is customer-configured, metadata-only, and off by default.
• Core paste review works without the native messaging host. Host-backed features (rules/policy sync, vault OS-keystore wrapping, fleet status, audit anchor, SIEM export) require a customer-installed host.
• The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

SYSTEM REQUIREMENTS

ai browser protect runs a transformer NER model directly in your browser when Local AI is enabled, which is demanding. Please review these requirements before installing:

• Browser: Google Chrome desktop 111 or newer. Chrome desktop stable is the supported target; other Chromium browsers and mobile Chrome are not officially supported in this release.
• Recommended for Local AI: at least 16 GB of system RAM and a WebGPU-capable GPU for smooth, responsive detection.
• Minimum for Local AI: more than 2 GB of browser-reported memory. On systems with 2 GB or less, Local AI auto-disables and the extension falls back to pattern-only detection. Between 2 GB and 4 GB, Local AI stays on but a slowdown warning may appear.
• Without WebGPU: Local AI falls back to CPU/WASM execution — functional but noticeably slower.
• The default Local AI model is a compact q4f16 build that typically keeps the loaded extension runtime around 1 GB of RAM in local validation.
• Pattern-only mode (regex/checksum detection without the transformer) runs on any supported Chrome system, regardless of memory or GPU.
• Enterprise host-backed features require a customer-installed native messaging host and, for managed policy, Chrome enterprise policy deployment.

KNOWN LIMITATIONS — PLEASE READ

ai browser protect is an assistive tool, not a compliance or data loss prevention (DLP) product. It holds no ISO 27001, ISO 42001, EU AI Act, KRITIS/BSI, or other certification, and it is not a replacement for a network DLP, CASB, or proxy.

• Detection can miss sensitive content (false negatives) and can flag harmless text (false positives). Always review the suggestions before sending.
• Short names, ambiguous words, code blocks, tables, and unusual formatting reduce detection quality.
• Local AI performance depends on your browser, device memory, and WebGPU support. Pattern-only mode covers a narrower set of categories than Local AI.
• Restoration of placeholders in model responses depends on local records and may not handle every rewrite the model produces. Placeholders the model has altered, for example by changing capitalization or dropping brackets, are not offered for restoration.
• The extension triggers on paste events; it does not protect text you type directly into the chat input. Typing review is an optional, default-off enterprise policy setting.
• Detection quality varies by language; English and major European languages are the primary focus. Local AI's vocabulary covers Latin, Greek, and Cyrillic script only, so names and addresses written in other scripts, for example Chinese, Japanese, or Arabic, are less likely to be flagged. Pattern detection is unaffected.
• File/image drops, autofill, dictation, file uploads, and programmatic inserts are not covered. A fail-closed policy can block paste targets the extension cannot verify, but it is not complete input interception.
• Custom chat hosts use a generic adapter. Site markup changes can cause degraded or fail-closed behavior; custom hosts receive no site-specific adapter support.
• Vault encryption has no recovery key. If you lose the passphrase and cannot unlock through the OS keystore, the vault cannot be decrypted.
• If accidentally sharing personal data with an AI service would have serious legal, financial, or safety consequences, do not rely on this extension as your sole safeguard.

OPEN SOURCE, ATTRIBUTION & LICENSES

ai browser protect builds on the upstream Privacy Guardrail project by DFKI, commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`. The upstream project is licensed under the Apache License, Version 2.0. Its NOTICE file and supplementary Terms of Use (`TERMS.md`) contain attribution and additional terms; the DFKI name, DFKI logo, Privacy Guardrail name, and project logos are not licensed under Apache-2.0 except as required for reasonable and customary use in describing the origin of the work and reproducing the NOTICE file. Third-party software, runtime assets, model assets, fonts, and browser platform components remain under their own licenses as listed in THIRD_PARTY_NOTICES.md.

DFKI is an upstream attribution only. This Enterprise listing does not claim that DFKI publishes, sponsors, or endorses ai browser protect.

PROVIDER & LEGAL NOTICE

Legal publisher / provider for ai browser protect: Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria; contact: andreas.nahrgang@gmail.com

Chrome Web Store developer / publisher account: Andreas Nahrgang

• Enterprise privacy policy: https://ai-browser-protect.com/datenschutz.html
• Enterprise terms of use: https://ai-browser-protect.com/terms.html
• Enterprise support: https://ai-browser-protect.com/support.html
• Enterprise source code / releases: https://github.com/andreasnahrgang/ai-browser-protect
• Upstream Privacy Guardrail by DFKI (attribution only): https://github.com/dfki-dsa/pii-guardrail-browser-extension
• Upstream Privacy Guardrail privacy policy: https://github.com/dfki-dsa/pii-guardrail-browser-extension/blob/main/PRIVACY.md
• Upstream Privacy Guardrail legal notice / Impressum: https://github.com/dfki-dsa/pii-guardrail-browser-extension/blob/main/IMPRESSUM.md
• Upstream Privacy Guardrail terms of use: https://github.com/dfki-dsa/pii-guardrail-browser-extension/blob/main/TERMS.md
• DFKI public Chrome Web Store listing (upstream): https://chromewebstore.google.com/detail/mcfmihbghefbeeaapopamagaalkbanmp
```

## Single Purpose Statement

```
Provide local, in-browser review of personal or sensitive data in text before it is pasted into supported large-language-model chat sites (ChatGPT, Claude, Gemini), optionally applying administrator-managed policy rules and custom sites for enterprise deployments, without sending any text off-device.
```

## Permission Justifications

These match the Enterprise manifest (base `manifest.json` merged with `manifest.enterprise.json`) after the permission audit (`docs/release/chrome-permissions.md`). Paste each justification into the corresponding Developer Dashboard field.

### `storage`
Stores user settings, the local identity vault used to keep the same placeholder for the same value across a conversation, allow/block lists, local feedback logs, and local system compatibility state in Chrome extension storage. In Enterprise deployments it also reads administrator-managed policy values delivered through Chrome managed storage and stores local placeholder and conversation records, the encrypted vault envelope and its key metadata, and the local content-free audit log (events, hash-chain checkpoint, HMAC key, and pseudonymous local seeds). The vault data key is held in chrome.storage.session while the vault is unlocked. This data stays on the device; the extension does not transmit it. The storage.managed_schema overlay ships schemas/managed-policy.json, which validates administrator-deployed configuration (protection, sensitivity, custom hosts, company secrets, SIEM); policy is configuration only, never user content, and policy-controlled fields are locked in the UI.
### `offscreen`

```
Runs the local PII detection model in an offscreen extension document. Manifest V3 service workers cannot host the long-lived WebAssembly/ONNX runtime needed for in-browser inference, so an offscreen document is required to keep all detection on-device. The model and runtime are packaged with the extension; no remote inference is used. The only network primitive in this path is a HEAD probe for packaged local extension assets.
```

### `tabs`

```
Used for visible extension workflows: opening Privacy, Support, Security, and Options pages from the popup, broadcasting settings changes to open supported chat tabs so review behavior stays consistent, and updating the toolbar icon to reflect whether the current tab is a supported site. The extension reads the active tab URL only for supported-site icon state and does not use tabs to read page content outside the supported sites.
```

### `alarms`

```
The service worker registers a periodic company-secrets sync alarm at top level. Without the permission Chrome throws while loading the worker, even when the feature is disabled. The permission also schedules local periodic enterprise work: company-secrets sync, signed-policy sync, and vault auto-lock. It does not grant access to web content or network requests by the extension.
```

### `nativeMessaging`
Connects to one fixed, customer-installed local helper (com.privacyguardrail.secrets) via chrome.runtime.sendNativeMessage only; its manifest allowlists only this extension's origin, and the host is not in the Chrome Web Store package. The helper is optional: core paste review works without it; host-backed features are inert when absent. It delivers signed, Ed25519-validated rule and policy bundles, wraps the 32-byte vault data key with the OS keystore, and anchors the audit checkpoint. It receives only rules, policy and configuration; status metadata; content-free audit metadata; and the 32-byte vault data key; never prompts, responses, detected entities, original or synthetic values, vault contents, or rule patterns. SIEM export is off by default; when enabled, the host sends metadata-only audit events to a customer-configured HTTPS endpoint. The extension itself makes no network request for rules or audit export.
### `scripting`

```
Used only in src/background/custom-sites.ts to register two bundled content scripts (the isolated-world review content script and the page-world clipboard interceptor) on custom chat hosts that an administrator has listed in managed policy. The extension requests permission for one exact origin at a time through chrome.permissions.request from a user gesture in the Options page. Managed policy can list at most 20 custom hosts, there is no automatic grant, no wildcard grant, and no remote code is injected or loaded. The user can revoke the granted host permission at any time, and removing a host from policy deregisters its scripts on the next sync. Without a managed policy listing custom hosts, no dynamic script registration occurs.
```

### `optional_host_permissions` (`https://*/*`)

```
Declares https://*/* only as an optional host permission so a user can grant the exact origins that an administrator lists as custom chat hosts in managed policy. It is not granted at install and Chrome does not grant a wildcard. The extension requests each exact origin individually through chrome.permissions.request from a user gesture in the Options page, registers its two bundled content scripts only for that granted origin, and accepts at most 20 policy-listed custom hosts. The user can revoke each grant. The public upstream build declares no optional host permissions; this declaration is Enterprise-only and is required because Chrome does not let managed policy grant host permissions silently.
```

### Host permission justification (three chat apps / four host origins; one combined dashboard field with `optional_host_permissions`)

```
The extension only acts on three supported chat applications (ChatGPT via chatgpt.com and chat.openai.com; Claude at claude.ai; Gemini at gemini.google.com), i.e. four host origins: chatgpt.com, chat.openai.com, claude.ai, and gemini.google.com. Host access is required to inject the paste-interception content script, the local review banner, and to expose packaged WebAssembly/ONNX runtime and model assets to those pages so detection can run locally. No other websites are matched, and no broad <all_urls> access is requested. Custom chat hosts are not granted by host_permissions; they require administrator-managed policy plus an exact-origin user grant through optional_host_permissions.
```

### Managed policy schema — supporting only (merged into storage)

```
Declares storage.managed_schema to ship schemas/managed-policy.json, which validates administrator-deployed configuration delivered through Chrome managed storage. Managed policy fields cover protection toggles, sensitivity, detection groups, replacement mode, vault behavior, fail-closed paste handling, enforcement, allow/block lists, Local AI options, audit retention, kill switch, custom chat hosts, company-secrets settings, and optional SIEM forwarding. Policy contains configuration only, never user content or prompts. The extension reads these settings locally; policy-controlled fields are locked in the UI. The schema is an Enterprise-only manifest overlay and is not needed for core paste review.
```

### Remote code use

```
None. The extension does not load remote code. The local AI model and ONNX Runtime Web assets are packaged inside the extension. Content Security Policy is "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'". The development-only eval/require fallback is removed, and the final production build contains no `eval(`, `new Function(` or Node `require` fallback: the packaged ONNX Runtime embind helper is rewritten at build time into an equivalent closure without dynamic code compilation, and the build fails if any emitted `.js`/`.mjs` asset contains `eval(` or `new Function(`. The Enterprise build scan found no `eval(` or `new Function(` in shipped dist JS/MJS. Administrator-delivered company rules and signed policy bundles are JSON data, not executable code; they are handled by the separate native messaging host rather than by the extension and are verified with Ed25519 signatures in production builds.
```

### Clipboard — supporting only (no dashboard field)

```
The extension requests neither the clipboardRead nor the clipboardWrite permission. It sees clipboard text only as part of a paste or copy event that the user performs on a supported chat site (or on a custom host the user explicitly granted), using the event's clipboard data and the current page selection. It does not poll, monitor, or read the clipboard in the background, on a schedule, or on arbitrary websites.

On paste into a supported chat composer, pasted text is processed locally for review. On copy, if the user enables the optional intercept-copy setting, the extension inspects the copied text for placeholders it inserted earlier so it can offer restoration. Clipboard writes happen only when the user clicks an extension button on the page, such as a restore/replace-with-originals action or a copy button above a response with restored values. No clipboard content is transmitted off-device by the extension.
```

## Privacy Practices Disclosures

For the Developer Dashboard "Privacy practices" section.

- Personally identifiable information: **Not collected.** All detection runs locally; no user content is transmitted by the extension.
- Health information: **Not collected.**
- Financial and payment information: **Not collected.** Card numbers and IBANs may be detected locally, but are never transmitted by the extension.
- Authentication information: **Not collected.** Detected passwords or tokens are flagged locally only.
- Personal communications: **Not collected.** Pasted prompt text is processed locally and not transmitted.
- Location: **Not collected.**
- Web history: **Not collected.** The extension reads the active tab URL for toolbar state; no history is collected.
- User activity: **Not collected.** The local audit log holds content-free metadata and stays on the device unless an administrator explicitly enables the host-side SIEM export.
- Website content: **Not collected.** The extension reads paste events on supported sites only for local review and never transmits the content.

Enterprise note for reviewers: the native messaging host and SIEM export are separate local/host-side components. The host receives only configuration, metadata, content-free audit metadata, and the 32-byte vault data key over the local pipe; the optional SIEM export is off by default and sends metadata only to a customer-configured HTTPS endpoint (bearer token or mTLS). Nothing is sent to the provider.

Certify all three required statements:

- I do not sell or transfer user data to third parties outside of the approved use cases.
- I do not use or transfer user data for purposes unrelated to the item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Support And Privacy Links

Provider identity, publisher account, source repository and the production `https://ai-browser-protect.com/` privacy/terms/support URLs are filled and deployed over HTTPS. Upstream DFKI links are attribution only and are not the Enterprise support or privacy URLs.

| Field | URL |
|---|---|
| Homepage / source or releases URL | `https://github.com/andreasnahrgang/ai-browser-protect` |
| Support URL | `https://ai-browser-protect.com/support.html` |
| Privacy policy URL | `https://ai-browser-protect.com/datenschutz.html` |
| Terms of use URL | `https://ai-browser-protect.com/terms.html` |
| Legal publisher / provider | Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria; andreas.nahrgang@gmail.com |
| Upstream project (attribution only) | `https://github.com/dfki-dsa/pii-guardrail-browser-extension` |

## Screenshots And Promo Tiles

Screenshots are produced using the operator capture workflow in `docs/release/screenshot-script.md`, the prompts in `docs/release/synthetic-prompts.md`, and the frame list in `docs/release/screenshot-shot-list.md`. Capture the new `ai browser protect` Enterprise `0.7.0` build on supported sites with synthetic prompts only and strict redaction. Do not upload screenshots that show real user accounts, real prompts, real responses, real personal data, browser profile names, or internal project paths.

Required visuals before submission:

- Chrome Web Store requires at least 1 screenshot (maximum 5); this pack requires at least three operator-signed 1280×800 or 640×400 screenshots from the synthetic set.
- Optional small (440×280) and marquee (1400×560) promo tiles, only if available from the synthetic-screenshot workflow.

### Logo asset-to-slot mapping

New brand assets live under `website/public/assets/` (`ai-browser-protect-logo.png`, `ai-browser-protect-icon.png`); legacy DFKI and pre-rename assets remain under `docs/assets/` and must not be used for this listing without written permission. The Developer Dashboard does not theme uploaded images, so use the dark-on-light brand assets on a light background. This Enterprise listing credits DFKI as upstream author in text only; use the product mark without the DFKI logo, the "by DFKI" combined logo, or the DSA badge unless the legal owner has written permission to use those marks.

| Store slot | Asset(s) | Notes |
|---|---|---|
| 128×128 store icon | `website/public/assets/ai-browser-protect-icon.png` (new shield only, 128×128) | wordmark would be unreadable at this size; do not use a combined logo or the legacy `dist/assets/icons/icon128.png` here. |
| Small promo tile (440×280) | `website/public/assets/ai-browser-protect-logo.png` on a light background | reuse only the plain `ai browser protect` product mark; do not use the "by DFKI" combined variant. Verify the asset matches the new brand before upload. |
| Small promo tile (440×280) | `website/public/assets/ai-browser-protect-logo.png` on a light background | optional; do not use DFKI/DSA marks unless written permission is recorded. |
| Marquee (1400×560) | `website/public/assets/ai-browser-protect-logo.png` aligned left, product text/UI detail on the right | optional; do not use DFKI/DSA marks unless written permission is recorded. |
| Screenshots (1280×800) | Product UI and synthetic review overlay; plain product mark allowed in the title/credits frame | no DFKI/DSA affiliation logos unless written permission is recorded. |

Variant selection rules:

- Do not use `logo-privacy-guardrail-by-dfki-*.png`, `dfki_Logo_digital_black.png`, or `dsa-logo.png` for the Enterprise listing without written permission; keep DFKI attribution factual in the listing text.
- Use the plain `ai browser protect` product logo (`website/public/assets/ai-browser-protect-logo.png`) and shield icon.
- If permission for marks is later recorded, keep the product mark and DFKI mark as separate marks, never visually merged, and never imply endorsement.

## Pre-Submission Checklist

Work through the full checklist in `docs/release/chrome-web-store-submission/Minimum evidence checklist before clicking Submit.md` before upload. The most listing-specific gates are:

- [ ] Version `0.7.0` is consistent across `package.json` and both manifests (`npm run version:check`).
- [ ] The short dashboard test instructions (`491` characters, section 4 of `CWS-REGISTRATION-1TO1.md`) are pasted into the dashboard "Test instructions" field; `test-instructions/reviewer-test-instructions.md` remains the supporting full guide.
- [ ] Uploaded ZIP is the keyless upload artifact `release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` (manifest no `key`; SHA-256 `939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`) and matches its `.sha256` checksum. All release ZIPs are keyless by construction (`package-release.js` strips `key` in every archive and hard-fails on a packaged `key`); `release/STORE_UPLOAD_ONLY/` contains only that ZIP, its `.sha256` and `README.txt`. The old rejected keyed ZIP was moved out of the repository's `release/` tree to a local backup and must not be uploaded.
- [ ] Listing describes the built-in sites and Enterprise custom HTTPS hosts correctly: administrator-managed policy plus a per-origin user grant, no arbitrary website access, and no site-specific support for custom hosts.
- [ ] Listing uses "review", "replace", and "restore"; it avoids legal de-identification terminology unless that legal meaning is intended.
- [ ] Permission justifications match the audited Enterprise manifest in `docs/release/chrome-permissions.md` (including condensed `nativeMessaging`, `scripting`, merged `storage` + managed schema). The current dashboard has only one `Hostberechtigung` field; paste the combined host text (`711` characters) there.
- [ ] Enterprise build is uploaded as its own keyless item (no manifest `key`); the Chrome Web Store assigns its own item ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm`; duplicate `hbfkppohmfengbidhkcmeehgacighcja` still to delete). The legacy keyed local/development ID `kbjpjdaankeccmhcpkcleimcmhlahhlk` is retained only in native-host reference defaults/installer backward compatibility. It is not uploaded to the public item and the public key is not reused.
- [ ] After upload, the native messaging host allowlist includes the store-assigned CWS item origin (`install.ps1 -CwsExtensionId <CWS_ITEM_ID>` or `PG_CWS_EXTENSION_ID`; MSI: `build-msi.ps1 -CwsExtensionId <CWS_ITEM_ID>`) before relying on Enterprise native-messaging features from a CWS-installed copy; the legacy keyed local/development origin `chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/` remains the reference default.
- [ ] Enterprise privacy policy, terms and support URLs are live over HTTPS at `https://ai-browser-protect.com/datenschutz.html`, `https://ai-browser-protect.com/terms.html` and `https://ai-browser-protect.com/support.html` (verified HTTP 200 on 2026-12-30); source URL is `https://github.com/andreasnahrgang/ai-browser-protect`.
- [ ] Screenshots are from the synthetic set only, captured from the renamed Enterprise build; Frames 01, 02, 03, 05, 06 and 08 in `screenshots/staging/` were captured on 2026-12-30 from the renamed Enterprise build (commit `c3e7950`) and OCR-checked for sidebar/account/IP redactions; frame 04 remains pending a throwaway Claude test account (logged-out `claude.ai/new` redirects to login/Cloudflare); frames 07, 09 and 10 were recaptured from commit `98492d2`; all nine frames await operator visual signoff. No screenshot is fabricated.
- [ ] Legal publisher (`Andreas Nahrgang`) and CWS publisher account match, DFKI attribution stays factual and non-endorsing without DFKI/DSA marks, and the DSA declaration is complete.
