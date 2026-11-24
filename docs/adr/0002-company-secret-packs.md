# Company Secrets are a signed, versioned pack — not a rules file

## Context

Company Secrets started as an enterprise add-on: a Go native-messaging host reads
`%ProgramData%\PrivacyGuardrail\company-secrets.json`, the extension submits the rules to the
Rust/WASM pipeline, and detections merge with personal-data findings in the same review overlay.
The plumbing works, and the deployment path (Intune Win32 app, Chrome/Edge registration) is
documented and tested.

What the feature lacks is a contract. The host returns a bare `{ "rules": [...] }` array. There is
no pack identity, no schema version, no publisher, no compatibility range, and no integrity check.
A pack is trusted because of where the file sits. That is enough for a demo and not enough for the
data the feature handles: project codes, ticket IDs, employee and customer references, contract
numbers, internal hosts, private ranges, and credential-like tokens are confidential even when
they are not personal data.

The repository's stated boundary decides what a fix may look like:

- Nothing leaves the device; there is no telemetry, upload, or remote inference (`README.md`,
  `PRIVACY.md`).
- The only approved runtime network primitive is the local-asset `HEAD` probe
  (`docs/release/privacy-boundary.md`).
- Permissions are `storage`, `offscreen`, `nativeMessaging`, `alarms`, with the four chat origins
  as the only host permissions (`docs/release/chrome-permissions.md`).
- Detection is assistive; false positives and false negatives are expected
  (`docs/user/detected-categories-and-limitations.md`).

A Company Secrets pack is therefore a **local artifact with a local trust chain**, not a service
subscription.

## Decision

Company Secrets becomes the second core concept of the extension, equal in architectural standing
to personal-data detection: Personal Data protects the individual, Company Secrets protects the
organization. Both feed the same local review overlay and the same privacy boundary.

The unit of configuration is a **Company Secrets Pack**.

1. **Pack schema v2.** A pack declares `schemaVersion: 2`, `packId`, `packVersion`, `publisher`,
   optional `tenantId`, `createdAt`, `minExtensionVersion`, `keyId`, and `rules`. Each rule keeps
   the v1 detection fields and may add `name`, `description`, `displayLabel`,
   `replacementTemplate`, `severity`, `context`, `allowlist`, and `examples`. Existing limits
   remain: 1,000 rules, 512 characters per pattern, 4 MiB pack file.
2. **Legacy packs stay readable.** A file in the current `{ "rules": [...] }` shape is normalized
   to a v1 pack and marked `unsigned-legacy` in status. It is accepted, not silently upgraded and
   not rewritten on disk.
3. **Detached Ed25519 signature over the exact pack bytes.** The signature is a sibling `.sig`
   file. The host verifies it against `trusted-keys/<keyId>.pub`. An unknown key, a revoked key, a
   bad signature, or a schema the host does not support fails closed: the host keeps the last
   known good pack and reports a structured error. A revoked pack clears the active rules.
4. **The administrator owns the trust root.** The installer ships one default DFKI public key and
   preserves keys an administrator adds. Rotation and revocation are documented, local, and do not
   require an extension release.
5. **A signed 10-rule starter pack ships with the repository and the Intune package.** It is the
   reference implementation of the contract: project code, ticket ID, employee ID, customer
   reference, contract/order reference, supplier code, cost centre, internal host, private network
   range, and credential-like token. It is **off by default in consumer installs** and active only
   when a managed host delivers it; the Chrome extension neither bundles nor activates it. No
   customer-specific rule may enter the public repository.
6. **Status is local and content-free.** `CompanySecretsStatus` records host reachability, source
   (`native`/`cache`/`none`), pack identity, signature state, active rule count, rejected rules
   (index, pattern, reason), last sync, last error, and cache age. It never records pasted text,
   prompts, responses, matched values, or user identifiers. The popup shows one line; the options
   page shows a read-only card. There is no telemetry and no fleet reporting.
7. **Detection semantics become first-class.** `replacementTemplate` is applied at insert time
   (captures expand in Rust; an empty template keeps the vault path), `displayLabel` reaches the
   overlay without creating a new Rust entity type, `context` and `allowlist` make generic patterns
   precise, `severity` orders review items without blocking, and a `RegexSet` prefilter with compile
   and size budgets keeps large packs within the detection budget. Company rules remain assistive:
   no blocking, no DLP enforcement, no compliance claim.
8. **Scope is Windows/Intune for this cycle.** macOS and Linux hosts are out of scope. No new
   permission, no new network primitive, and no new runtime dependency is introduced.
9. **The release is `0.6.0`.** Documentation, privacy policy, threat model, architecture, release
   guide, changelog, and test report are updated in the same cycle.

## Considered options

**Keep the bare rules file and add a checksum.** Rejected: a checksum detects accidental
corruption, not a deliberate local edit, and it gives an administrator no way to answer "is this
the pack I deployed?".

**Fetch packs from a remote service.** Rejected: it contradicts the stated boundary, would report
each install's existence and timing, and buys update speed the local deployment path already
provides through Intune.

**Build a marketplace, admin console, or partner certification program.** Rejected as out of
scope. The repository's aims describe a local, assistive tool, not a commercial platform. No
external partner, including d-fine, is part of this design, execution, or approval chain.

**Make every rule a separate signed file.** Rejected: it multiplies verification and deployment
failure modes for no gain. A pack is the unit an administrator versions, signs, installs, and
rolls back.

**Block pastes that match a company secret.** Rejected: it changes the product from assistive
review to enforcement, which the documented limitations explicitly do not promise.

**Remove `replacementTemplate` instead of implementing it.** Rejected: the field is already in the
v1 schema and the host file, and organization-defined replacement text is a core reason to define
a company rule at all. Carrying a dead field into a signed contract would make the contract
misleading.

**Ship a macOS/Linux host now.** Deferred: it widens the trust chain and the installer surface
before the Windows path has a pack contract. The native protocol stays platform-neutral so a later
host can implement it.

## Consequences

- Company Secrets gains a reproducible artifact: a pack can be authored, validated, signed,
  installed, inspected, and rolled back without an extension release.
- An administrator can distinguish "host missing", "pack invalid", "signature invalid", "rules
  rejected", and "working" from the UI, without DevTools and without telemetry.
- Legacy deployments keep working. The only irreversible change is that new v2 packs must be
  signed; the legacy reader remains until a future deprecation release.
- A tampered or revoked pack fails closed, so a local attacker cannot silently weaken detection.
- Pack files contain rule patterns that may themselves be confidential. They live under
  administrator-controlled ACLs, and status reports identities and counts rather than patterns
  where the UI does not need them.
- The starter pack sets a quality bar: every rule needs positive and negative examples and a
  false-positive review before release. A rule that cannot clear the bar is removed rather than
  tuned to one customer.
- The extension still cannot prove that detection is complete, and the documentation continues to
  say so.
