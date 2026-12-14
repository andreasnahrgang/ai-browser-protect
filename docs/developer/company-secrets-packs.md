<!-- doc-face: external -->
# Company Secrets pack lifecycle

A Company Secrets pack is a local, signed artifact. The host verifies it against
an administrator-owned trust root before the extension sees a single rule. This
page covers authoring, signing, verifying, custody, rotation, and the
line-ending trap that breaks signatures.

The contract is [ADR 0010](../adr/0010-company-secret-packs.md). The JSON schema
is [`packs/schema/company-secrets.schema.json`](../../packs/schema/company-secrets.schema.json).
The trust-root contract is
[`native-messaging-host/trusted-keys/README.md`](../../native-messaging-host/trusted-keys/README.md).

## Files

| Path | Purpose |
|---|---|
| `packs/schema/company-secrets.schema.json` | Pack contract, draft 2020-12 |
| `packs/starter/company-secrets.json` + `.sig` | Reference 10-rule pack and its signature |
| `native-messaging-host/trusted-keys/` | Public keys and optional `revoked.json` |
| `scripts/company-secrets/sign-pack.js` | Signing CLI, Node builtins only |
| `scripts/checks/check-company-packs.js` | CI gate and single structural validator |
| `packs/fixtures/` | Accept/reject fixtures for the gate |
| `examples/company-secrets/` | Inline baseline concept examples: 10/20 rule sets, synthetic corpus, README; not a signed pack |

## Authoring

1. Start from `packs/starter/company-secrets.json` or an existing tenant pack.
   Organization-specific identifiers belong in a tenant pack and must not enter
   this repository.
2. Keep every rule within the contract: `id`, `name`, `pattern`, `entityType`,
   `replacementTemplate`, `priority`, and `enabled`, plus optional
   `description`, `severity`, and `examples`. `replacementTemplate` is required:
   the extension rejects a rule without one. It is validated and carried
   through to the matcher, but the text actually inserted in the paste is
   label-based today — see
   [company rule bundles](../security/company-rule-bundles.md).
   `displayLabel` is rendered in the review overlay and the rule test
   console; display only — the inserted replacement stays label-based. `context` and `allowlist` are **enforced**: `context` narrows a rule to
   matches with at least one keyword within `window` characters
   (case-insensitive; 1..32 keywords of 1..64 characters, window 1..2000),
   and `allowlist` suppresses a match whose exact text is listed (up to 100
   entries of 1..256 characters). A pack that uses either must declare
   `minExtensionVersion` 0.6.0 or newer — the gate rejects it otherwise, so
   an older extension refuses the pack instead of applying it without
   narrowing. `severity` drives review enforcement: high-severity
   company matches are preselected and cannot be deselected in the review
   overlay, and managed policy can extend the lock to medium
   (`companySecrets.enforceSeverity`). Matching is unaffected, and
   "paste original" remains the explicit way out.
   Unknown fields are rejected so a typo cannot be silently ignored.
3. Entity types are `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`, and
   `CUSTOM_SECRET`.
4. Limits: 1,000 rules per pack, 512 characters per pattern, 4 MiB per pack file.
   `priority` is 100–200, matching the host's accepted range. The canonical
   limits table for both the pack contract and the managed-bundle path is
   [regex safety](../security/regex-safety.md).
5. Rule ids are unique within the pack. The host applies the same field checks
   at load time and refuses the pack with `PACK_MALFORMED`, so a rule cannot
   pass the gate and then silently disappear. The authoritative regex engine is
   Rust; a pattern that only compiles in JavaScript is not shippable.
6. Validate before signing:

   ```sh
   npm run check:company-packs
   ```

   The gate validates the schema, the starter pack, the fixtures, the limits,
   and the signatures. Once the pack is outside `packs/starter`, the same
   functions are available through
   `require('./scripts/checks/check-company-packs')`.

## Baseline concept rules

The baseline concept rules are managed-policy inline examples, not part of this
pack contract. They live under `examples/company-secrets/`
(`concepts-core10.rules.json`, `concepts-extended20.rules.json`, `corpus.json`)
and are selected with `companySecrets.baseline` (`none` | `core10` |
`extended20`, default `core10`). The filter applies only to rule ids with the
reserved `cs-` prefix; the starter pack's identifier rules and customer rules
without that prefix are unaffected.

There is no signed concept pack yet. A signed variant needs release
engineering's offline signing key, a pack version bump, and a CI gate
decision. The existing starter pack stays at exactly 10 identifier rules and
its gate enforcement is unchanged. Open points are tracked in
[the baseline review](../release/company-secrets-baseline-review.md).

`npm run check:company-concepts` evaluates both concept files against the
corpus: every rule needs a matching positive and a non-matching negative
example, and a clean sentence that triggers a rule or a leak sentence that
misses its expected rule fails the gate.

## Signing

The signing key is Ed25519. Generate a pair with Node's built-in crypto (no
dependency) in the trusted signing environment:

```js
const { generateKeyPairSync } = require('node:crypto');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
// Export the private key as PKCS#8 PEM, the public key as SPKI PEM.
```

The key id is not a name you choose. It is the fingerprint of the public key:

```
sha256(raw 32-byte Ed25519 public key)[0..16] as lowercase hex   // 32 chars
```

The raw key is the last 32 bytes of the DER SubjectPublicKeyInfo; the signer
computes this for you. Sign the exact pack bytes with:

```sh
node scripts/company-secrets/sign-pack.js \
  packs/starter/company-secrets.json \
  /secure/path/operator-key.pem
```

The tool rewrites the pack's `keyId` to the key fingerprint **before** signing
(the key id is inside the signed bytes), writes the pack as two-space JSON plus
a trailing newline, and writes a sibling `.sig` file:

```
PG-SIG-1 <fingerprint> <base64 Ed25519 signature>
```

That is the same format the Go host parses in
`native-messaging-host/rules/signature.go`. Do not hand-edit either file
afterwards: re-serializing the pack changes its bytes and every signature check
fails.

### Signature file naming

The signer writes the signature next to the pack, under the name the host
looks for: `company-secrets.json` becomes `company-secrets.json.sig`. Do not
rename it — the host opens `<packPath>.sig`, so a signature under any other
name is not found.

## Verifying

```sh
node scripts/checks/check-company-packs.js
```

The gate prints one line per check and exits non-zero on the first failure. It
verifies:

- the starter pack against the schema and the documented limits;
- `packs/starter/company-secrets.json.sig` over the exact pack bytes with the key
  installed as `native-messaging-host/trusted-keys/<keyId>.pub`;
- `packs/fixtures/v2-signed.sig` with `packs/fixtures/keys/fixture-1.pub`;
- that the tampered fixture does not verify;
- that the unsigned, legacy, malformed, over-limit, and bad-examples
  fixtures land in their documented reject buckets (`PACK_SIGNATURE_MISSING`,
  `PACK_UNSUPPORTED`, `PACK_MALFORMED`, `PACK_MALFORMED`, `PACK_MALFORMED`);
- that the context-allowlist fixture is accepted, and that a feature pack
  below the `minExtensionVersion` floor is rejected;
- that every rule's `examples` agree with its pattern: positives match,
  negatives do not;
- that each pack `keyId` equals the fingerprint of the verifying key;
- that `revoked.json` is well-formed.

Unit tests cover the validator and the tamper path:

```sh
npx jest --config jest.config.js tests/scripts/check-company-packs.test.js
```

## Key custody

- The starter pack's private key is **not** in the repository. Release
  engineering holds it on an offline signing workstation; the same key should
  move into an HSM before a production signing service exists. Only the public
  half ships, as `trusted-keys/<fingerprint>.pub`.
- Fixture keys are test-only. The fixture private key is generated, used, and
  discarded; it must never be reused as a trust root.
- Tenant signing keys belong to the tenant, not to this repository. They are
  generated in the tenant's trusted environment, stored off endpoints, and
  never committed.
- The trust root on an endpoint contains public keys only. A private key on an
  endpoint lets any local user mint an accepted pack.

## Rotation

1. Generate the new pair in the trusted environment.
2. Install `<new-fingerprint>.pub` in the endpoint trust root (or add it to the
   packaged `trusted-keys/` so the installer distributes it).
3. Re-sign packs with the new key. The signer writes the new fingerprint into
   each pack's `keyId`.
4. Keep the old public key while any installed pack still uses it.
5. Remove the old key, or add its id to `revoked.json` first and remove it after
   the packs are retired.

## Revocation

`revoked.json` sits beside the public keys:

```json
{ "keyIds": ["<old-fingerprint>"], "packIds": ["tenant-pack-v1"] }
```

- A missing file means nothing is revoked.
- A malformed file fails closed; it is not ignored.
- A revoked key id or pack id is reported as `PACK_REVOKED`. The host must not
  fall back to the last known good pack for a revoked pack.
- The list is administrator-owned. The installer seeds the packaged default only
  when no local list exists.

## Line endings and `.gitattributes`

Signatures cover bytes, not JSON. A Git checkout on Windows with the default
`core.autocrlf=true` converts LF to CRLF, so the file on disk differs from the
file that was signed and **every** signature check fails. The repository's
[`.gitattributes`](../../.gitattributes) marks the affected paths:

```
packs/** -text
*.sig -text
```

`-text` disables line-ending conversion for packs and signatures. Any new
directory that holds signed bytes must get the same treatment. The signer emits
LF on every platform; do not open and save a pack in an editor that rewrites
line endings.
