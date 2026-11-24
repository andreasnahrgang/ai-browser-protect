# Company Secrets pack lifecycle

A Company Secrets pack is a local, signed artifact. The host verifies it against
an administrator-owned trust root before the extension sees a single rule. This
page covers authoring, signing, custody, rotation, revocation, and the boundary
between what the installer does and what an administrator controls.

The contract itself is in [ADR-0002](../adr/0002-company-secret-packs.md); the
JSON schema is [`packs/schema/company-secrets.schema.json`](../../packs/schema/company-secrets.schema.json).

## Authoring

1. Start from `packs/starter/company-secrets.json` or a tenant pack.
2. Keep the pack generic where it will be published. Organization-specific
   identifiers belong in a tenant pack and must not enter this repository.
3. Validate structurally:

   ```sh
   npm run check:company-packs
   npm test -- tests/shared/company-secrets
   ```

4. The authoritative regex engine is Rust. `cargo test` compiles the starter
   pack and runs its positive and negative examples. A rule that only compiles
   in JavaScript is not shippable.

Each rule carries an `id`, `name`, `pattern`, `entityType`, `priority`,
`enabled`, and optionally `description`, `displayLabel`,
`replacementTemplate`, `severity`, `context`, `allowlist`, and `examples`.
Ids are unique within a pack. Unknown fields are rejected so a typo cannot be
silently ignored.

## Detection semantics

Company rules run in the Rust pipeline and keep the highest precedence among
non-structured detections. Structured PII (email, phone, card, IBAN, SSN, IP,
date) and manual user decisions still outrank them; NER guesses do not.

- **`replacementTemplate`** is applied when a match is inserted. The Rust
  engine expands numbered and named captures (`${1}`, `$name`) before the span
  reaches the extension. Use braces when a capture is followed by a digit or
  underscore: `${1}_${2}`. An empty template keeps the normal vault
  placeholder/synthetic path, and templated spans are not written to the
  vault because a fixed label is not an identity.
- **`displayLabel`** is shown beside the matched text in the review overlay.
  It never adds a Rust entity type; the entity stays one of `PROJECT_CODE`,
  `TICKET_ID`, `INTERNAL_REF`, or `CUSTOM_SECRET`.
- **`context`** gates a rule to matches with one of its `keywords` within
  `window` characters on either side (case-insensitive). A keyword inside the
  match counts.
- **`allowlist`** suppresses exact match values for that rule only. Another
  rule matching the same text is unaffected.
- **`severity`** (`high`/`medium`/`low`) orders review items. It never
  approves, blocks, or hides a detection.
- **Compile budgets** bound the damage a pathological pack can do: 1 MiB of
  compiled regex per pattern and 64 KiB of total pattern text per update.
  Over-budget rules are rejected with `compile budget exceeded`, alongside
  `invalid regex` and `unsupported entity type`.

A `RegexSet` prefilter decides which patterns occur in the text before any
capture loop runs, so 1,000 rules on 100 KB stay within the recorded budget
(see `TEST_REPORT.md`). Detection results are unchanged by the prefilter.

## Signing

Generate an Ed25519 key pair with Node's built-in crypto (no dependency):

```js
const { generateKeyPairSync } = require('node:crypto');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
// Export the private key as PKCS#8 PEM and the public key as SPKI PEM.
```

Keep the private key in release custody, never in the repository and never on
an endpoint. Sign the exact pack bytes:

```sh
node scripts/company-secrets/sign-pack.js \
  packs/starter/company-secrets.json \
  /secure/path/privacy-guardrail-default.pem \
  --key-id privacy-guardrail-default
```

The script writes a sibling `.sig` file containing the base64 detached
signature and one trailing newline. Signing is byte-exact: reformatting the
pack invalidates the signature, and that is intentional. The pack's `keyId`
must match the filename of the public key under `trusted-keys/`.

The repository ships `trusted-keys/privacy-guardrail-default.pub` and the
starter pack's `.sig`. The default private key is held outside the repository;
regenerating the default pair requires re-signing the starter pack and shipping
the new public key.

## Custody

- The trust root is local: `%ProgramData%\PrivacyGuardrail\trusted-keys\`.
- `install.ps1` validates the Ed25519 SPKI shape, installs packaged keys, and
  preserves keys already present. It never deletes administrator-added keys.
- The extension never fetches a key or a pack over the network. Native
  messaging is the only transport, and the host reads local files.
- No telemetry is emitted about pack contents, match counts, or failures.

## Rotation

1. Generate a new pair in the trusted environment.
2. Add `<new-keyId>.pub` to the endpoint (or to the packaged `trusted-keys/`).
3. Sign new packs with the new key and update their `keyId`.
4. Keep the old public key until every pack signed with it is retired.
5. Remove the old public key only after that, or revoke it first.

## Revocation

`revoked.json` sits beside the public keys:

```json
{ "keyIds": ["retired-key"], "packIds": ["tenant-pack-v1"] }
```

- A missing file is valid and means nothing is revoked.
- A malformed file fails closed; it is not ignored.
- A revoked key or pack clears the active rules on the next sync and purges the
  cache. Other pack failures keep the last known good set.
- The list is administrator-owned. The installer copies the packaged default
  only when no local list exists.

## What the administrator controls

| Control | Owner |
|---|---|
| Pack contents, ids, patterns, priorities | Administrator / tenant author |
| Which packs are installed | Administrator |
| Public keys in the trust root | Administrator; installer seeds defaults |
| Revocation list | Administrator |
| Pack signing private key | Release custody, off-endpoint |
| Sync interval, cache fallback | Extension settings |
| Starter-pack activation | Administrator, through the native host |

The extension reports state through a content-free status record and the native
host's `GET_STATUS` reply: pack identity, signature state, active rule count,
last modified, and a structured error code. It never reports matched text,
prompts, responses, or user identifiers.

## Deployment

The Windows/Intune package, ACL model, versioned pack directories, rollback,
detection rule, and lifecycle test procedure are documented in
[`docs/release/company-secrets-deployment.md`](../release/company-secrets-deployment.md).
