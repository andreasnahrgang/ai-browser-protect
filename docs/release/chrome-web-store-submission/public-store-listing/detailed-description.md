Privacy Guardrail Enterprise — catch personal or company data before it reaches the AI

Privacy Guardrail Enterprise helps organizations review personal or sensitive data in text before it is pasted into a supported AI chat assistant. Detection and review run locally in the browser. The extension itself has no network egress for user content: prompts, responses, detected entities, vault contents, and company rule patterns are not uploaded by the extension.

Privacy Guardrail Enterprise builds on the open-source Privacy Guardrail project developed at the German Research Center for Artificial Intelligence (DFKI), Data Science and its Applications research department (upstream commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`). DFKI is credited as the upstream author under the Apache License 2.0. This Enterprise listing is separate from the DFKI public extension listing and does not claim DFKI publishing, sponsorship, or endorsement.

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

Privacy Guardrail runs a transformer NER model directly in your browser when Local AI is enabled, which is demanding. Please review these requirements before installing:

• Browser: Google Chrome desktop 111 or newer. Chrome desktop stable is the supported target; other Chromium browsers and mobile Chrome are not officially supported in this release.
• Recommended for Local AI: at least 16 GB of system RAM and a WebGPU-capable GPU for smooth, responsive detection.
• Minimum for Local AI: more than 2 GB of browser-reported memory. On systems with 2 GB or less, Local AI auto-disables and the extension falls back to pattern-only detection. Between 2 GB and 4 GB, Local AI stays on but a slowdown warning may appear.
• Without WebGPU: Local AI falls back to CPU/WASM execution — functional but noticeably slower.
• The default Local AI model is a compact q4f16 build that typically keeps the loaded extension runtime around 1 GB of RAM in local validation.
• Pattern-only mode (regex/checksum detection without the transformer) runs on any supported Chrome system, regardless of memory or GPU.
• Enterprise host-backed features require a customer-installed native messaging host and, for managed policy, Chrome enterprise policy deployment.

KNOWN LIMITATIONS — PLEASE READ

Privacy Guardrail Enterprise is an assistive tool, not a compliance or data loss prevention (DLP) product. It holds no ISO 27001, ISO 42001, EU AI Act, KRITIS/BSI, or other certification, and it is not a replacement for a network DLP, CASB, or proxy.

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

Privacy Guardrail Enterprise builds on the upstream Privacy Guardrail project by DFKI, commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`. The upstream project is licensed under the Apache License, Version 2.0. Its NOTICE file and supplementary Terms of Use (`TERMS.md`) contain attribution and additional terms; the DFKI name, DFKI logo, Privacy Guardrail name, and project logos are not licensed under Apache-2.0 except as required for reasonable and customary use in describing the origin of the work and reproducing the NOTICE file. Third-party software, runtime assets, model assets, fonts, and browser platform components remain under their own licenses as listed in THIRD_PARTY_NOTICES.md.

DFKI is an upstream attribution only. This Enterprise listing does not claim that DFKI publishes, sponsors, or endorses Privacy Guardrail Enterprise.

PROVIDER & LEGAL NOTICE

Legal publisher / provider for Privacy Guardrail Enterprise: Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria; contact: andreas.nahrgang@gmail.com

Chrome Web Store developer / publisher account: Andreas Nahrgang

• Enterprise privacy policy: https://ai-browser-protect.com/datenschutz.html
• Enterprise terms of use: https://ai-browser-protect.com/terms.html
• Enterprise support: https://ai-browser-protect.com/support.html
• Enterprise source code / releases: https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets
• Upstream Privacy Guardrail by DFKI (attribution only): https://github.com/dfki-dsa/pii-guardrail-browser-extension
• Upstream Privacy Guardrail privacy policy: https://github.com/dfki-dsa/pii-guardrail-browser-extension/blob/main/PRIVACY.md
• Upstream Privacy Guardrail legal notice / Impressum: https://github.com/dfki-dsa/pii-guardrail-browser-extension/blob/main/IMPRESSUM.md
• Upstream Privacy Guardrail terms of use: https://github.com/dfki-dsa/pii-guardrail-browser-extension/blob/main/TERMS.md
• DFKI public Chrome Web Store listing (upstream): https://chromewebstore.google.com/detail/mcfmihbghefbeeaapopamagaalkbanmp
