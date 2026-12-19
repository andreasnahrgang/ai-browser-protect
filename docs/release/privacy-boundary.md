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

The native messaging host is outside this extension-source check. It has two optional network paths: fetching a signed rule bundle and its detached signature from two administrator-configured HTTPS URLs, and, when managed policy enables it, forwarding metadata-only audit events to one administrator-configured SIEM webhook (ADR 0007 stage 2a). Neither request carries prompts, responses, original PII, vault data, or rule patterns. See `docs/security/rule-distribution.md` and `docs/security/audit-log.md`.

## Local Data Boundary

The extension stores settings, placeholder maps, identity vault records, allow/block lists, system compatibility state, and feedback records in Chrome extension local storage or in local runtime memory. The public beta does not include telemetry, analytics, automatic remote feedback collection, automatic crash-report upload, or remote inference.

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
| User activity | Not collected | §5 |
| Website content | Read on the four supported sites for local review only | §6, §7 |

The Limited Use statement required by the Chrome Web Store is repeated verbatim in `PRIVACY.md` (§5) and on the project website (`website/public/index.html`); `npm run check:docs` fails if either copy is missing.
