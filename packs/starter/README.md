# Company Secrets starter pack

The reference pack for the v2 contract. It is deliberately generic: every rule
describes an identifier shape that many organizations use, and no rule contains
a customer name, tenant ID, project, or real credential.

## Delivery policy

- **Consumer install:** the Chrome extension does not bundle or activate the
  pack, so it stays **off by default** with no consumer toggle.
- **Managed install:** the native host delivers the pack as active policy. It is
  the Intune package's default `-RulesPath`.
- **Tenant packs:** organization-specific rules belong in a tenant pack and
  must never enter this repository.

## Rules

| Rule | Entity type | Matches | Severity |
|------|-------------|---------|----------|
| `project-code` | `PROJECT_CODE` | `PRJ-ALPHA-2026`, `PRJ-X1` | high |
| `ticket-id` | `TICKET_ID` | `INC-1045821`, `CHG-2048` | medium |
| `employee-id` | `INTERNAL_REF` | `EMP-004821` | high |
| `customer-ref` | `INTERNAL_REF` | `CUST-882134`, `CLIENT-100200300` | high |
| `contract-ref` | `INTERNAL_REF` | `CTR-2026-00418`, `PO-1045821` | medium |
| `supplier-code` | `INTERNAL_REF` | `SUP-10442`, `VEND-998877` | medium |
| `cost-center` | `INTERNAL_REF` | `CC-EU42`, `COST-DE01` | medium |
| `internal-host` | `INTERNAL_REF` | `jira.corp`, `wiki.internal` | medium |
| `private-network` | `INTERNAL_REF` | `10.20.4.18`, `192.168.1.10` | low |
| `credential-token` | `CUSTOM_SECRET` | AWS, GitHub, Slack, and `sk-` prefixes | high |

Every rule carries positive and negative examples. `cargo test` compiles all ten
patterns and asserts the examples; `npm run check:company-packs` validates the
pack structure and the ten-enabled-rule policy.

## Known false positives

- `project-code` matches any uppercase `PRJ-` token, including test data.
- `ticket-id` matches tracker identifiers in documentation and changelogs.
- `internal-host` matches `.local` mDNS names, which are not always sensitive.
- `private-network` matches documentation and example addresses such as
  `192.168.1.10`.
- `credential-token` matches placeholder keys that use a real prefix.

These are reasons the pack is opt-in for consumers and reviewed before a
managed deployment activates it. Rules are assistive: they reduce accidental
disclosure, and they do not guarantee that every secret is found.

## Compatibility

The pack targets extension `0.6.0` and schema version 2. A host that cannot
satisfy `minExtensionVersion` rejects the pack instead of partially applying it.
