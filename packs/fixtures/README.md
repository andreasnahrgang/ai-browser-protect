# Company Secrets pack fixtures

Golden inputs for the pack contract and the signature verifier. Every fixture
belongs to exactly one accept or reject bucket, and `npm run check:company-packs`
asserts the bucket, so a change that silently accepts a bad pack fails a gate
instead of a demo.

| File | Bucket | Expected outcome |
|------|--------|------------------|
| `v2-signed.json` + `v2-signed.sig` | accept | Signature verifies with `keys/fixture-1.pub` and the pack `keyId` is that key's fingerprint |
| `v2-unsigned.json` | reject | `PACK_SIGNATURE_MISSING`: a v2 pack has no `.sig` |
| `tampered.json` | reject | `PACK_SIGNATURE_INVALID`: valid JSON, but the bytes changed after signing |
| `malformed.json` | reject | `PACK_MALFORMED`: not parseable JSON |
| `over-limit.json` | reject | `PACK_MALFORMED`: one pattern is 600 characters, over the 512 limit |
| `context-allowlist.json` + `context-allowlist.sig` | accept | The signed pack uses enforced `context`/`allowlist` and declares `minExtensionVersion` 0.6.0 |
| `bad-examples.json` | reject | `PACK_MALFORMED`: the rule's `examples` contradict its pattern |
| `legacy.json` | reject | `PACK_UNSUPPORTED`: the v1 `{ "rules": [...] }` shape has no pack metadata and cannot carry a key id |
| `keys/fixture-1.pub` | key | Test-only Ed25519 public key (PEM SPKI) for the signed fixture |

The rule-count limit (1,000) and the pack-size limit (4 MiB) are asserted as
unit tests instead of committing 1,001-rule or multi-megabyte files.

## Signature format

The `.sig` file is exactly what `scripts/company-secrets/sign-pack.js` writes:

```
PG-SIG-1 <keyId> <base64 Ed25519 signature>
```

`keyId` is the public key fingerprint — the first 16 bytes of SHA-256 over the
raw 32-byte Ed25519 key, lowercase hex — and the signature covers the exact
bytes of the pack file. `keys/fixture-1.pub` keeps a friendly file name because
it is a fixture, not a trust root; deployed keys are named `<fingerprint>.pub`.

## Regenerating the fixture key

The fixture private key is deliberately **not** committed. It is a test key,
not a trust root. To regenerate the pair and signature:

```bash
node - <<'NODE'
const fs = require('fs');
const { generateKeyPairSync, sign, createHash, createPublicKey } = require('crypto');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pem = publicKey.export({ type: 'spki', format: 'pem' });
const der = publicKey.export({ type: 'spki', format: 'der' });
const keyId = createHash('sha256').update(der.subarray(-32)).digest('hex').slice(0, 32);
const pack = JSON.parse(fs.readFileSync('packs/fixtures/v2-signed.json', 'utf8'));
pack.keyId = keyId;
const bytes = Buffer.from(`${JSON.stringify(pack, null, 2)}\n`);
fs.writeFileSync('packs/fixtures/v2-signed.json', bytes);
fs.writeFileSync('packs/fixtures/keys/fixture-1.pub', pem);
fs.writeFileSync(
  'packs/fixtures/v2-signed.sig',
  `PG-SIG-1 ${keyId} ${sign(null, bytes, privateKey).toString('base64')}\n`,
);
NODE
```

Regenerating the key invalidates every committed fixture that references it;
commit the pack, signature, public key, and the derived `tampered.json`,
`v2-unsigned.json`, and `unsupported-feature.json` (plus its signature) in the
same change. `context-allowlist.json` is the accept fixture with `context`
and `allowlist` on one rule, signed with the same key. Never reuse
this key outside the test suite.

## Cross-language contract goldens

`contract/` holds the host replies the extension test reads
(`tests/background/host-contract.test.ts`): the shipped starter pack, a tenant
pack, the legacy rules file, and a rejected pack. They are generated from the Go
side, so the host and the extension cannot drift apart unnoticed. The rejected
golden pins the stable `PACK_` code prefix the sync path parses. Regenerate from
the repository root:

```bash
go test ./native-messaging-host -run ContractGolden -update
```

A golden change is a contract change: review it like one.

## Cross-language reject matrix

`reject-cases.json` holds rules the extension rejects. Two tests read the same
bytes: the Go test
[`native-messaging-host/packs/reject_matrix_test.go`](../../native-messaging-host/packs/reject_matrix_test.go)
requires the host to reject every case, and
[`tests/shared/reject-matrix.test.ts`](../../tests/shared/reject-matrix.test.ts)
requires the extension to. The invariant is one-directional: the host may be
stricter, but it must never serve a rule the extension would drop without a
`PACK_` code.

Add a case when a new rule field or check lands. The file carries rules only,
not a pack: the schema gate has its own tests in
`tests/scripts/check-company-packs.test.js`.

Known gap, not in the matrix: the host accepts Go/RE2 named groups
(`(?P<name>...)`), while the extension's JavaScript syntax check rejects them.
The Rust matcher supports the form, so the extension is the stricter side. The
matrix will not close that until the syntax check has a single owner.
