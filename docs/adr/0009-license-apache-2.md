<!-- doc-face: evidence -->
# Licensing: Apache-2.0 for the repository, commercial terms for the enterprise layer

- **Status:** Accepted — 2026-11-26
- **Accepted with:** Keep the repository under Apache-2.0; the public core stays open source, and
  the commercial enterprise layer may be offered under separate terms.
- **Date:** 2026-11-26
- **Feature:** I6, M1, M2
- **Supersedes:** [0008](0008-licensing.md)

## Context

ADR 0008 proposed an MIT-licensed public core with a commercial enterprise layer. The repository
has always shipped an Apache License 2.0 `LICENSE` and `NOTICE`, and the release documentation
already assumes Apache-2.0 redistribution duties. Relicensing to MIT would require the agreement
of every copyright holder and would remove the express patent grant that Apache-2.0 provides.
Keeping an MIT statement in the ADR while shipping Apache-2.0 is a contradiction that cannot reach
a customer or a paid pilot.

## Decision

- The repository is licensed under the **Apache License, Version 2.0**. `LICENSE` is the source of
  truth; `package.json` and the public documentation state `Apache-2.0`.
- The **public core** — detection, anonymization, overlay, site adapters, policy plumbing, vault,
  and local audit — remains open source under Apache-2.0.
- The **commercial enterprise layer** — customer-specific integrations, managed service wrappers,
  support, and any separately delivered enterprise-only modules — may be offered under separate
  commercial terms. It must live behind a clear build boundary so the public artifact remains
  Apache-2.0.
- Existing Apache-2.0 code is not relicensed retroactively.
- Apache-2.0 obligations stay in force: keep `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`, and
  generated third-party licence sidecars in release artifacts; preserve attribution; mark modified
  third-party files.

## Considered options

**Relicense the core to MIT.** Rejected: unnecessary legal work, requires all copyright holders,
and gives up the patent grant. Apache-2.0 is already enterprise-friendly.

**AGPL for the enterprise layer.** Rejected: many enterprises refuse AGPL and it complicates
embedding.

**Closed source entirely.** Rejected: removes the public trust and community position.

## Consequences

- ADR 0008 is superseded; its MIT statements are historical.
- A licence-boundary map is still required for the enterprise layer.
- Legal must still draft the EULA, DPA, SLA, support terms, and export-control classification for
  paid distribution.
- Contributors need a CLA or DCO before enterprise-only code lands.
- The release checklist must keep Apache-2.0 attribution and `NOTICE` duties.
