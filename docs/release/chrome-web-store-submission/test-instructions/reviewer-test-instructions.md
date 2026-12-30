Reviewer test instructions for Privacy Guardrail Enterprise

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
