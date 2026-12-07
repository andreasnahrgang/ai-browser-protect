<!-- doc-face: evidence -->
# DPO and legal review package

| Field | Value |
|---|---|
| Purpose | Review vault encryption and the privacy boundary before an enterprise pilot |
| Status | **Prepared for DPO/legal review; updated for implemented SIEM stage 2a; no decision recorded yet** |
| Prepared by | Engineering, 2026-11-26 |
| Updated | Engineering, 2026-12-03 — SIEM stage 2a delta (PR #249), company-secrets deployment wiring, v0.6.0 |
| Related issue | #23 (review gate) |
| Engineering snapshot | `3c13d32` (v0.6.0) plus the SIEM stage 2a merge |
| Documents under review | `PRIVACY.md`, `docs/security/dpia-draft.md`, `docs/security/threat-model-v2.md`, ADR 0006, ADR 0007 |
| Not a legal opinion | This package records implementation and evidence. It does not decide lawfulness or certify compliance. |

This is the handover artifact for #23. It exists so a reviewer does not have to
read the code first: every privacy-relevant control has a code path, a test, and
a document. Section 8 lists the decisions that are actually requested.

## 1. Reviewer quick path

1. Read `PRIVACY.md` §5 (non-transmission), §9 (storage and encryption), §10
   (Art. 9 data).
2. Read the residual risks in section 6 of this package and section 4 of
   `docs/security/dpia-draft.md`.
3. Answer the decisions in section 8.
4. Record the outcome in the sign-off table in section 9.

The engineering evidence in section 5 is supporting material, not required
reading for every reviewer.

## 2. What the product is, in one paragraph

Privacy Guardrail is a browser extension that detects personal data in text the
user pastes into supported AI chat sites, lets the user review and replace it,
and can restore originals in responses. Detection and replacement run locally
in the browser. An optional native messaging host (NMH) provides signed company
rules and OS-keystore wrapping of the vault key. An optional local audit log
records metadata only. In the enterprise build, managed policy can additionally enable
forwarding of the metadata-only audit events to a customer-controlled, bearer-authenticated
webhook; it is default off and host-side only, and the public store build does not include
it. There is no telemetry, no content upload, and no incident reporter. The product supports
compliance work; it is not a compliance product and does not guarantee detection.

## 3. Processing and data inventory

| Data | Where it lives | Encrypted at rest | Retention | Leaves the device? |
|---|---|---|---|---|
| Pasted text under review | Page memory and extension memory during the action | Not persisted as prompt text | Duration of the review action | No |
| Placeholder-to-original mappings | `chrome.storage.session` when cross-session memory is off; identity vault when it is on | Session area is memory-only; vault may be AES-256-GCM | Session end, or until the user deletes the vault | No |
| Identity vault (originals) | `chrome.storage.local` under `pg_identity_vault` | Optional AES-256-GCM envelope; optional OS-keystore wrap of the data key | Until user deletion or reset | No |
| Vault data key | `chrome.storage.session` under `pg_vault_dek` | Memory only | Manual lock, idle auto-lock, or session end | No |
| Settings and policy | `chrome.storage.local`, Chrome managed storage | No; configuration only | Until changed or uninstalled | No |
| Feedback corrections | `chrome.storage.local` under `pg_feedback` | No; capped at 1,000 entries | Until user clears it | No |
| Audit events | `chrome.storage.local` under `pg_audit_log` | Hash-chained; metadata only | 90 days and 10,000 entries by default; configurable or policy-locked | No; manual JSON export only |
| SIEM spool and export cursor | NMH JSONL spool next to the host; `pg_audit_siem_cursor` in `chrome.storage.local` | Not encrypted; metadata only, same schema as the audit log | Until forwarded and acknowledged; spool is size-capped with oldest-first drops and counted loss | Only to the customer-configured endpoint, only when managed policy enables forwarding (default off); bearer-authenticated webhook; never to DFKI |
| Audit HMAC key and identity seeds | `chrome.storage.local` | No; random local values | Removed when the audit log is cleared | No |
| Company rules | NMH rules file, delivered through Chrome native messaging | Ed25519 signature over the file; ProgramData ACL | Administrator-controlled | No |
| Signed policy bundle | NMH policy file next to the rules | Ed25519 signature, key ID, expiry, rollback counter; ProgramData ACL | Administrator-controlled; expiry enforced | No |
| Fleet status snapshot | Per-user application-data directory, written by the NMH | User-profile ACL; no content | Replaced on each publish; removed on uninstall | No; MDM may read it locally |
| OS-wrapped vault key | DPAPI blob in the envelope, or Keychain/libsecret entry | OS keystore | Removed on lock removal, encryption removal, reset, or uninstall | No |

Full field-level detail: `PRIVACY.md` §9 and `docs/security/audit-log.md`.

## 4. Data flows

1. **Page to extension.** A paste or copy event on a supported site hands text
   to the content script. The script runs in an isolated world; page scripts
   cannot read extension storage.
2. **Extension to local detection.** The offscreen document runs deterministic
   recognizers and the packaged local NER model. No network call carries text.
3. **Extension to NMH.** Chrome native messaging on the same device. Rule
   requests and, for OS unlock, the 32-byte vault data key. No prompts,
   responses, or original PII.
4. **Extension to storage.** Local and session storage as listed above.
5. **User to AI provider.** Only when the user sends the reviewed text in the
   provider's own UI. The provider is a separate controller under its own
   terms.
6. **Audit export.** A manual JSON file the user or administrator creates. No
   automatic forwarding.
7. **SIEM forwarding (enterprise, opt-in).** When managed policy enables it, the
   extension hands metadata-only audit batches to the NMH over the local native
   messaging channel; the host spools them and forwards them to the
   customer-configured endpoint with bearer authentication and capped backoff. No
   prompts, responses, or original PII. Default off; the kill switch stops every
   send; local auditing is unaffected. No mTLS yet.

There is no DFKI-operated backend in any of these paths.

## 5. Control-to-evidence map

| Control | Implementation | Tests / evidence | Document |
|---|---|---|---|
| No content egress | No network primitive in the detection, vault, or audit path; boundary script | `scripts/check-privacy-boundary.js` | `PRIVACY.md` §5 |
| Local detection only | Offscreen WASM recognizers and packaged local model | Jest suite; Rust tests | `docs/security/threat-model-v2.md` |
| Vault encryption | AES-256-GCM envelope, fresh IV, key ID | `tests/shared/vault-crypto.test.ts` | `docs/security/vault-encryption.md` |
| Passphrase key derivation | PBKDF2-SHA-256, 600,000 iterations, random salt | `tests/shared/vault-crypto.test.ts` | `docs/security/vault-encryption.md` |
| OS key wrap | DPAPI / Keychain / libsecret through NMH; passphrase fallback | `native-messaging-host/oswrap_*_test.go`, `tests/shared/os-vault-key.test.ts`, `tests/shared/vault-os-wrap.test.ts` | ADR 0006, `docs/security/vault-encryption.md` |
| Lock and idle auto-lock | Session key only; manual lock; one-shot idle alarm (default 15 min) | `tests/background/vault-autolock.test.ts`, vault tests | `PRIVACY.md` §9 |
| Migration without record loss | Build and verify envelope before replacing plaintext | `tests/shared/vault-encryption.test.ts` | `docs/security/vault-encryption.md` |
| Deletion and reset | Clear vault, session key, and OS entry; documented non-guarantee of physical overwrite | Vault and OS-wrap tests | `PRIVACY.md` §9 |
| Metadata-only audit | Fixed field schema; unknown fields dropped; no free text | `tests/shared/audit-log.test.ts` | `docs/security/audit-log.md` |
| Audit tamper evidence | SHA-256 chain and HMAC checkpoint; offline verifier | `tests/shared/audit-log.test.ts`, `tests/shared/audit-cli.test.ts` | `docs/security/audit-log.md` |
| Audit retention | Age and entry caps; configurable or policy-locked | Audit tests | `docs/security/audit-log.md` |
| SIEM forwarding limits | Opt-in `siem` managed-policy block (validated and locked), host-side bearer webhook, size-capped spool with counted drops, cursor advance only on successful ack, `siem_export_gap` marker on pruning below the cursor, kill switch stops every send | `tests/background/siem-export.test.ts`, `tests/shared/managed-policy-siem.test.ts`, `native-messaging-host/siem/`, `siem_batch_test.go` | `docs/security/audit-log.md`, ADR 0007 stage 2a |
| Rule integrity | Ed25519 signature with a trusted key ring; key-aware signatures and rotation; whole-bundle rejection | Go rules tests, `tests/shared/company-rule-bundle.test.ts` | `docs/security/rule-signing.md`, `docs/security/company-rule-bundles.md` |
| Signed policy integrity | Host verifies Ed25519 signature, key ID, expiry, and rollback counter before the extension applies a bundle | Go policy tests, `tests/shared/signed-policy.test.ts`, `tests/background/signed-policy-sync.test.ts` | `docs/security/signed-policy.md` |
| Host least privilege | ProgramData ACL; optional file-scoped rules service account; host runs as the browser user, not a service | Windows install/uninstall integration test | `docs/security/least-privilege.md` |
| Fleet inventory snapshot | Whitelisted metadata only; host writes atomically; MDM reader script | Jest, Go, Windows MDM-reader smoke test | `docs/security/fleet-inventory.md` |
| Message validation | Sender ID, URL context, and payload shape checked | `tests/background/message-validation.test.ts` | `docs/security/threat-model-v2.md` |
| Regex safety | RE2-only engines, pattern/rule/match/input/time caps, ReDoS corpus | `tests/shared/regex-safety.test.ts`, Rust/Go corpus | `docs/security/regex-safety.md` |
| Fail-closed paste gate | Blocked paste when protection is degraded, if policy enables it | `docs/security/protection-status.md` tests | `docs/security/protection-status.md` |
| Supply chain | Semgrep SAST, dependency/secret scans, Playwright DAST harness, signed release and SBOM | CI workflows, `docs/security/sast-dast.md` | `docs/release/verifying-artifacts.md` |

Current test baseline: 1,521 Jest tests in 158 suites (generated test report,
2026-12-02), 93 Rust tests (CI), 162 Go tests including the SIEM spool, forwarding,
and HTTP sender suites, and the Playwright DAST harness in CI. Coverage gates:
80 % statements, 65 % branches, 80 % functions, 82 % lines globally, plus per-module gates.

## 6. Residual risks

These are stated as residual, not as solved:

| Risk | Why it remains | Treatment |
|---|---|---|
| Compromised browser profile, extension context, or OS while the vault is unlocked | The data key is in session memory by design; any code in that context can use it | Accepted; OS and browser are the customer's trust boundary |
| Lost passphrase | No recovery key; OS wrap only helps on the same user/profile/device | Explicit warning, plaintext export before enabling, reset path |
| Plaintext export | Export exists so users can leave with their data | User action; documented as sensitive |
| Chrome storage does not guarantee physical overwrite | Browser storage abstraction | Documented; filesystem remanence is outside the extension |
| No external audit anchoring | Checkpoint sits next to the log | Documented as stage 1; future SIEM can anchor |
| SIEM forwarding implemented without mTLS | Stage 2a uses a bearer-authenticated webhook to the customer endpoint; no client certificates yet | Off by default; enabling requires the per-tenant DPIA addendum (decision 6) and this review (decision 8); mTLS and CEF/OCSF tracked as INT-2 |
| Detection false negatives and bypass by typing or another browser | Assistive, paste-focused product | Claimed as assistive only; enforcement is a customer policy decision |
| macOS `security` CLI receives the key as an argv value | OS keystore integration detail | Short-lived process argument; documented; same-user local access already implies the key |
| Signing-key compromise | A stolen key still requires emergency rotation; there is no revocation list | Key ring and documented rotation runbook; HSM/key custody is an operational control |
| No multi-version rule rollback | One last-known-good bundle | Documented in `docs/security/company-rule-bundles.md` |

## 7. Claims: allowed and not allowed

Allowed, with the linked evidence:

- local detection and replacement in the browser,
- optional AES-256-GCM vault encryption with PBKDF2 and optional OS-keystore
  wrap,
- metadata-only local audit log with a hash chain and HMAC checkpoint,
- signed company rules and a least-privilege host installer,
- opt-in, metadata-only SIEM forwarding in the enterprise build via the NMH,
  default off, bearer webhook; mTLS and CEF/OCSF must not be claimed,
- assistive protection that supports compliance work.

Not allowed:

- "compliant", "certified", "GDPR-compliant", "ISO 27001 compliant",
- "guarantees detection" or "non-bypassable",
- "anonymous" in a legal sense,
- "immutable audit log" or "incident reporter" as a current capability,
- any claim that DFKI receives or processes user content.

`scripts/check-docs.js` blocks several of these phrases; the claim matrix is the
authoritative record.

## 8. Decisions requested

Each question has a recommended answer and an impact if it changes.

| # | Question | Recommendation | Impact |
|---|---|---|---|
| 1 | Is the controller/processor description in `PRIVACY.md` §1 and §4 acceptable, given all content processing is local and DFKI receives nothing? | Confirm DFKI is controller for the extension distribution, not for user content | Changes the policy wording and the DPIA section 2 |
| 2 | Is the DPIA draft sufficient, or is a formal DPIA required before the pilot? | Treat the draft as the DPIA record and sign it with conditions | A formal DPIA adds review time and a consultation decision |
| 3 | Are the audit retention defaults (90 days, 10,000 events) acceptable for enterprise deployments, or must the customer decide? | Keep defaults; allow policy override and document per-tenant decisions | Changes defaults, UI text, and the DPIA addendum |
| 4 | Is the Art. 9 handling acceptable: local-only processing, no transfer to DFKI, user decides what to send onward? | Accept with the warning that the AI provider remains a separate controller | Requires stronger warnings or feature limits if rejected |
| 5 | Is the "assistive, not compliant" wording sufficient for customer material and public claims? | Accept; keep the claim matrix as the review record | Marketing and sales material must be re-reviewed |
| 6 | Must each enterprise tenant receive a DPIA addendum covering its own retention, SIEM, and policy choices? | Yes for tenants that enable forwarding or change retention | Adds a per-tenant template and review step |
| 7 | Is the OS-keystore design acceptable: DPAPI blob in the envelope, Keychain/libsecret entry per key ID, passphrase fallback? | Accept; document the same-user trust boundary | Changes the vault design and migration |
| 8 | Is the implemented opt-in SIEM forwarding acceptable for pilots: metadata-only schema, managed policy, default off, host-side bearer webhook, size-capped spool with gap marker, kill switch, no mTLS yet? | Accept for pilots that do not contractually require mTLS; require the per-tenant DPIA addendum (decision 6) before any tenant enables it | A rejection blocks pilots that centrally ingest audit events; the mTLS gap is tracked as INT-2 |

## 9. Sign-off record

To be completed by the reviewers. A signature here is a decision on this
snapshot, not a certification of the product.

| Role | Name | Date | Decision | Conditions / follow-ups |
|---|---|---|---|---|
| Data Protection Officer | | | pending | |
| Legal / privacy counsel | | | pending | |
| Product owner | | | pending | |
| Engineering owner | | | pending | |

## 10. After sign-off

The engineering follow-ups that are already known and tracked:

- SIEM mTLS and CEF/OCSF formats: separate review before enabling for tenants
  that require them (INT-2). The incident reporter remains a separate design,
  DPIA, and review before implementation (ADR 0007).
- Multi-version rule rollback: P1 rule lifecycle work. Signing-key rotation is implemented (`docs/security/rule-signing.md`).
- Real-account ChatGPT smoke test: pilot checklist item, not a code change.
- Per-tenant DPIA addendum template, if decision 6 is "yes".

## 11. How to reproduce the evidence

```bash
npm test
npm run test:coverage
npm run test:rust
cd native-messaging-host && go test ./...
npm run check:docs
npm run check:privacy-boundary
```

The Windows installer test runs in the Company Secrets workflow on
`windows-latest`. The DAST harness runs in CI; see `docs/security/sast-dast.md`.
