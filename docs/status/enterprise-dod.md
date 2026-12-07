<!-- doc-face: evidence -->
# Enterprise Definition of Done

Every enterprise feature issue must satisfy the global criteria below before it can be closed.
Phase exit criteria are additional gates; a phase is not complete until all of its issues meet the
global DoD and the phase gate is evidenced.

## 1. Global Definition of Done

| # | Criterion | Evidence required |
|---|---|---|
| 1 | Code implements the described behaviour | Linked commit / PR |
| 2 | Unit tests cover the happy path and the failure path | Test file and CI run |
| 3 | Integration or E2E test covers the user-visible flow | Test file and CI run |
| 4 | No new permission, network destination, or data field without review | Permission audit + privacy boundary diff |
| 5 | Error states are explicit; no silent fail-open | Test for the failure path |
| 6 | Policy interaction is defined (managed, locked, default) | Test with managed policy fixture |
| 7 | Rollback or kill-switch exists for the behaviour | Documented and tested |
| 8 | Logs and audit events contain no prompt/response content or original PII | Redaction test |
| 9 | Documentation is updated (admin, user, or reference) | Doc link in the PR |
| 10 | Changelog entry exists | `CHANGELOG.md` diff |
| 11 | Performance budget is respected | Benchmark or budget check |
| 12 | Accessibility and i18n are considered for UI changes | WCAG checklist / strings externalised |
| 13 | Feature flag or policy gate allows staged rollout | Flag name and default documented |
| 14 | Issue is updated with the evidence links | Issue comment |

## 2. Phase exit criteria

| Phase | Exit gate |
|---|---|
| 0 | Clean baseline commit, baseline report, claim matrix, threat model v2 reviewed, ADRs 0002-0008 recorded, this DoD published |
| 1 | P0-01 to P0-05 and P0-07/P0-08 done; managed policy and company rules work end-to-end; NMH signed; CI green on every PR |
| 2 | Signed policy and rule bundles, admin CLI, kill-switch, rollback, status UI; no unsigned bundle accepted |
| 3 | Hash-chained audit verified, SIEM spool survives an outage, support bundle redacted, retention enforced |
| 4 | Enforcement modes work and are policy-locked; bypass matrix tested; exact origin matching; browser/OS matrix green |
| 5 | Vault encrypted with migration; retention/DSAR tested; privacy boundary and DPIA updated |
| 6 | Signed installers on Windows and macOS; MDM templates; ring rollout and rollback under one hour; air-gap bundle |
| 7 | Coverage gates, benchmark gates, security scans, fuzzing, and accessibility audit are all in CI |
| 8 | AI Act classification, DPIA/TOMs/DPA, NIS2/BSI mapping, SBOM, security whitepaper, EULA |
| 9 | Admin guide, policy/rule reference, deployment runbooks, ops runbooks, support SLA |
| 10 | Pilot success criteria met, pen-test remediated and retested, GA/LTS release published |

## 3. Evidence artifacts

| Artifact | Location | Owner |
|---|---|---|
| Baseline report | `docs/status/baseline.md` | Engineering |
| Claim matrix | `docs/status/claim-matrix.md` | Product + Engineering |
| Threat model v2 | `docs/security/threat-model-v2.md` | Security |
| Architecture decisions | `docs/adr/` | Architecture |
| Test and coverage report | CI artifact | Engineering |
| Benchmark report | CI artifact | Detection |
| SBOM and provenance | Release artifact | Release engineering |
| Pen-test report | Restricted | Security |
| DPIA and TOMs | Restricted | Privacy |
| Security whitepaper | Customer-facing | Security + Sales |

## 4. Exceptions

Any exception to this DoD must be recorded in the issue with:

- the criterion that is not met,
- the reason,
- the risk owner,
- the expiry date or follow-up issue.

Exceptions without an owner and expiry date block the phase exit.
