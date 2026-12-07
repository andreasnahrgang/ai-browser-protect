<!-- doc-face: evidence -->
# Policy distribution: managed storage for settings, signed bundles for rules, HTTPS optional

- **Status:** Accepted — 2026-11-26
- **Accepted with:** Managed storage for settings plus signed NMH bundles for company rules; HTTPS delivery stays off by default and needs an explicit tenant flag and DPIA. Deployment uses the 3rdparty.extensions.<id> namespace.
- **Date:** 2026-11-26
- **Feature:** A1, A5, B4, B7
- **Supersedes:** none

## Context

Enterprise administrators need to push settings (enabled, sensitivity, enforcement mode, allowed
sites) and company detection rules (regex patterns, entity types, replacements) to every installed
extension without user interaction.

Three channels are technically available:

1. **Chrome managed storage** (`chrome.storage.managed`) — read-only policy delivered by MDM
   (Intune, GPO, Jamf). Good for scalars and small objects. Chrome validates it against
   `storage.managed_schema`. Not designed for large or frequently changing rule sets.
2. **Native messaging host (NMH)** — a local process reads a file from a protected directory
   (`%ProgramData%\PrivacyGuardrail\`) and returns it over stdio. Works offline, supports large
   payloads, and can verify signatures before the extension sees the data.
3. **Signed HTTPS bundle** — the extension fetches a signed JSON bundle from a tenant endpoint.

The public product's core promise is that user content never leaves the machine. A periodic HTTPS
fetch would not send content, but it would report install existence, version, and timing to a
server.

## Decision (proposed)

- **Settings** are delivered through Chrome managed storage only. No network, no NMH dependency for
  scalar policy.
- **Company rules** are delivered as a signed bundle through the NMH by default. The NMH validates
  the signature, schema, size, and version before returning the bundle.
- **HTTPS delivery is optional and off by default.** It may be enabled per tenant for fleets without
  an NMH, but it must be a separate, explicit policy flag and must be reflected in the privacy
  boundary and DPIA.
- Every channel produces the same validated `RuleBundle` object; the loader does not care where it
  came from.

## Considered options

**Managed storage only.** Rejected: rule sets can exceed practical policy size, and MDM policy
updates are coarse. It also gives no signature verification independent of the MDM.

**NMH only.** Rejected: requires a native component on every platform, which blocks browser-only
pilots and macOS/Linux rollouts.

**HTTPS only.** Rejected as default: breaks the offline and "no network" guarantees, adds a server
that must be operated and audited, and makes air-gapped deployments impossible.

## Consequences

- The extension needs both `nativeMessaging` and a managed schema, and must degrade cleanly when
  either is missing.
- Rule bundles need a version, signature, key ID, expiry, and rollback counter.
- The privacy documentation must describe the optional HTTPS channel explicitly, including what
  metadata is transmitted.
- Air-gapped customers can use the NMH file channel without any network access.
