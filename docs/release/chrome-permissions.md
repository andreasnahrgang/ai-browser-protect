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

- **Public build** (`npm run build:ext`) — `manifest.json`, name `Privacy Guardrail`, extension ID `gpjhocajjbfabmaamiabdnnmckfapbkl`. Permissions: `storage`, `offscreen`, `tabs`, `alarms`; fixed host permissions for the four built-in chat sites. No native messaging, no `scripting`, no optional host permissions, and no managed policy schema.
- **Enterprise build** (`npm run build:ext:enterprise`) — merges `manifest.enterprise.json` on top of `manifest.json`, name `ai browser protect`, keyless (the overlay has no `key` and the build strips the inherited public key, so no key-derived Enterprise ID). Adds `nativeMessaging`, `scripting`, optional host permissions `https://*/*`, and the managed policy schema. A keyless Enterprise copy gets a browser path-derived unpacked ID or the store-assigned CWS item ID.

| Permission | Variant | Justification |
|---|---|---|
| `storage` | Public + Enterprise | Stores user settings, local identity-vault mappings, feedback logs, allow/block lists, local audit metadata, and local system compatibility state in Chrome extension storage. |
| `storage.managed_schema` | Enterprise only | Declares `schemas/managed-policy.json` so Chrome validates and delivers managed policy configuration (protection, sensitivity, allow/block lists, company rules, `customSites`, audit). Policy contains configuration, not user content. |
| `offscreen` | Public + Enterprise | Runs local WASM/ONNX detection work in an offscreen extension document because Manifest V3 service workers cannot host the long-lived browser APIs needed for model inference. |
| `tabs` | Public + Enterprise | Required for visible extension workflows: opening support/privacy/security/options pages, broadcasting settings changes to supported chat tabs, and updating the action icon based on the current supported-site tab. |
| `alarms` | Public + Enterprise | The service worker registers a periodic company-secrets sync alarm at top level. Without the permission Chrome throws while loading the worker, even when the feature is disabled. |
| `scripting` | Enterprise only | Registers the extension's two bundled content scripts on managed-policy custom HTTPS chat hosts after the user grants that exact origin. The public build must not declare it: it is a new permission against the reviewed store surface and the public build has no custom sites to register. |
| `optional_host_permissions` | Enterprise only | `https://*/*` is a declared capability only, never granted at install. Managed policy lists up to 20 custom lowercase hostnames; the user requests one exact origin at a time from the options page. The public build declares no optional host permissions and requests no broad host access. |
| `nativeMessaging` | Enterprise only | Talks to the fixed local host `com.privacyguardrail.secrets`, allowlisted only for the Enterprise extension origin (store-assigned CWS origin; legacy keyed local/development origin retained as default). The host supplies signed company rule/policy configuration, local metadata status, content-free audit metadata, and OS-keystore wrapping/unwrapping of the 32-byte vault data key. It never receives prompts, responses, detected values, vault contents, or rule patterns. The public build must not declare it: it triggers an extra Chrome Web Store review and has no host to talk to. |
| `host_permissions` | Public + Enterprise | Fixed access to the four built-in chat sites only: `chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com`. No `<all_urls>` and no `activeTab`. |
| `activeTab` | Neither | Removed because the extension does not use temporary active-tab script injection or capture. |

`minimum_chrome_version` is `111` because the paste interceptor content script uses `"world": "MAIN"`.

A new permission is a release decision, not a side effect: decide first whether
it belongs in the public manifest or only in the enterprise overlay
(`manifest.enterprise.json`). `npm run check:permissions` fails if the public
build declares an enterprise-only permission or any optional host permissions.

### Least privilege

- The public build requests only the four permissions it needs (`storage`, `offscreen`, `tabs`, `alarms`) plus the four built-in chat hosts.
- The Enterprise overlay adds permissions only for features the public build does not ship: managed policy schema, dynamic registration (`scripting`), optional exact-origin grants, and the local native host (`nativeMessaging`).
- `optional_host_permissions: ["https://*/*"]` does not grant wildcard access. Chrome requires a user click per exact origin, and the extension only registers scripts for policy-listed hosts the user granted.
- Clipboard permissions (`clipboardRead`, `clipboardWrite`) are absent in both builds; the extension only sees clipboard text through paste/copy events on supported sites.
- The extension loads no remote code and makes no network requests for prompts, responses, or detected entities. The native host is a separate local process; its only outbound paths are administrator-configured signed rule/policy HTTPS fetches and the optional metadata-only SIEM export (default off).

## Managed Policy

The Enterprise build declares `storage.managed_schema` and ships `schemas/managed-policy.json` as a plain Chrome JSON schema (there is no Intune policy wrapper in the file). `npm run check:permissions` verifies both variants, the schema file, and the `companySecrets` configuration fields. Administrators deploy policy through Chrome managed storage at `3rdparty.extensions.<extension-ID>` for the Enterprise build: the store-assigned CWS item ID for a store install (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm` if that draft is used), or the browser path-derived ID for an unpacked keyless build. The legacy keyed local/development ID `kbjpjdaankeccmhcpkcleimcmhlahhlk` is only used by older keyed builds. Company rules can arrive inline in managed policy or as signed packs through the native messaging host.

## Host Permissions

The four built-in chat hosts are fixed in both builds:

- `https://chat.openai.com/*`
- `https://chatgpt.com/*`
- `https://claude.ai/*`
- `https://gemini.google.com/*`

Content scripts and web-accessible resources use the same four-host list. The public build supports only these sites. The Enterprise build also lists up to 20 custom HTTPS hosts in managed policy (`customSites`, exact lowercase hostnames); each exact origin must be granted by the user in the options page, and custom hosts use the generic adapter without site-specific support. Both builds avoid `<all_urls>`, `activeTab`, and arbitrary website access.

## Web-Accessible Resources

The extension exposes only packaged runtime assets required by supported-site content scripts and local inference:

- `wasm/*.wasm`
- `offscreen/offscreen.html`
- packaged NER model assets under `models/ner/**`
- packaged ONNX Runtime Web assets under `vendor/onnxruntime-web/*`

These resources are scoped to the four built-in beta hosts, not all websites.

## Extension ID

The public manifest `key` fixes the public build's extension ID:

- Public build (`manifest.json`): `gpjhocajjbfabmaamiabdnnmckfapbkl`

The Enterprise manifest is keyless (`manifest.enterprise.json` has no `key`; the
build strips the inherited public key and rejects an overlay `key`), so the
Enterprise build has no key-derived ID. A keyless Enterprise copy gets a browser
path-derived unpacked ID or the store-assigned CWS item ID (existing draft
`ebpchenpepepljlgohbjljiiaddmhkbm`). `kbjpjdaankeccmhcpkcleimcmhlahhlk` is only
the legacy keyed local/development Enterprise ID retained in existing
native-host reference defaults/installer backward compatibility.

The Chrome Web Store rejects a manifest `key` field: every release ZIP is
keyless by construction (`scripts/package-release.js` strips `key` in every
archive and hard-fails on a packaged `key`). The current upload is
`release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip`.

The private key is kept outside the repository and never packaged; see [extension-id.md](extension-id.md).
