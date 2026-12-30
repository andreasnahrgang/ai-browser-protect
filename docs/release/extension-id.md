# Extension ID and signing key

| Field | Public build | Enterprise build |
|---|---|---|
| Extension name | `Privacy Guardrail` | `Privacy Guardrail Enterprise` |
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

Chrome derives the extension ID from the public key in the manifest. Without a
`key`, an unpacked extension gets an ID derived from its absolute path, so the ID
changes across machines and installations. Managed policy paths, the Chrome Web
Store listing, the native-host allowlist, and every pilot deployment embed the
ID, so it must be stable.

The Enterprise overlay supplies its own `key`, so the Enterprise build keeps
`kbjpjdaankeccmhcpkcleimcmhlahhlk` regardless of the base public manifest key.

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
`com.privacyguardrail.secrets`. Its manifest allowlists only the Enterprise
extension ID:

```json
"allowed_origins": ["chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/"]
```

The reference manifest in `native-messaging-host/` carries that Enterprise
allowlist, and the installers use the Enterprise ID as their default. Do not
allowlist the public ID for the Enterprise host, and do not share one host
manifest between both builds.

## Chrome Web Store implications

- Each Chrome Web Store item is tied to its signing key and extension ID. The
  Enterprise listing must use the dedicated Enterprise key and ID; the public
  listing keeps `gpjhocajjbfabmaamiabdnnmckfapbkl`.
- Do not upload two items with the same key. Do not upload the Enterprise build
  to the public item: its different key would create a new ID and break existing
  installs and policy paths.
- The upstream DFKI live listing (item ID `mcfmihbghefbeeaapopamagaalkbanmp`)
  is separate from this Enterprise item; do not upload over it.
- Upload the ZIP produced by `npm run package:release:enterprise`
  (`release/privacy-guardrail-enterprise-<version>.zip` plus `.sha256`) under
  the Enterprise item. Use `npm run package:dry-run:enterprise` to inspect the
  contents first.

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
