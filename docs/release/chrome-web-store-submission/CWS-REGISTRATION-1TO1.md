<!-- doc-face: internal -->
# ai browser protect — Chrome Web Store registration (1:1 paste pack)

Status: prepared 2026-12-30 from the authoritative exact-text files in `docs/release/chrome-web-store-submission/` and `docs/release/chrome-web-store-listing.md`.

- **No Chrome Web Store Developer Dashboard submission has been performed.**
- **`docs/status/store-status.json` remains `unknown`.** No dashboard status is claimed or fabricated here.
- This file collects the paste-ready field text and clearly separates human/dashboard-only actions.
- This is the separate **Enterprise listing** for `ai browser protect` (`0.7.0`). The public/upstream build remains `Privacy Guardrail` and the DFKI public extension listing remains separate; DFKI is credited only as the upstream author under Apache-2.0, with no publishing, sponsorship, or endorsement claim.

## How to use this file

- **PASTE-READY** blocks are exact copy from the authoritative files. Paste them 1:1 into the matching Chrome Web Store Developer Dashboard field.
- **DASHBOARD-ONLY / HUMAN GATE** items require the operator to complete and verify them in the dashboard or release environment. They are not complete in the repo.
- **SUPPORTING / REVIEWER NOTE** text is optional or used only if the dashboard provides a notes field or a reviewer asks.

---

## 1. Store listing fields

### Item name — PASTE-READY

```
ai browser protect
```

### Short description (≤132 characters) — PASTE-READY

```
Local review of personal or company data before pasting into ChatGPT, Claude, or Gemini. Managed policy, no prompt uploads.
```

### Category — PASTE-READY

```
Productivity
```

### Language — DASHBOARD SETTING

Listing copy is English. Existing authoritative files do not record a locale value; select the English locale in the Chrome Web Store dashboard and confirm the field before submitting.

### Detailed description — PASTE-READY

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

### Single purpose statement — PASTE-READY

```
Provide local, in-browser review of personal or sensitive data in text before it is pasted into supported large-language-model chat sites (ChatGPT, Claude, Gemini), optionally applying administrator-managed policy rules and custom sites for enterprise deployments, without sending any text off-device.
```

---

## 2. Privacy practices, data usage and Limited Use

### Data usage categories — PASTE-READY / DASHBOARD ANSWERS

For the Developer Dashboard "Privacy practices" section:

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

### Required certification statements — DASHBOARD CHECKBOXES

- I do not sell or transfer user data to third parties outside of the approved use cases.
- I do not use or transfer user data for purposes unrelated to the item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

### Limited use and no-sale statement — PASTE-READY

```
ai browser protect does not sell user data, does not transfer user data to third parties outside the approved use cases for its single purpose, does not use or transfer user data for purposes unrelated to that single purpose, and does not use or transfer user data to determine creditworthiness or for lending purposes. It does not include advertising, data-broker transfers, publisher telemetry, or analytics, and it does not require a user account or paid license.

The extension processes pasted text locally in the browser and does not transmit prompts, responses, detected entities, original or synthetic values, placeholder mappings, vault contents, feedback logs, or company rule patterns. Enterprise optional host-backed features are customer-controlled: signed rule files may be fetched by the separate local native messaging host from administrator-configured HTTPS URLs, a signed policy bundle may be read from its local install directory, and metadata-only audit events may be sent by that host to a customer-configured HTTPS SIEM endpoint only when an administrator enables forwarding (off by default, bearer or host-side mTLS, never to the provider). No prompt, response, detected value, vault value, or rule pattern is included in those host paths.

Do not copy the upstream public build's blanket "Not collected" privacy-practices answers without accounting for the optional Enterprise host and SIEM features in the product's scope. The extension itself collects and transmits no user content; optional Enterprise paths are metadata-only, customer-configured, and default-off for SIEM, and they should be disclosed accurately in the Chrome Web Store privacy practices form.

The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.
```

### Local processing and non-transmission — PASTE-READY / SUPPORTING

```
ai browser protect processes pasted text locally in the browser. Detection, review, replacement, restoration, vault handling, managed-policy evaluation, and the local audit log run on the user's device. The extension has no network egress for user content: prompts, responses, detected entities, original or synthetic values, placeholder mappings, vault contents, feedback logs, and company rule patterns are not transmitted by the extension. The only runtime network primitive in extension code is a local packaged-asset HEAD probe in the offscreen NER path. No remote inference is used; the NER model and ONNX Runtime Web assets are packaged inside the extension.

The extension does not send data to the provider. Core paste review works without the optional native messaging host.

Enterprise host-backed features are separate from the extension's browser runtime. The host communicates with the extension only over Chrome native messaging on the same device, using a fixed host name com.privacyguardrail.secrets and an allowlist limited to chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/. It may receive rules, policy, and configuration; metadata status; content-free audit metadata; and a 32-byte vault data key for optional OS-keystore wrapping. It does not receive prompts, responses, detected entities, original or synthetic values, vault contents, or company rule patterns. The host may fetch signed JSON rule files from administrator-configured HTTPS URLs and read a signed JSON policy bundle from its local install directory; production builds embed the trusted Ed25519 key and reject unsigned or tampered bundles. Those requests contain no prompts, responses, detected entities, vault data, or rule patterns, though the endpoint can see normal request metadata such as IP address and HTTP headers. Optional SIEM export is off by default; when an administrator enables it, the host sends metadata-only audit events to a customer-configured HTTPS endpoint using bearer authentication or host-side mTLS, never to the provider.

Disclosure note for the Chrome Web Store privacy practices form: do not copy the upstream public build's blanket "Not collected" answers without accounting for the optional Enterprise host and SIEM features in the product's scope. The extension itself collects and transmits no user content; the optional host and SIEM paths carry metadata only, the SIEM endpoint is customer-configured, and SIEM export is off by default. The separate mandatory local host filesystem data (fleet-status snapshot and audit anchor) can contain versions, policy hashes and counts, rule counts, signature state, sync timestamps, and audit checkpoint metadata, but no prompts, responses, detected entities, vault contents, URLs, rule patterns, or user/device identifiers. Disclose this Enterprise scope accurately in the dashboard rather than claiming that no data can ever leave the device.
```

### SIEM and native host disclosure — PASTE-READY / SUPPORTING

```
Enterprise deployments may include an optional, customer-installed native messaging host. The host is a separate local helper named com.privacyguardrail.secrets. It is not included in the Chrome Web Store package. Its manifest allowlists only chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/. The extension communicates with it only through chrome.runtime.sendNativeMessage over the local pipe, using the Chrome native messaging protocol (4-byte length prefix, 1 MiB frame cap). Core paste review continues to work when the host is not installed.

Host-backed features are optional and customer-controlled:
• Reading signed, validated company rule bundles and signed policy bundles.
• Fetching a signed JSON rule bundle and detached signature from administrator-configured HTTPS URLs, and reading a signed JSON policy bundle from the host's local install directory, verifying Ed25519 signatures; production builds embed the trusted key and reject unsigned or tampered bundles.
• Wrapping the 32-byte vault data key with the operating-system keystore (DPAPI, Keychain, or libsecret).
• Anchoring the local audit checkpoint and writing a redacted local fleet-status snapshot.
• Sending metadata-only audit events to a customer-configured SIEM endpoint when an administrator enables SIEM forwarding.

What the host receives from the extension: rules, policy, and configuration; metadata status; content-free audit metadata; and, only for optional OS-keystore wrapping, the 32-byte vault data key over the local pipe. What the host never receives: prompts, responses, detected entities, original or synthetic values, vault contents, or company rule patterns. The host does not send data to the provider.

SIEM forwarding is off by default. An administrator must enable it in managed policy and install the host. Endpoint, bearer token or client certificate material, and CA configuration are host-local; the extension sends only the opt-in and authentication mode. The host sends only metadata-only audit events such as event type, counts, setting names, rule identifiers, fixed reason/error codes, timestamps, and HMAC-based pseudonymous actor/device identifiers. It does not send prompt text, response text, original PII, synthetic values, placeholder mappings, vault data, or rule patterns. Transport is HTTPS with bearer authentication or host-side mTLS; the host does not listen on a port. On first enable, forwarding starts at the current audit head, so events logged earlier are not forwarded. A kill switch stops forwarding while the local audit log remains.

The extension itself makes no network request for rules, policy, audit, or SIEM export. The extension's only network primitive is a local packaged-asset HEAD probe in the offscreen NER path. The customer SIEM endpoint and any configured rules endpoint are operated by the customer; the customer is responsible for their endpoint security, retention, and access controls. No audit or SIEM data is sent to the provider.
```

---

## 3. Permission justifications — PASTE-READY

Paste each justification into the corresponding Developer Dashboard field. These match the audited Enterprise manifest (base `manifest.json` merged with `manifest.enterprise.json`).

### `storage`

```
Stores user settings, the local identity vault used to keep the same placeholder for the same value across a conversation, allow/block lists, local feedback logs, and local system compatibility state in Chrome extension storage. In Enterprise deployments it also reads administrator-managed policy values delivered through Chrome managed storage and stores local placeholder and conversation records, the encrypted vault envelope and its key metadata, and the local content-free audit log (events, hash-chain checkpoint, HMAC key, and pseudonymous local seeds). The vault data key is held in chrome.storage.session while the vault is unlocked. This data stays on the device; the extension does not transmit it.
```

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

```
Connects the Enterprise extension to one fixed, customer-installed local helper named com.privacyguardrail.secrets over Chrome native messaging. The host manifest allowlists only the Enterprise extension origin chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/. The extension uses chrome.runtime.sendNativeMessage only; it does not use connectNative, and the helper is not included in the Chrome Web Store package.

The local helper is optional and supports enterprise deployments: signing and validating company rule bundles, delivering a verified signed policy bundle, wrapping the 32-byte vault data key with the operating-system keystore, anchoring the local audit checkpoint, publishing a redacted fleet status snapshot, and reporting SIEM status. Messages use Chrome native messaging framing with a 4-byte length prefix and a 1 MiB frame cap. Payloads are limited to rules, policy, and configuration; status and fleet metadata; content-free audit metadata; and, only for OS-keystore wrapping, the 32-byte vault data key over the local pipe. The host never receives prompts, responses, detected entities, original or synthetic values, vault contents, or company rule patterns.

The host may fetch signed JSON rule bundles from administrator-configured HTTPS URLs and read a signed JSON policy bundle from its local install directory, verifying Ed25519 signatures; production builds embed the trusted public key and reject unsigned or tampered bundles. If an administrator enables the optional SIEM export, the host may send metadata-only audit events to a customer-configured HTTPS endpoint using bearer authentication or host-side mTLS; SIEM forwarding is off by default. Core paste review works without the host; host-backed features are inert when no host is installed. The extension itself makes no network request for rules or audit export.
```

### `scripting`

```
Used only in src/background/custom-sites.ts to register two bundled content scripts (the isolated-world review content script and the page-world clipboard interceptor) on custom chat hosts that an administrator has listed in managed policy. The extension requests permission for one exact origin at a time through chrome.permissions.request from a user gesture in the Options page. Managed policy can list at most 20 custom hosts, there is no automatic grant, no wildcard grant, and no remote code is injected or loaded. The user can revoke the granted host permission at any time, and removing a host from policy deregisters its scripts on the next sync. Without a managed policy listing custom hosts, no dynamic script registration occurs.
```

### `optional_host_permissions` (`https://*/*`)

```
Declares https://*/* only as an optional host permission so a user can grant the exact origins that an administrator lists as custom chat hosts in managed policy. It is not granted at install and Chrome does not grant a wildcard. The extension requests each exact origin individually through chrome.permissions.request from a user gesture in the Options page, registers its two bundled content scripts only for that granted origin, and accepts at most 20 policy-listed custom hosts. The user can revoke each grant. The public upstream build declares no optional host permissions; this declaration is Enterprise-only and is required because Chrome does not let managed policy grant host permissions silently.
```

### Host permissions justification (four built-in chat sites) — PASTE-READY

```
The extension only acts on four supported chat sites: chatgpt.com, chat.openai.com, claude.ai, and gemini.google.com. Host access is required to inject the paste-interception content script, the local review banner, and to expose packaged WebAssembly/ONNX runtime and model assets to those pages so detection can run locally. No other websites are matched, and no broad <all_urls> access is requested. Custom chat hosts are not granted by host_permissions; they require administrator-managed policy plus an exact-origin user grant through optional_host_permissions.
```

### Managed policy schema — PASTE-READY

```
Declares storage.managed_schema to ship schemas/managed-policy.json, which validates administrator-deployed configuration delivered through Chrome managed storage. Managed policy fields cover protection toggles, sensitivity, detection groups, replacement mode, vault behavior, fail-closed paste handling, enforcement, allow/block lists, Local AI options, audit retention, kill switch, custom chat hosts, company-secrets settings, and optional SIEM forwarding. Policy contains configuration only, never user content or prompts. The extension reads these settings locally; policy-controlled fields are locked in the UI. The schema is an Enterprise-only manifest overlay and is not needed for core paste review.
```

### Remote code use — PASTE-READY

```
None. The extension does not load remote code. The local AI model and ONNX Runtime Web assets are packaged inside the extension. Content Security Policy is "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'". The development-only eval/require fallback is removed, and the final production build contains no `eval(`, `new Function(` or Node `require` fallback: the packaged ONNX Runtime embind helper is rewritten at build time into an equivalent closure without dynamic code compilation, and the build fails if any emitted `.js`/`.mjs` asset contains `eval(` or `new Function(`. The Enterprise build scan found no `eval(` or `new Function(` in shipped dist JS/MJS. Administrator-delivered company rules and signed policy bundles are JSON data, not executable code; they are handled by the separate native messaging host rather than by the extension and are verified with Ed25519 signatures in production builds.
```

### Clipboard statement — PASTE-READY / SUPPORTING

```
The extension requests neither the clipboardRead nor the clipboardWrite permission. It sees clipboard text only as part of a paste or copy event that the user performs on a supported chat site (or on a custom host the user explicitly granted), using the event's clipboard data and the current page selection. It does not poll, monitor, or read the clipboard in the background, on a schedule, or on arbitrary websites.

On paste into a supported chat composer, pasted text is processed locally for review. On copy, if the user enables the optional intercept-copy setting, the extension inspects the copied text for placeholders it inserted earlier so it can offer restoration. Clipboard writes happen only when the user clicks an extension button on the page, such as a restore/replace-with-originals action or a copy button above a response with restored values. No clipboard content is transmitted off-device by the extension.
```

---

## 4. Test instructions — PASTE-READY

```
Reviewer test instructions for ai browser protect

Prerequisites
• Chrome desktop 111 or newer. No product license, paid plan, purchase, or product account is required. No account system is operated by the publisher and there is no publisher telemetry.
• A standard free consumer account on a supported chat site is sufficient if you want to test sending a message and response restoration. You can test paste review without signing in: the composer's paste handling works behind a login wall on the supported sites.
• The native messaging host is not included in this Chrome Web Store package. Core paste review works without it. Host-backed features (signed rules/policy sync, OS-keystore vault wrapping, fleet status, audit anchor, SIEM export) are inert when the host is absent and are not required for this test.
• Local AI may run the packaged model on systems with sufficient memory; on smaller systems or without WebGPU it may fall back to pattern-only detection or CPU/WASM. That is expected documented behavior, not a failure.

Synthetic sample
Use only synthetic values. Paste this exact sample:
Please draft a note for Alex Rivera at alex.rivera@example.test. Call +1 415 555 0134 and reference card 4111 1111 1111 1111 only as a fake test value.

Install and permission check
1. Install the submitted Enterprise build in Chrome desktop 111+ and pin the toolbar icon.
2. Open the extension's Options page. Confirm the extension does not require a product license or paid account.
3. Confirm at install that Chrome does not request the optional broad host capability. The install prompt should show only the declared required permissions for this build; the optional_host_permissions https://*/* is not granted at install.
4. With no managed policy configured and no native host installed, confirm the extension works for core paste review. Host-backed settings may show unavailable/inactive; that is expected.
5. If you want to inspect the custom-site flow without an administrator policy: confirm no custom host is listed and no origin grant is requested. Custom hosts require a managed policy listing (up to 20 hosts), and then an exact-origin grant via a user-clicked button in the Options page; this is not required for the core test.

Per-site paste review
Repeat on each supported site:
• https://chatgpt.com
• https://chat.openai.com
• https://claude.ai
• https://gemini.google.com

1. Open the site in Chrome. Confirm the toolbar icon reflects that the tab is a supported site.
2. Refresh the page after installing or reloading the extension.
3. Paste the synthetic sample into the chat composer.
4. Confirm detection starts and the local review overlay appears instead of silently inserting unchecked text.
5. Confirm detected spans are highlighted and you can accept or ignore spans. Accept at least one and ignore at least one where multiple spans are available. Confirm accepted spans are replaced with typed placeholders in the composer and ignored spans remain as synthetic text.
6. Cancel a paste and confirm the cancel path returns control without sending text.
7. If you use a free account to send a message, send only the synthetic sample and confirm where supported that placeholders in the response can be restored from the local map. Restored values must not be written into the message box or another typeable field. If you do not sign in, restoration in a response cannot be tested.
8. Open DevTools, Network tab, clear the log, and repeat paste/review. Confirm no request is initiated by the extension for detection, telemetry, analytics, feedback, or content upload. The chat site's own requests will still appear; filter by initiator or look for extension-originated requests. Confirm no extension request sends the synthetic sample.
9. Check the page console and the extension service worker console for new extension errors during paste, review, insertion, cancellation, and restoration.

Enterprise behavior checks
• Managed policy: if you test with managed policy, policy values are configuration and policy-controlled fields are locked in the UI. A policy can enable fail-closed behavior, custom hosts, company-secrets settings, and audit options. No prompts or responses are placed in policy.
• Custom sites: with a managed policy listing a custom host, open Options, click the per-origin grant button for that exact host, and reload the chat page. Confirm the grant prompt is for that exact origin, not a wildcard. Removing the host from policy deregisters its scripts on the next sync. You do not need this flow to verify the core extension.
• Native host: if a test host is installed separately, confirm host-backed settings become available only when the host is present. Without the host, confirm core paste review still works.
• SIEM export: off by default. It can only be enabled by managed policy plus an installed host and customer-configured endpoint. If not configured, confirm no SIEM network traffic occurs. If configured, confirm only metadata-only audit events are sent by the host; no prompts, responses, detected values, vault contents, or rule patterns.

Expected limitations
• Detection is assistive and can miss or misclassify content; it is not a compliance or DLP certification.
• The extension triggers on paste events and does not protect text typed directly into the chat input unless an administrator enables the optional typing-review policy setting (default off).
• File/image drops, uploads, dictation, autofill, and programmatic inserts are not covered.
• Custom hosts use a generic adapter and may degrade to fail-closed behavior if site markup changes.
• No clipboardRead or clipboardWrite permission is requested; clipboard text is seen only through user paste/copy events on supported sites. No activeTab permission and no required <all_urls> permission are requested.
```

---

## 5. Legal, provider, support and source links

### Provider identity — PASTE-READY

```
Legal publisher / provider for ai browser protect: Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria; contact: andreas.nahrgang@gmail.com

Chrome Web Store developer / publisher account: Andreas Nahrgang
```

### Dashboard URL fields — PASTE-READY

| Field | Value |
| --- | --- |
| Homepage / source or releases URL | `https://github.com/andreasnahrgang/ai-browser-protect` |
| Support URL | `https://ai-browser-protect.com/support.html` |
| Privacy policy URL | `https://ai-browser-protect.com/datenschutz.html` |
| Terms of use URL | `https://ai-browser-protect.com/terms.html` |
| Legal publisher / provider | `Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria; andreas.nahrgang@gmail.com` |
| Contact email | `andreas.nahrgang@gmail.com` |
| Chrome Web Store publisher account | `Andreas Nahrgang` |
| Upstream project (attribution only) | `https://github.com/dfki-dsa/pii-guardrail-browser-extension` |

Verification notes from the existing pack: the three `https://ai-browser-protect.com/` pages were verified HTTP 200 on 2026-12-30. The live website's GitHub links intentionally point to the profile `https://github.com/andreasnahrgang`; do not describe those website links as deep links to the repository. The CWS source/release URL above uses the renamed repository `https://github.com/andreasnahrgang/ai-browser-protect`.

DFKI is upstream attribution only and is not the Enterprise provider, publisher, sponsor, or endorser. Upstream DFKI links in the detailed description are attribution only and are not the Enterprise support or privacy URLs.

---

## 6. Screenshots and store assets

### Screenshot status — HUMAN / OPERATOR GATE

No screenshot is approved or fabricated by this pack. Required minimum before submission: at least three `1280×800` or `640×400` screenshots from the synthetic set. Capture on supported sites with synthetic prompts only; apply the redaction rules in `docs/release/screenshot-script.md`.

| Frame | Title | Status |
| --- | --- | --- |
| 01 | Extension active on ChatGPT | Captured 2026-12-30 from renamed Enterprise build (commit `c3e7950`); pending operator visual signoff |
| 02 | Review overlay with synthetic spans | Captured 2026-12-30 from renamed Enterprise build (commit `c3e7950`); pending operator visual signoff |
| 03 | Placeholder insertion | Captured 2026-12-30 from renamed Enterprise build (commit `c3e7950`); pending operator visual signoff |
| 04 | Review overlay on Claude | Pending throwaway Claude test account (`claude.ai/new` redirects logged-out Chromium to login/Cloudflare) |
| 05 | Review overlay on Gemini | Captured 2026-12-30 from renamed Enterprise build (commit `c3e7950`); pending operator visual signoff |
| 06 | Degraded / pattern-only mode | Captured 2026-12-30 from renamed Enterprise build (commit `c3e7950`); pending operator visual signoff |
| 07 | Popup — Local AI ready | Recaptured 2026-12-30 from renamed Enterprise build (commit `98492d2`); pending operator visual signoff |
| 08 | Popup — Local AI failed with retry | Captured 2026-12-30 from renamed Enterprise build (commit `c3e7950`); pending operator visual signoff |
| 09 | Options page — system compatibility | Recaptured 2026-12-30 from renamed Enterprise build (commit `98492d2`); pending operator visual signoff |
| 10 | Support links | Recaptured 2026-12-30 from renamed Enterprise build (commit `98492d2`); pending operator visual signoff |

Optional frames O1–O3 are skipped unless needed by the listing; do not fabricate them. Reject any frame that fails redaction or synthetic-data rules and recapture instead of editing the image.

### Store icon and promo asset mapping — HUMAN / ASSET GATE

New brand assets live under `website/public/assets/` (`ai-browser-protect-logo.png`, `ai-browser-protect-icon.png`). Legacy DFKI and pre-rename assets under `docs/assets/` must not be used for this listing without written permission. The Developer Dashboard does not theme uploaded images; use the dark-on-light brand assets on a light background.

| Store slot | Asset | Notes |
| --- | --- | --- |
| 128×128 store icon | `website/public/assets/ai-browser-protect-icon.png` (new shield only, 128×128) | Wordmark would be unreadable at this size; do not use a combined logo or the legacy `dist/assets/icons/icon128.png` here. |
| Small promo tile (440×280) | `website/public/assets/ai-browser-protect-logo.png` on a light background | Reuse only the plain `ai browser protect` product mark; do not use the "by DFKI" combined variant. Verify the asset matches the new brand before upload. |
| Large promo tile (920×680) and marquee (1400×560) | `website/public/assets/ai-browser-protect-logo.png` aligned left, product text/UI detail on the right | No DFKI/DSA marks unless written permission is recorded. |
| Screenshots (1280×800) | Product UI and synthetic review overlay; plain product mark allowed in the title/credits frame | No DFKI/DSA affiliation logos unless written permission is recorded. |

Do not use `logo-privacy-guardrail-by-dfki-*.png`, `dfki_Logo_digital_black.png`, or `dsa-logo.png` for this listing without written permission; keep DFKI attribution factual in the listing text. If written permission for marks is later recorded, keep the product mark and DFKI mark as separate marks, never visually merged, and never imply endorsement.

---

## 7. Account, DSA and submission gates — HUMAN / DASHBOARD ONLY

Operator-reported 2026-12-30: the Chrome Web Store one-time developer registration fee is paid and Publisher-ID `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692` is assigned. `docs/status/store-status.json` remains `unknown`; the following are still dashboard/legal-owner gates:

- [x] Pay the Chrome Web Store one-time developer registration fee (operator-reported paid 2026-12-30; Publisher-ID `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692`).
- [ ] Enable 2-step verification on the publisher account.
- [ ] Verify the publisher contact email and publisher name (`Andreas Nahrgang`).
- [x] Resolve source-repository visibility before submission: `https://github.com/andreasnahrgang/ai-browser-protect` was made **public** on 2026-12-30 with explicit owner approval, after a clean `npm run check:keys` secret scan and GitHub verification. A public repo is not mandatory for the Chrome Web Store, but it favors approval because reviewers can inspect the exact source and verify the open-source/no-remote-code claims. Open the repo in an incognito window before upload.
- [ ] Complete the DSA trader / non-trader declaration.
- [ ] Verify the publisher website URL in Google Search Console.
- [ ] Confirm the account has no blocking rejection/hold.
- [ ] Complete the private-browser verification of the live privacy, terms and support URLs.
- [ ] Inspect the built Enterprise ZIP `release/ai-browser-protect-enterprise-0.7.0.zip` (SHA-256 `006bd998e8e5caaf91f5cba4a230f80de119375dcd4ddb675dd54d5437586c3c`) and confirm its manifest, permissions, contents and checksum before upload.
- [ ] Confirm the final uploaded manifest name is `ai browser protect`, version `0.7.0`, with the Enterprise key and description matching the short description.
- [ ] Decide visibility: Public, Unlisted or Private. If a parallel beta/test listing is created, apply the CWS beta naming rule (`DEVELOPMENT BUILD`/`BETA` suffix and `THIS EXTENSION IS FOR BETA TESTING` description prefix as required by CWS).
- [ ] Paste all fields above into the dashboard, upload the final ZIP, review the preview, and click Submit.
- [ ] Update `docs/status/store-status.json` only after a real dashboard status exists.

The clean-tree Enterprise artifact is `release/ai-browser-protect-enterprise-0.7.0.zip` plus `.sha256` (SHA-256 `006bd998e8e5caaf91f5cba4a230f80de119375dcd4ddb675dd54d5437586c3c`, built from commit `c3e7950`). Verify the exact upload file and checksum in the dashboard before submitting. No artifact upload or dashboard submission is performed by this document.

---

## 8. Inconsistencies reconciled or flagged

1. **URL placeholders:** older review/reuse tables still said privacy/terms/support URLs were pending. Reconciled here and in the source docs to the live, HTTP-200 pages `https://ai-browser-protect.com/datenschutz.html`, `https://ai-browser-protect.com/terms.html`, and `https://ai-browser-protect.com/support.html` (verified 2026-12-30). The remaining operator check is to verify them in a private browser window and Search Console.
2. **Source repository URL:** CWS source/release links use `https://github.com/andreasnahrgang/ai-browser-protect`. The repository was made **public** on 2026-12-30 with explicit owner approval after a clean secret scan, making the listing's open-source/source-code claims verifiable. A public repo is not mandatory for the Chrome Web Store, but it strongly favors approval because reviewers can inspect the exact source and verify local-only/no-remote-code claims. The live website's GitHub links intentionally point to `https://github.com/andreasnahrgang` (profile); that website fact is not changed or misdescribed here. Recheck the repository URL in an incognito window before upload.
3. **Screenshot status:** Frames 01, 02, 03, 05, 06 and 08 in `screenshots/staging/` were captured on 2026-12-30 from the renamed Enterprise build (commit `c3e7950`) and OCR-checked for sidebar/account/IP redactions; frame 04 remains pending a throwaway Claude test account (logged-out `claude.ai/new` redirects to login/Cloudflare); frames 07, 09 and 10 were recaptured from commit `98492d2`; all nine frames await operator visual signoff.
4. **Permission justification copies:** `docs/release/chrome-web-store-listing.md` previously contained shorter/paraphrased permission justifications. The exact-text source is `permission-justifications/*.md`; the listing doc and this pack now use those exact texts.
5. **Privacy practices wording:** the data-category answers say "Not collected", while `privacy-practices/` warns not to make an unqualified "nothing leaves the device" claim. Reconciled by including the Enterprise host/SIEM disclosure note with the data-usage answers; do not omit that note in the dashboard.
6. **Manifest brand:** the built Enterprise ZIP `release/ai-browser-protect-enterprise-0.7.0.zip` (commit `c3e7950`) was inspected on 2026-12-30: `manifest.json` name is `ai browser protect`, version `0.7.0`, with the Enterprise key, description, permissions, CSP and zero dynamic-code/host-key files. The public `manifest.json` remains `Privacy Guardrail`; re-check the uploaded file's manifest before clicking Submit.
7. **Language:** the existing pack does not record a locale value; the listing copy is English and the English locale must be selected/confirmed in the dashboard.
8. **Public vs Enterprise distinction:** this registration is for the separate Enterprise listing `ai browser protect` (`0.7.0`, Enterprise key/ID `kbjpjdaankeccmhcpkcleimcmhlahhlk`). The public/upstream `Privacy Guardrail` build and the DFKI public listing remain separate. DFKI is credited factually as the upstream author under Apache-2.0 and is not claimed as publisher, sponsor, or endorser.
