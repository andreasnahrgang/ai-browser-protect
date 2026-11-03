# Chrome Permissions

Use this permission audit before public beta packaging and when preparing Chrome Web Store permission justifications.

## Static Check

Run:

```bash
npm run check:permissions
```

The check fails if the manifest adds unsupported host permissions, restores one of the retired `activeTab`/`tabs` permissions, or exposes extension resources outside the supported beta sites.

## Manifest Permissions

| Permission | Keep for beta | Justification |
|---|---:|---|
| `storage` | Yes | Stores user settings, local identity-vault mappings, feedback logs, allow/block lists, and local system compatibility state in Chrome extension storage. |
| `offscreen` | Yes | Runs local WASM/ONNX detection work in an offscreen extension document because Manifest V3 service workers cannot host the long-lived browser APIs needed for model inference. |
| `tabs` | No | Not needed — the extension reads only `tab.id` and `tab.url`, and `host_permissions` already expose `tab.url` for the curated chat origins. `isSupportedPageUrl` treats a missing URL as unsupported, so the toolbar icon and Local AI activity gate behave the same without the permission. Declaring it would expose the URL of every other tab and add a browsing-history install warning. |
| `nativeMessaging` | Yes | Talks to the locally deployed Privacy Guardrail native configuration host (`com.privacyguardrail.secrets`) so tenant-managed company-secret detection rules can be synced for enrolled machines. The feature is opt-in per tenant; the permission grants no data exchange without that host being installed locally. Carries no install-time warning. |
| `alarms` | Yes | Schedules the periodic company-secrets rule sync. The service worker also registers its alarm listener at startup, so without this permission the background service worker fails to evaluate at all. Carries no install-time warning. |
| `activeTab` | No | Not used — the extension does not perform temporary active-tab script injection or capture. |

## Host Permissions

The first public beta is limited to Chrome desktop stable and these chat sites:

- `https://chat.openai.com/*`
- `https://chatgpt.com/*`
- `https://claude.ai/*`
- `https://gemini.google.com/*`

Content scripts and web-accessible resources must use the same host list. Do not add generic/custom site support or `<all_urls>` for the first public beta.

## Web-Accessible Resources

The extension exposes only packaged runtime assets required by supported-site content scripts and local inference:

- `wasm/*.wasm`
- packaged NER model assets under `models/ner/**`
- packaged ONNX Runtime Web assets under `vendor/onnxruntime-web/*`

Extension documents are not web-accessible. In particular `offscreen/offscreen.html`
must stay off this list: a monitored page that could load it would run a second copy
of the detection listener outside the background's control.

These resources are scoped to the supported beta hosts, not all websites.
