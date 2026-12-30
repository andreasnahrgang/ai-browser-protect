<!-- doc-face: internal -->
# Reviewer Test Guide

Notes for Chrome Web Store and Edge Add-ons reviewers for the **Enterprise** item (manifests name `ai browser protect`). Paste the short version into the dashboard "Test instructions" field or the Partner Center "Notes for certification" box.

## What the extension does

ai browser protect reviews text you paste into the four built-in chat sites (ChatGPT, Claude, Gemini) and highlights personal data and company-secret rules locally before you send it. Enterprise builds also accept managed policy, custom HTTPS chat hosts listed by an administrator, and a local metadata-only audit log. All detection runs in the browser; the extension itself transmits no prompts, responses, or detected entities anywhere and loads no remote code. Full policy: link to PRIVACY.md.

## Prerequisites

- Desktop Chrome or Edge, Chromium 111 or newer. No paid account or licence is required for this test path.
- No chat account, server, or native host is needed for the core browser-only path: local review, managed policy, local audit log, and the custom-site grant flow.
- The native messaging host is optional, installed separately by an administrator, and allowlisted only to the Enterprise extension origin (the store-assigned CWS item origin; legacy keyed local builds used the keyed origin). It enables signed company rule packs, signed policy bundles, OS-keystore vault unlock, the local fleet status snapshot, and metadata-only SIEM export (off by default). Without it those host-backed features are unavailable; the core extension still works.
- Local AI is optional: with more than 2 GB of browser memory it runs the packaged model; on smaller machines it falls back to pattern-only detection, which is expected behavior, not a defect.

## Test path without a chat account

1. Install the submitted ZIP and pin the toolbar icon.
2. Open https://chatgpt.com in a tab: the icon reflects that the tab is a supported site. DevTools shows the extension's content script without errors.
3. Open the options page. Use the local rule test console with this synthetic sample: `Contact Jane Doe, jane.doe@example.com, IBAN DE89 3704 0044 0532 0130 00.` Expected: name, email, and IBAN are detected as spans.
4. In the same tab, paste the sample into the chat composer (a login wall does not block the composer's paste handling on the supported sites). Expected: the review overlay appears with the detected spans marked, and you can accept or ignore each one. Accepted spans are replaced with typed placeholders.
5. Open DevTools, Network tab, and repeat steps 3-4. Expected: no request originates from the extension; nothing leaves the device.
6. Optional managed-policy check: deploy a Chrome managed-storage policy at `3rdparty.extensions.<ITEM_ID>`, where `<ITEM_ID>` is the Store-assigned item ID shown in the Chrome Web Store dashboard/URL (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm` if that draft is used; legacy keyed local builds used `kbjpjdaankeccmhcpkcleimcmhlahhlk`), with e.g. `enabled` or `companySecrets`. Reload `chrome://policy`; expected: `chrome.storage.managed.get(null)` returns the values and policy-controlled UI fields are locked. Policy stores configuration only, never user content.
7. Optional custom-site check: add one lowercase HTTPS hostname under `customSites` in managed policy. The options page shows that host with a grant button; clicking grants only that exact origin (Chrome requests one origin at a time, never a wildcard), and the extension registers its bundled content scripts only for that origin. Removing the host from policy deregisters it on the next sync. Custom hosts use the generic adapter, not site-specific support.
8. Optional native-host check: with the separately installed host, the Company rules pack card reports the pack id/version/count/signature state, and the local audit log stays metadata-only. SIEM export stays disabled unless an administrator configures it in the host-local SIEM config; when enabled it sends content-free audit metadata only to a customer-configured HTTPS endpoint using bearer token or mTLS. The host receives only rules/policy/config, metadata status, content-free audit metadata, and the 32-byte vault data key over the local pipe; never prompts, responses, detected values, vault contents, or rule patterns.

## What cannot be tested without an account

Sending a message and restoring placeholders in the AI response. The code path is covered by automated tests; no credentials are available for the shared test path. Host-backed features also need the separately installed native host and, for SIEM, a customer endpoint.

## Known non-issues

- Local AI may report unavailable (memory, WebGPU): pattern-only mode is the documented fallback.
- The public build declares neither `nativeMessaging` nor `scripting` nor optional host permissions; the Enterprise build declares them for managed-policy custom HTTPS hosts and the optional local host (`com.privacyguardrail.secrets`, allowlisted only to the Enterprise extension origin).
- Without the native host, signed company rule packs, signed policy bundles, OS-keystore vault unlock, fleet status, and SIEM export are unavailable; the extension keeps working with local settings and inline policy rules.
- Clipboard access works only on paste or copy events on the four built-in sites and, in Enterprise builds, on custom hosts the user granted (see PRIVACY.md §6).
- No account, paid licence, or server is needed for the core review path; synthetic data only.

## Contact

For sensitive reports: andreas.nahrgang@gmail.com. Public issues: https://github.com/andreasnahrgang/ai-browser-protect.
