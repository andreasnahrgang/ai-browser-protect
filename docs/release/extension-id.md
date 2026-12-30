# Extension ID and signing key

| Field | Public build | Enterprise build |
|---|---|---|
| Extension name | `Privacy Guardrail` | `ai browser protect` |
| Extension ID | `gpjhocajjbfabmaamiabdnnmckfapbkl` (derived from the manifest `key`) | No key-derived ID. Keyless build: a browser path-derived ID for unpacked/local loads, or the store-assigned Chrome Web Store item ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm` if that draft is used). Legacy keyed local/development builds used `kbjpjdaankeccmhcpkcleimcmhlahhlk`. |
| Manifest field | `"key"` in `manifest.json` (base64 DER SubjectPublicKeyInfo) | No `"key"`. `manifest.enterprise.json` has no `key`; `scripts/build-manifest.js` strips any inherited public `key` from the effective Enterprise manifest and rejects an overlay `key`. |
| Key type | RSA 2048 | None (no manifest key) |
| Policy namespace | `3rdparty.extensions.gpjhocajjbfabmaamiabdnnmckfapbkl` | `3rdparty.extensions.<extension-ID>`: the store-assigned CWS item ID for a store install (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm` if that draft is used), or the browser path-derived ID for an unpacked keyless build. Legacy keyed local/development builds used `3rdparty.extensions.kbjpjdaankeccmhcpkcleimcmhlahhlk`. |
| Native-host allowlist | Not allowlisted | CWS-assigned origin `chrome-extension://<CWS_ITEM_ID>/` once configured (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm` if used); the reference manifest/installers retain the legacy keyed local/development origin `chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/` as their default for backward compatibility. |

The public build's private key is held in the macOS Keychain, service
`com.privacyguardrail.extension-key`, account `privacy-guardrail`. A legacy
Enterprise signing key was generated earlier for keyed local/development
builds; its private PEM is kept gitignored at
`release/privacy-guardrail-enterprise-cws.pem` with its public PEM at
`release/privacy-guardrail-enterprise-cws.pub.pem`. That key is no longer in
`manifest.enterprise.json` and does not derive the current Enterprise
extension ID. It is never committed and never packaged. Confirm custody or
disposal of the legacy key before a release; this document does not embed
secret material.

## Why the public manifest keeps a key

Chrome derives the extension ID from the public key in the manifest for
unpacked/local installs and self-hosted CRX. Without a `key`, an unpacked
extension gets an ID derived from its absolute path, so the ID changes across
machines and installations. The public build's managed paths and references
rely on its stable key-derived ID `gpjhocajjbfabmaamiabdnnmckfapbkl`.

The Enterprise overlay is deliberately keyless. The Chrome Web Store rejects a
manifest `key` field, and an Enterprise listing must be upload-safe. A newly
built Enterprise extension is therefore keyless and gets either a browser
path-derived unpacked ID or the store-assigned CWS item ID. `kbjpjdaankeccmhcpkcleimcmhlahhlk`
is only the legacy keyed local/development ID, retained in existing native-host
reference defaults and installer behavior for backward compatibility.

## Derivation

1. Decode the manifest `key` from base64 to DER.
2. SHA-256 over the DER bytes.
3. Take the first 16 bytes and map each nibble to `a`–`p`.

`scripts/extension-id.js` implements this for the public manifest `key`,
verifies it maps to `gpjhocajjbfabmaamiabdnnmckfapbkl`, and asserts that the
effective Enterprise manifest has **no** `key`. `npm run check:extension-id`
fails if the public key/ID changes or if the Enterprise manifest contains a
`key`. Expected output:

```text
manifest.json extension ID: gpjhocajjbfabmaamiabdnnmckfapbkl
manifest.enterprise.json has no "key" (CWS assigns the extension ID).
```

## Native messaging host allowlist

The local native messaging host is the fixed name
`com.privacyguardrail.secrets`. Its reference manifest retains the legacy
keyed local/development Enterprise extension origin:

```json
"allowed_origins": ["chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/"]
```

The reference manifest in `native-messaging-host/` carries that legacy default,
and the installers use the same value as their default. A Chrome Web
Store-installed Enterprise copy is keyless, gets a store-assigned item ID, and
is not allowlisted until its origin is added: rerun `install.ps1` with
`-CwsExtensionId <CWS_ITEM_ID>` (or set `PG_CWS_EXTENSION_ID`), build the MSI
with `build-msi.ps1 -CwsExtensionId <CWS_ITEM_ID>`, or add
`chrome-extension://<CWS_ITEM_ID>/` to the installed
`com.privacyguardrail.secrets.json` and reinstall/repackage the host. An
unpacked keyless build likewise needs its path-derived origin added if
host-backed features are wanted. Do not allowlist the public ID for the
Enterprise host, and do not share one host manifest between both builds.

## Chrome Web Store implications

- The Chrome Web Store rejects a manifest `key` field (`Das Feld "key" ist im
  Manifest nicht zulässig.`). Every release ZIP is keyless by construction:
  `scripts/package-release.js` strips `key` from `manifest.json` in both the
  default and `--cws` archives and hard-fails if any packaged manifest still
  contains `key`. `package:release:enterprise` and `package:cws:enterprise` both
  produce upload-safe keyless archives.
- The current single-file upload folder is
  `release/STORE_UPLOAD_ONLY/`: `AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip`
  (SHA-256
  `939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`,
  409,498,800 B, 267 entries, manifest without `key`), its `.sha256` and
  `README.txt`. Upload only that file. The old rejected keyed ZIP is quarantined
  moved out of `release/` to a local backup.
- The Chrome Web Store assigns the uploaded listing its own item ID. An
  existing draft item ID is `ebpchenpepepljlgohbjljiiaddmhkbm` (store-assigned
  draft, not key-derived); a duplicate `hbfkppohmfengbidhkcmeehgacighcja` still
  has to be deleted. Policy paths, native-host allowlists and documentation that
  reference the deployed listing must use the store-assigned ID when it is
  known; an unpacked keyless build uses its path-derived ID.
- Do not upload the Enterprise build to the public item or the upstream DFKI
  item (item ID `mcfmihbghefbeeaapopamagaalkbanmp`). The public listing keeps
  `gpjhocajjbfabmaamiabdnnmckfapbkl` for local builds.

## What the private key is for

- **Chrome Web Store:** updates are uploaded as ZIP files; the store signs the
  CRX. A manifest key is neither needed nor allowed for upload, but a key can be
  kept to preserve the option of self-hosting with a stable ID.
- **Self-hosted CRX:** the private key signs the CRX. Losing it means a new ID
  for that self-hosted path.

## Rules

- Never commit a private key or an exported `.pem`; keep private PEM files
  gitignored and out of every ZIP/CRX package.
- Never rotate the public key casually: a new key means a new public extension
  ID.
- Any change to the public `manifest.key` must be treated as a breaking change
  and requires a coordinated policy migration.
- The public key is safe to commit and is required in the public build; the
  Enterprise overlay must stay keyless and never inherit the public key.
