# Privacy Boundary Verification

Run this check before release validation and before creating the official Chrome package:

```bash
npm run check:privacy-boundary
```

The check is CI-safe and does not require prepared model assets. It verifies that the extension source does not add telemetry, analytics, crash-reporting dependencies, or runtime network primitives that could upload user content.

## What Is Checked

- Runtime source under `src/` is scanned for `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource`, remote `importScripts`, and remote script tags.
- `package.json` dependencies are scanned for common analytics, telemetry, and crash-reporting packages.
- Transformers.js runtime configuration is checked so remote model loading stays disabled and packaged extension assets remain the model/runtime source.

## Approved Runtime Network Primitive

The only approved runtime network primitive is the `fetch(url, { method: 'HEAD' })` probe in `src/offscreen/ner/assets.ts`.

That probe is limited to local extension asset existence checks. The NER provider builds the checked URLs with `chrome.runtime.getURL(...)`, and Transformers.js is configured with:

- `allowRemoteModels = false`
- `allowLocalModels = true`
- `localModelPath = chrome.runtime.getURL(...)`
- browser, filesystem, and WASM caches disabled

If a future change needs another network primitive, document the user-visible reason, prove that it cannot upload clipboard text, prompts, responses, detected entities, identity vault data, feedback logs, or model input, and extend the static check with a narrow allowlist entry.

## Enterprise Build Boundary

The extension source check covers both builds because the Enterprise overlay (`manifest.enterprise.json`) changes permissions and policy surface, not the detection or storage code:

- **Permissions.** Public build: `storage`, `offscreen`, `tabs`, `alarms` and fixed host access to the four built-in chat sites (`chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com`). Enterprise build adds `nativeMessaging`, `scripting`, optional host permissions `https://*/*`, and the managed policy schema `schemas/managed-policy.json`.
- **Custom HTTPS sites.** Enterprise administrators can list up to 20 custom lowercase hostnames in managed policy (`customSites`). Chrome grants no wildcard: each exact origin needs a user click in the options page, and only then does the background register the bundled content scripts for that origin. Custom hosts use the generic adapter and add no site-specific support. Removing a host from policy deregisters it.
- **No extension network egress.** Neither build sends prompts, responses, detected entities, or model input over the network. The extension loads no remote code; clipboard permissions are absent. The four built-in hosts are unchanged from the public build.
- **Managed policy.** Chrome managed storage delivers configuration only (protection, sensitivity, allow/block lists, rules, `customSites`, audit settings). Policy is not user content.
- **Native messaging host.** The fixed local host `com.privacyguardrail.secrets` is allowlisted only to the Enterprise extension ID. Payloads are rules/policy/config, metadata status, content-free audit metadata, and a 32-byte vault data key over the local pipe; never prompts, responses, detected values, vault contents, or rule patterns.
- **Signed rules and policy.** The host fetches signed JSON rule/policy bundles over HTTPS with Ed25519 verification. Production builds embed the trusted key and reject unsigned rules.
- **Local audit.** On by default; content-free metadata only (event type, counts, setting names, rule IDs, fixed reason/error codes, timestamps, HMAC-pseudonymized actor/device identifiers). It never records prompt text, responses, original PII, synthetic values, or rule patterns.
- **Optional SIEM export.** Default off, performed by the separately installed host to a customer-configured HTTPS endpoint with bearer token or mTLS, metadata only, never to DFKI. On first enable, forwarding starts at the current audit head.

The native messaging host is outside this extension-source check. It has two optional network paths: fetching a signed rule bundle and its detached signature from two administrator-configured HTTPS URLs, and, when enabled, forwarding metadata-only audit events to one administrator-configured SIEM endpoint. Neither request carries prompts, responses, original PII, vault data, or rule patterns. See `docs/security/rule-distribution.md`, `docs/security/audit-log.md`, and `docs/security/siem-pilot.md`.

## Local Data Boundary

The extension stores settings, placeholder maps, identity vault records, allow/block lists, system compatibility state, local audit metadata, and feedback records in Chrome extension local storage or in local runtime memory. The extension does not include telemetry, analytics, automatic remote feedback collection, automatic crash-report upload, or remote inference. Enterprise components add only local IPC, local configuration, content-free local audit metadata, and the optional customer-configured SIEM export described above.

User content and local feedback logs are not used for training by this project unless a user separately creates and contributes a sanitized sample outside the extension.

## Store Disclosure Mapping

The Chrome Web Store "Privacy practices" answers and the Edge Add-ons privacy page must stay consistent with `PRIVACY.md` and with the code. When any of the three changes, update all three. Current mapping:

| Store disclosure | Code reality | Where `PRIVACY.md` states it |
| --- | --- | --- |
| Personally identifiable information | Detected locally; never transmitted | §5, §9 |
| Health information | Processed locally only if pasted | §10 |
| Financial and payment information | Card numbers and IBANs detected locally; never transmitted | §5, §9 |
| Authentication information | Flagged locally only | §5 |
| Personal communications | Pasted prompt text processed locally; sent only when the user sends it in the chat UI | §5, §7 |
| Location | Detected locally as text; never transmitted | §5 |
| Web history | Not accessed; `tabs` reads the active tab URL only for the toolbar icon state | §5 |
| User activity | Not collected; local audit metadata stays local unless an administrator enables host-side SIEM export | §5 |
| Website content | Read on the four built-in sites and, in Enterprise builds, on custom HTTPS hosts the user granted for local review only | §6, §7 |

The Limited Use statement required by the Chrome Web Store is repeated verbatim in `PRIVACY.md` (§5) and on the project website (`website/public/index.html`); `npm run check:docs` fails if either copy is missing.
