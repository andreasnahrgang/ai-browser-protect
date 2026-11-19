# Company Secrets pack fixtures

Golden inputs for the pack contract and the signature verifier. Every fixture is
deliberately one of the six outcomes below; `npm run check:company-packs` asserts
the bucket, so a change to the reader that silently accepts a bad pack fails a
gate instead of a demo.

| File | Expected outcome |
|------|------------------|
| `legacy.json` | Accepted legacy pack, marked `unsigned-legacy` |
| `v2-signed.json` + `v2-signed.sig` | Accepted v2 pack, signature verified with `keys/fixture-1.pub` |
| `v2-unsigned.json` | Rejected: v2 packs require a signature |
| `tampered.json` | Rejected: contents do not match `v2-signed.sig` |
| `malformed.json` | Rejected: not valid JSON |
| `over-limit.json` | Rejected: 1,001 rules exceeds the 1,000-rule limit |

## Signature format

`*.sig` is the base64 encoding of the detached Ed25519 signature over the
**exact bytes** of the pack file, followed by a single newline. The public key is
PKIX PEM (`-----BEGIN PUBLIC KEY-----`). `keyId` is the file name without
`.pub`.

## Regenerating the fixture key

The fixture private key is deliberately **not** committed. It is a test key, not
a trust root. To regenerate the key and signature:

```bash
node - <<'NODE'
const fs = require('fs');
const { generateKeyPairSync, sign } = require('crypto');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
fs.writeFileSync('packs/fixtures/keys/fixture-1.pub',
  publicKey.export({ type: 'spki', format: 'pem' }));
fs.writeFileSync('packs/fixtures/v2-signed.sig',
  sign(null, fs.readFileSync('packs/fixtures/v2-signed.json'), privateKey).toString('base64') + '\n');
NODE
```

Regenerating the key invalidates the committed `.sig`; commit both together, and
never reuse this key outside the test suite.
