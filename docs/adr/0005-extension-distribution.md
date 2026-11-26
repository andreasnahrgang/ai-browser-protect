# Distribution: private Chrome Web Store as primary, self-hosted CRX for regulated fleets

- **Status:** Accepted — 2026-11-26
- **Accepted with:** Private Chrome Web Store first; self-hosted CRX only when a customer requires it. The extension key is generated before the first pilot and the private key is stored in the macOS Keychain until it moves to the organisation's secret manager.
- **Date:** 2026-11-26
- **Feature:** F3, F4, F5
- **Supersedes:** none

## Context

Enterprises need a controlled update channel, version pinning, and rollback. Chrome supports:

1. **Chrome Web Store (public or private/unlisted)** — Google hosts and signs the CRX, handles
   updates, and supports private distribution to a domain or trusted testers.
2. **Self-hosted CRX** with `update_url` in the manifest — the customer or vendor hosts the CRX and
   an update manifest; requires enterprise policy to allow the extension and a stable extension ID.

The current repository has neither: no `update_url`, no CRX signing, no release workflow.

## Decision (proposed)

- **Primary channel:** private Chrome Web Store listing for Chrome and Edge.
- **Secondary channel:** self-hosted CRX with `update_url` for air-gapped, regulated, or
  store-restricted fleets.
- Both channels ship the same build and the same extension `key`, so the extension ID is stable.
- Releases use rings: `canary` → `internal` → `pilot` → `ga`, with the ability to pin a ring to a
  version and roll back within one hour.

## Considered options

**Public store only.** Rejected: some customers forbid public listings and need offline installs.

**Self-hosted only.** Rejected: loses Google's signing and update infrastructure and increases
operational burden for every customer.

**Unpacked extension via MDM.** Rejected: no automatic updates, poor integrity guarantees, and
Chrome shows a developer-mode warning.

## Consequences

- The manifest needs a stable `key` and, for self-hosting, an `update_url`.
- A release pipeline must produce signed CRX3 files, SHA-256 checksums, and an update manifest.
- Rollback must be tested, including downgrade protection and policy compatibility.
- The store listing, privacy disclosures, and permission justifications must match the build.
