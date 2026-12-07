<!-- doc-face: evidence -->
# Audit is local and content-free by default; SIEM forwarding is opt-in

- **Status:** Accepted — 2026-11-26
- **Accepted with:** Two-stage rollout: local hash-chained log with signed export first; SIEM forwarding opt-in second.
- **Date:** 2026-11-26
- **Feature:** C1, C2, C5, C8, E5
- **Supersedes:** none

## Context

Enterprise buyers ask for evidence: who pasted what category, when a policy changed, whether a rule
was applied, and whether anyone bypassed a block. At the same time, the product's value proposition
is that prompt and response content never leaves the machine.

The documentation already promises a hash-chained audit log, an incident reporter, and a SIEM
forwarder, but none of them exist.

## Decision (proposed)

- **Default:** a local, append-only, hash-chained audit log stored in the extension's storage.
- Events contain metadata only: timestamp, event type, severity, tenant ID, policy version, rule
  IDs, category counts, and HMAC-based actor/device identifiers. Never prompt text, response text,
  original PII values, or rule patterns.
- **Retention** is configurable (days and maximum entries) with secure deletion.
- **Export** produces signed JSONL/CSV that a SIEM can ingest.
- **SIEM forwarding is opt-in per policy**, uses mTLS or an authenticated webhook, batches events,
  retries with backoff, and spools locally when the endpoint is unavailable.
- A kill-switch disables forwarding immediately without stopping local auditing.

## Considered options

**No audit at all.** Rejected: enterprise sales and incident response both require evidence.

**Full content logging.** Rejected: violates the privacy promise and creates a high-value breach
target.

**Cloud-only audit.** Rejected: breaks offline and air-gapped deployments and adds a data processor.

**Local-only, no export.** Rejected: customers need to feed their SIEM and retain evidence under
their own policy.

## Consequences

- The privacy boundary and DPIA must list every audit field and every optional network destination.
- HMAC keys and tenant salts must be managed and rotated.
- Tamper verification must be available offline (`pg-audit verify`).
- Support bundles must be redacted and must never include vault contents.

## Implementation note (2026-11-26)

Stage 1 landed in #22: a local, append-only SHA-256 hash chain with an
HMAC-SHA-256 checkpoint, a single background writer, metadata-only events,
retention by age and entry count, JSON export, and an offline verifier
(`scripts/audit-verify.js`). The export is HMAC-signed, not public-key signed.
There is no SIEM forwarding, no network egress, and no incident reporter.

SIEM forwarding remains stage 2. Its mTLS endpoint, batching, retry, spool, and
kill-switch are not implemented and must not be described as available. A full
local rewrite of the log and checkpoint by someone with the HMAC key is not
detectable without external anchoring; this limitation is documented in
`docs/security/audit-log.md`.

Implementation note (2026-12-01): stage 2a landed with the `AUDIT_BATCH`
protocol. The extension stays free of audit egress: it hands the
metadata-only events since the `pg_audit_siem_cursor` (capped batches) to the
native messaging host, which spools them in a size-capped JSONL file and
forwards to one policy-configured webhook with bearer auth, batching, capped
exponential backoff, and kill-switch gating. Forwarding is opt-in and default
off. mTLS client certificates, CEF/OCSF formats, and the incident reporter
remain not implemented and must not be described as available.
