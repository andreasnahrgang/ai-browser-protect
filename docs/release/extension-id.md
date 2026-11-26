# Extension ID and signing key

| Field | Value |
|---|---|
| Extension ID | `gpjhocajjbfabmaamiabdnnmckfapbkl` |
| Manifest field | `"key"` in `manifest.json` (base64 DER SubjectPublicKeyInfo) |
| Key type | RSA 2048 |
| Private key custody | macOS Keychain, service `com.privacyguardrail.extension-key`, account `privacy-guardrail` |
| Policy namespace | `3rdparty.extensions.gpjhocajjbfabmaamiabdnnmckfapbkl` |

## Why the key is in the manifest

Chrome derives the extension ID from the public key in the manifest. Without a
`key`, an unpacked extension gets an ID derived from its absolute path, so the ID
changes across machines and installations. Managed policy paths, the Chrome Web
Store listing, and every pilot deployment embed the ID, so it must be stable.

## Derivation

1. Decode the manifest `key` from base64 to DER.
2. SHA-256 over the DER bytes.
3. Take the first 16 bytes and map each nibble to `a`–`p`.

`scripts/extension-id.js` implements this and compares the result with the
expected ID. `npm run check:extension-id` fails if the key changes.

## Private key

The private key is **not** in the repository. It is stored in the login Keychain
on the development machine. Move it to the organisation's secret manager before
the first pilot.

Export (Keychain may ask for permission):

```bash
security find-generic-password -s com.privacyguardrail.extension-key -w \
  | base64 -d > privacy-guardrail-extension-private.pem
```

Delete the exported file after importing it into the secret manager.

## What the private key is for

- **Chrome Web Store:** updates are uploaded as ZIP files; the store signs the
  CRX. The private key is not needed for routine updates, but it must be kept to
  preserve the option of self-hosting with the same ID.
- **Self-hosted CRX:** the private key signs the CRX. Losing it means a new ID,
  which breaks every deployed policy path.

## Rules

- Never commit the private key or an exported `.pem`.
- Never rotate the key casually: a new key means a new extension ID.
- Any change to `manifest.key` must be treated as a breaking change and requires
  a coordinated policy migration.
- The public key is safe to commit and is required in both the public and
  enterprise builds; the enterprise overlay inherits it.
