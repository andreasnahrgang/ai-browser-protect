<!-- doc-face: evidence -->
# Licensing: keep the public core open, sell the enterprise layer under a commercial licence

> **Superseded by [ADR 0009](0009-license-apache-2.md).** The repository remains under
> Apache-2.0. This record is kept for history; its MIT statements are not the current licence.

- **Status:** Superseded by [ADR 0009](0009-license-apache-2.md) — 2026-11-26
- **Accepted with:** MIT core plus commercial enterprise layer; superseded because the repository ships Apache-2.0.
- **Date:** 2026-11-26
- **Feature:** I6, M1, M2
- **Supersedes:** none

## Context

The repository is MIT-licensed. Enterprise customers typically require an EULA, support terms, a
DPA, security commitments, and clarity about what is open source and what is commercial.

MIT allows anyone to fork and redistribute the code, including a competitor. It also provides no
warranty or support obligation.

## Decision (proposed)

- Keep the **public core** under MIT: detection, anonymization, overlay, site adapters.
- Put the **enterprise layer** (managed policy, company rules, NMH, audit/SIEM, admin tooling) under
  a commercial enterprise licence with an EULA, support tiers, and a DPA.
- Publish a clear boundary document that lists which files and features are MIT and which are
  commercial.
- Do not relicense existing MIT code retroactively; new enterprise-only code starts under the
  commercial terms.

## Considered options

**Stay MIT for everything and sell support only.** Viable and simplest, but weakens pricing power
and lets competitors resell the enterprise features.

**Copyleft (AGPL) for the enterprise layer.** Rejected for now: many enterprises refuse AGPL, and it
complicates embedding in customer environments.

**Closed source entirely.** Rejected: destroys the public trust and community position that the
project currently relies on.

## Consequences

- The repository needs a licence boundary map and per-directory licence headers.
- Legal must draft the EULA, DPA, SLA, and export-control classification.
- The build must be able to produce a public artifact without enterprise-only code.
- Contributors need a CLA or DCO before enterprise code lands.
