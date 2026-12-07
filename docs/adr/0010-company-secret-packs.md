<!-- doc-face: evidence -->
# Company Secrets packs: signed tenant artifacts with a file-based trust root

- **Status:** Accepted — 2026-11-27 (amended 2026-12-02: points 11–13)
- **Date:** 2026-11-27
- **Supersedes:** none
- **Related:** [ADR 0002](0002-policy-distribution.md) (Policy distribution)

## Context

Company Secrets lets an organization define its own regex rules for identifiers
that are confidential without being personal data: project codes, ticket ids,
employee and customer references, contract numbers, cost centres, asset tags,
and licence keys. The extension runs those rules locally and merges the findings
with personal-data detections in the same review overlay.

Today the native host reads a bare `{ "rules": [...] }` file from
`%ProgramData%\PrivacyGuardrail\company-secrets.json` and trusts it because of
where it sits. That shape has no pack identity, no schema version, no publisher,
no compatibility range, and no integrity check. The host's development mode
accepts unsigned rules by default, so an accidental edit or a deliberate local
change is indistinguishable from the deployed policy.

A tenant needs a distributable artifact it can version, sign, inspect, install,
and roll back without an extension release. The artifact must work offline and
must not add a network path: the documented product boundary keeps user content
and install metadata on the device.

## Decision

A **Company Secrets pack** is the unit an administrator authors, signs,
deploys, and retires. It is a single JSON file plus a detached signature file.

1. **Schema v2.** A pack declares `schemaVersion: 2`, `packId`, `packVersion`,
   `publisher`, optional `tenantId`, `createdAt`, `minExtensionVersion`, `keyId`,
   and `rules`. Each rule has `id`, `name`, `pattern`, `entityType`,
   `replacementTemplate`, `priority`, and `enabled`, and may add
   `description`, `severity`, and `examples`. `replacementTemplate` is required
   because the extension rejects a rule without one, and an empty replacement
   would delete the match instead of anonymising it. `displayLabel` is accepted
   but this build does not render it. `context` and `allowlist` are reserved: a
   pack that sets either is rejected with `PACK_FEATURE_UNSUPPORTED` rather
   than applied with the field ignored. The schema is
   [`packs/schema/company-secrets.schema.json`](../../packs/schema/company-secrets.schema.json).
2. **The trust root is the file under
   `%ProgramData%\PrivacyGuardrail\trusted-keys\`.** It is the primary and only
   path by which a pack becomes trusted. One Ed25519 public key per file, PEM
   SubjectPublicKeyInfo, named `<keyId>.pub`. RSA and EC keys are rejected. A
   missing trust root means no pack can be accepted as signed.
3. **The key id is the fingerprint of the public key.** `keyId` is the first 16
   bytes of SHA-256 over the raw 32-byte Ed25519 public key, lowercase hex,
   exactly 32 characters (`rules.KeyID` in
   `native-messaging-host/rules/signature.go`). It is self-authenticating: the
   verifier derives it from the key bytes instead of accepting a free-form name
   chosen by the pack author.
4. **The signature is Ed25519 over the exact pack bytes.** The detached `.sig`
   file is:

   ```
   PG-SIG-1 <keyId> <base64 signature>
   ```

   This is the host's existing detached-signature format
   (`rules.SignatureHeader`, `rules.ParseSignature`,
   `rules.FormatSignature`). Signing is byte-exact: re-serializing, reformatting,
   or line-ending-normalizing the pack invalidates the signature. That is
   intentional; `.gitattributes` marks packs and signatures `-text` so a Windows
   checkout cannot silently rewrite them.
5. **Revocation lists key ids and pack ids.** `revoked.json` sits beside the
   public keys. A missing file means nothing is revoked; a malformed file fails
   closed. Revoking a key stops new packs from that key; revoking a pack id stops
   that pack even when its signature is valid. The list is administrator-owned
   and local, like the trust root.
6. **The pack cannot declare its own trust.** The pack contains a `keyId` only
   as a selector for a key that must already exist in the trust root; it cannot
   carry the key, name a URL, or turn off verification. The verifier opens the
   key file named by `keyId`, checks that the key's fingerprint equals the id,
   and verifies the exact pack bytes.
7. **Failures are explicit and fail closed.**

   | Condition | Error code |
   |---|---|
   | v2 pack has no `.sig` | `PACK_SIGNATURE_MISSING` |
   | Bad header/base64, key id mismatch, or signature does not match the bytes | `PACK_SIGNATURE_INVALID` |
   | `keyId` has no trusted key | `PACK_KEY_UNKNOWN` |
   | `keyId` or `packId` is in `revoked.json` | `PACK_REVOKED` |
   | `schemaVersion` is not 2, or the file is the legacy v1 shape | `PACK_UNSUPPORTED` |
   | A rule sets reserved `context` or `allowlist` | `PACK_FEATURE_UNSUPPORTED` |
   | Unreadable JSON, schema violation, rule count or pattern or file size over limit | `PACK_MALFORMED` |

   The host reports the code and refuses to serve the pack instead of quietly
   falling back to an unsigned file; a revoked pack is rejected the same way.
   Nothing is silently ignored.
8. **Limits are part of the contract and are enforced in CI.** At most 1,000
   rules, at most 512 characters per pattern, at most 4 MiB per pack file. The
   checker also verifies the schema, the starter pack, the fixture buckets, and
   that every `keyId` equals the fingerprint of the key that verifies it.
9. **The legacy v1 shape is rejected by the pack contract.** A file with only
   `{ "rules": [...] }` has no pack metadata and no key id, so it cannot be
   verified. It is reported as `PACK_UNSUPPORTED`, not upgraded in place. The
   host's separate legacy rules path remains readable until it is retired in its
   own change; the two paths must not be conflated.
10. **ADR numbering.** This record is 0010. ADR-0002 in this repository already
    means "Policy distribution", so the company-pack decision cannot reuse that
    number even though earlier drafts of this work arrived from a repository
    where 0002 had a different meaning.

11. **The managed HTTPS rules channel is retained, off by default.** The
    rejected option above was HTTPS as the distribution path for packs and
    keys. The shipped code keeps one narrower channel:
    `CompanySecretsConfig.rulesUrl` + `rulesSignatureUrl`, set only through
    managed policy and fetched by the native host (`FETCH_RULES`), which
    verifies the detached signature on the device before the extension sees a
    rule. It is disabled unless a tenant sets both URLs, so the default
    deployment stays file-only. A tenant that enables it accepts that its
    rules endpoint learns fetch timing from enrolled endpoints. Keys and packs
    never travel over that channel, and the trust root stays local.

12. **Context and allowlist are enforced as of extension 0.6.0; the
    reservation is lifted.** A rule may set `context` (1..32 keywords of
    1..64 characters, `window` 1..2000 characters, keyword match
    case-insensitive) or `allowlist` (up to 100 entries of 1..256 characters,
    exact match). The matcher narrows and suppresses accordingly. The pack
    gate requires a pack that uses either field to declare
    `minExtensionVersion` 0.6.0 or newer, so an older extension refuses the
    pack through the version gate instead of applying it without narrowing.
    `PACK_FEATURE_UNSUPPORTED` is retired from the live path; hosts older
    than this change may still report it, and the extension surfaces such
    codes generically.

13. **Severity drives review enforcement; displayLabel is rendered.** A
    company-rule span carries its rule's `severity` and `displayLabel`
    to the review overlay. Since 0.6.0, high-severity matches are preselected
    and cannot be deselected, retyped, or dismissed there; managed policy
    (`companySecrets.enforceSeverity`, default `high`) can extend the
    lock to medium. Matching is unchanged — severity still never selects or
    ranks rules — and "paste original" remains the explicit escape.
    `displayLabel` is display only; the inserted replacement remains
    label-based.

## Considered options

**Keep the reference branch's scheme: bare base64 signature and a free-form key
name inside the pack.** Rejected: this repository's host already parses
`PG-SIG-1 <keyId> <base64>` and derives key ids from public keys. A free-form
name is not self-authenticating, can be renamed in a pack, and would require a
second verifier path. The artifact must match the verifier that ships.

**Embed the trusted keys in the host binary.** Rejected: the current build does
this through linker flags, so every key rotation requires rebuilding and
redeploying the host. A file-based trust root lets an administrator add or
retire a key locally, which is the stated ownership model.

**Fetch packs or keys from an HTTPS endpoint.** Rejected: it reports install
existence and timing to a server, contradicting the privacy boundary, and buys
update speed the local deployment path already provides through Intune.

**One signed file per rule.** Rejected: it multiplies the number of signatures,
partial-install states, and failure modes for no benefit. A pack is the unit an
administrator versions and rolls back.

**Checksum instead of a signature.** Rejected: a checksum detects accidental
corruption, not a deliberate local edit, and cannot answer "is this the pack I
deployed?".

## Consequences

- A tenant pack becomes reproducible: author, validate, sign, install, inspect,
  and roll back without an extension release.
- Signing keys stay off endpoints. The starter key's private half is not in the
  repository, and fixture keys are test-only and discarded after signing.
- Rotation and revocation are local file operations owned by the administrator;
  there is no remote revocation channel, so a stale `revoked.json` is a
  deployment risk the operator must manage.
- Pack contents are not secret from local users who can read the program-data
  directory, but ACLs limit writes to administrators. Pack patterns themselves
  can be confidential, so status reporting carries identities and counts rather
  than pattern text.
- CI now fails on an unsigned starter pack, a wrong fingerprint, a tampered
  fixture, or a limit violation, which keeps the contract honest between
  releases.
- The `.sig` naming convention must be aligned with the host's
  `<rulesPath>.sig` lookup at install time; this is recorded as open wiring in
  the deployment doc rather than hidden.
