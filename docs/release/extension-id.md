# Extension ID and signing key

| Field | Public build | Enterprise build |
|---|---|---|
| Extension name | `Privacy Guardrail` | `ai browser protect` |
| Extension ID | `gpjhocajjbfabmaamiabdnnmckfapbkl` | `kbjpjdaankeccmhcpkcleimcmhlahhlk` |
| Manifest field | `"key"` in `manifest.json` (base64 DER SubjectPublicKeyInfo) | `"key"` in `manifest.enterprise.json` (dedicated key; base64 DER SubjectPublicKeyInfo) |
| Key type | RSA 2048 | RSA 2048 |
| Policy namespace | `3rdparty.extensions.gpjhocajjbfabmaamiabdnnmckfapbkl` | `3rdparty.extensions.kbjpjdaankeccmhcpkcleimcmhlahhlk` |
| Native-host allowlist | Not allowlisted | `chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/` only |

The public build's private key is held in the macOS Keychain, service
`com.privacyguardrail.extension-key`, account `privacy-guardrail`. The
Enterprise build has its own dedicated key; the generated private PEM is
currently kept gitignored at `release/privacy-guardrail-enterprise-cws.pem`
with its public PEM at `release/privacy-guardrail-enterprise-cws.pub.pem` (the
latter's key is copied into `manifest.enterprise.json`). Move the private key
to the macOS Keychain or the organisation's secret manager before release.
It is never committed and never packaged. Confirm the custody location before
a release; this document does not embed secret material.

## Why the key is in the manifest

Chrome derives the extension ID from the public key in the manifest for
unpacked/local installs and self-hosted CRX. Without a `key`, an unpacked
extension gets an ID derived from its absolute path, so the ID changes across
machines and installations. Managed policy paths, the native-host allowlist,
and every pilot deployment embed the local ID, so it must be stable.

The Enterprise overlay supplies its own `key`, so the local Enterprise build
keeps `kbjpjdaankeccmhcpkcleimcmhlahhlk` regardless of the base public manifest
key. The Chrome Web Store rejects a manifest `key` field; the store upload uses
the CWS-safe archive without `key` and the store assigns its own item ID.

## Derivation

1. Decode the manifest `key` from base64 to DER.
2. SHA-256 over the DER bytes.
3. Take the first 16 bytes and map each nibble to `a`–`p`.

`scripts/extension-id.js` implements this and compares the public manifest
`key` with `gpjhocajjbfabmaamiabdnnmckfapbkl` and the Enterprise overlay `key`
with `kbjpjdaankeccmhcpkcleimcmhlahhlk`. `npm run check:extension-id` fails if
either manifest key or expected ID changes.

## Native messaging host allowlist

The local native messaging host is the fixed name
`com.privacyguardrail.secrets`. By default its manifest allowlists the
local/development Enterprise extension ID:

```json
"allowed_origins": ["chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/"]
```

The reference manifest in `native-messaging-host/` carries that local allowlist,
and the installers use the Enterprise ID as their default. A Chrome Web
Store-installed Enterprise copy has no manifest `key`, gets a store-assigned
item ID, and is not allowlisted until its origin is added: rerun `install.ps1`
with `-CwsExtensionId <CWS_ITEM_ID>` (or set `PG_CWS_EXTENSION_ID`), build the
MSI with `build-msi.ps1 -CwsExtensionId <CWS_ITEM_ID>`, or add
`chrome-extension://<CWS_ITEM_ID>/` to the installed
`com.privacyguardrail.secrets.json` and reinstall/repackage the host. Do not
allowlist the public ID for the Enterprise host, and do not share one host
manifest between both builds.

## Chrome Web Store implications

- The Chrome Web Store rejects a manifest `key` field (`Das Feld "key" ist im
  Manifest nicht zulässig.`). Upload only the CWS-safe archive built with
  `npm run package:cws:enterprise`:
  `release/ai-browser-protect-enterprise-<version>-cws.zip` plus `.sha256`. It
  removes `key` from `manifest.json` and leaves every other file byte-identical
  to the keyed release archive. Use
  `npm run package:dry-run:cws:enterprise` to inspect the contents first.
- The keyed archive from `npm run package:release:enterprise`
  (`release/ai-browser-protect-enterprise-<version>.zip` plus `.sha256`) stays
  for local/development installs and extension-ID checks; do not upload it to
  the Chrome Web Store.
- The Chrome Web Store assigns its own item ID to the uploaded listing, so the
  store item ID differs from the local key-derived Enterprise ID
  `kbjpjdaankeccmhcpkcleimcmhlahhlk` and from the public ID
  `gpjhocajjbfabmaamiabdnnmckfapbkl`. Policy paths, native-host allowlists and
  documentation that reference the deployed listing must use the store-assigned
  ID when it is known; local/development installs keep the key-derived IDs.
- Do not upload the Enterprise build to the public item or the upstream DFKI
  item (item ID `mcfmihbghefbeeaapopamagaalkbanmp`). The public listing keeps
  `gpjhocajjbfabmaamiabdnnmckfapbkl` for local builds.

## What the private key is for

- **Chrome Web Store:** updates are uploaded as ZIP files; the store signs the
  CRX. The private key is not needed for routine updates, but it must be kept to
  preserve the option of self-hosting with the same ID.
- **Self-hosted CRX:** the private key signs the CRX. Losing it means a new ID,
  which breaks every deployed policy path.

## Rules

- Never commit a private key or an exported `.pem`; keep private PEM files
  gitignored and out of every ZIP/CRX package.
- Never rotate a key casually: a new key means a new extension ID.
- Any change to `manifest.key` or the Enterprise overlay `key` must be treated
  as a breaking change and requires a coordinated policy migration.
- The public keys are safe to commit and are required in both builds; the
  Enterprise overlay keeps its own key rather than inheriting the public key.
