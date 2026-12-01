# Chrome Permissions

Use this permission audit before public beta packaging and when preparing Chrome Web Store permission justifications.

## Static Check

Run:

```bash
npm run check:permissions
```

The check fails if the manifest adds unsupported host permissions, restores the unused `activeTab` permission, or exposes extension resources outside the supported beta sites.

## Manifest Permissions

The extension ships in two variants:

- **Public build** (`npm run build:ext`) — `manifest.json`, no native messaging, no managed policy schema.
- **Enterprise build** (`npm run build:ext:enterprise`) — merges `manifest.enterprise.json` on top of `manifest.json`, adds native messaging and the managed policy schema.

| Permission | Variant | Justification |
|---|---|---|
| `storage` | Public + Enterprise | Stores user settings, local identity-vault mappings, feedback logs, allow/block lists, and local system compatibility state in Chrome extension storage. |
| `offscreen` | Public + Enterprise | Runs local WASM/ONNX detection work in an offscreen extension document because Manifest V3 service workers cannot host the long-lived browser APIs needed for model inference. |
| `tabs` | Public + Enterprise | Required for visible extension workflows: opening support/privacy/security/options pages, broadcasting settings changes to supported chat tabs, and updating the action icon based on the current supported-site tab. |
| `alarms` | Public + Enterprise | The service worker registers a periodic company-secrets sync alarm at top level. Without the permission Chrome throws while loading the worker, even when the feature is disabled. |
| `scripting` | Enterprise only | Registers the content scripts on managed-policy custom chat hosts after the user grants the origin. The public build must not declare it: it is a new permission against the reviewed store surface and the public build has no custom sites to register. |
| `optional_host_permissions` | Enterprise only | `https://*/*` lets a user grant the exact origins a managed policy lists as custom chat sites. The public build declares no optional host permissions and requests no broad host access. |
| `nativeMessaging` | Enterprise only | Reads company rules from the local native messaging host. The public build must not declare it: it triggers an extra Chrome Web Store review and has no host to talk to. |
| `activeTab` | Neither | Removed because the extension does not use temporary active-tab script injection or capture. |

`minimum_chrome_version` is `111` because the paste interceptor content script uses `"world": "MAIN"`.

A new permission is a release decision, not a side effect: decide first whether
it belongs in the public manifest or only in the enterprise overlay
(`manifest.enterprise.json`). `npm run check:permissions` fails if the public
build declares an enterprise-only permission or any optional host permissions.

## Managed Policy

The enterprise build declares `storage.managed_schema` and ships `schemas/managed-policy.json`. The schema documents the `companySecrets` configuration that administrators deploy through Intune or GPO; company rules themselves arrive through the native messaging host. `npm run check:permissions` verifies both variants, the schema file, and the `companySecrets` configuration fields. The existing file still uses the Intune policy template wrapper; issue #16 converts it to the plain Chrome JSON schema.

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
- `offscreen/offscreen.html`
- packaged NER model assets under `models/ner/**`
- packaged ONNX Runtime Web assets under `vendor/onnxruntime-web/*`

These resources are scoped to the supported beta hosts, not all websites.

## Extension ID

The manifest `key` fixes the extension ID to `gpjhocajjbfabmaamiabdnnmckfapbkl`, so policy paths and store listings stay stable across installs. The private key is kept outside the repository; see [extension-id.md](extension-id.md).
