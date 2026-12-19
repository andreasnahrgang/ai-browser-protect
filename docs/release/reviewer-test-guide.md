<!-- doc-face: internal -->
# Reviewer Test Guide

Notes for Chrome Web Store and Edge Add-ons reviewers. Paste the short version into the dashboard "Test instructions" field or the Partner Center "Notes for certification" box.

## What the extension does

Privacy Guardrail reviews text you paste into supported chat sites (ChatGPT, Claude, Gemini) and highlights personal data locally before you send it. All detection runs in the browser; the extension transmits no user content anywhere. Full policy: link to PRIVACY.md.

## Prerequisites

- Desktop Chrome or Edge, Chromium 111 or newer. No account, server, or native host is needed.
- Local AI is optional: with more than 2 GB of browser memory it runs the packaged model; on smaller machines it falls back to pattern-only detection, which is expected behavior, not a defect.

## Test path without a chat account

1. Install the submitted ZIP and pin the toolbar icon.
2. Open https://chatgpt.com in a tab: the icon reflects that the tab is a supported site. DevTools shows the extension's content script without errors.
3. Open the options page. Use the local rule test console with this synthetic sample: `Contact Jane Doe, jane.doe@example.com, IBAN DE89 3704 0044 0532 0130 00.` Expected: name, email, and IBAN are detected as spans.
4. In the same tab, paste the sample into the chat composer (a login wall does not block the composer's paste handling on the supported sites). Expected: the review overlay appears with the detected spans marked, and you can accept or ignore each one. Accepted spans are replaced with typed placeholders.
5. Open DevTools, Network tab, and repeat steps 3-4. Expected: no request originates from the extension; nothing leaves the device.

## What cannot be tested without an account

Sending a message and restoring placeholders in the AI response. The code path is covered by automated tests; no credentials are available for the shared test path.

## Known non-issues

- Local AI may report unavailable (memory, WebGPU): pattern-only mode is the documented fallback.
- Enterprise features (native host, managed policy, SIEM) are inert in this build: the public manifest declares neither `nativeMessaging` nor `scripting`.
- Clipboard access works only on paste or copy events on the four supported sites (see PRIVACY.md §6).

## Contact

For sensitive reports: pii@dfki.de. Public issues: the project's GitHub repository.
