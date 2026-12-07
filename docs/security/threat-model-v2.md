<!-- doc-face: evidence -->
# Threat Model v2 — Enterprise Deployment

| Field | Value |
|---|---|
| Status | Draft for review |
| Date | 2026-11-26 |
| Supersedes | `docs/security/threat-model.md` (public beta scope) |
| Feature | H1 |
| Method | STRIDE per component, plus explicit non-goals and residual risk |

## 1. Scope

This model covers the enterprise deployment of the Privacy Guardrail browser extension:

- Chromium extension (service worker, content scripts, offscreen document, UI)
- WASM detection pipeline and NER model
- Identity vault and conversation storage
- Native messaging host (NMH)
- Managed policy and company rule bundles
- Audit log and optional SIEM forwarding
- Installers, MDM templates, and the update channel
- Build and release supply chain

It replaces the beta threat model, which did not consider the NMH, managed policy, company rules,
audit, or enterprise distribution.

## 2. Assets

| ID | Asset | Sensitivity |
|---|---|---|
| A1 | Original PII in prompts and responses | Critical |
| A2 | Placeholder-to-original mapping (identity vault) | Critical |
| A3 | Company detection rules and patterns | High (trade secret) |
| A4 | Policy: enforcement mode, allowed sites, retention | High |
| A5 | Audit events and tenant/device identifiers | Medium |
| A6 | Extension, NMH, WASM, and model integrity | Critical |
| A7 | Signing keys and update channel | Critical |

## 3. Trust boundaries

| ID | Boundary | Notes |
|---|---|---|
| TB1 | Web page → content script | Page JavaScript is untrusted; isolated world separates it |
| TB2 | Content script → service worker | Messages cross extension contexts |
| TB3 | Service worker → offscreen document | WASM and model run here |
| TB4 | Extension → NMH | Native messaging over stdio, JSON protocol |
| TB5 | NMH → filesystem / registry | Rule file and host manifest live here |
| TB6 | Extension → managed storage | MDM-controlled, read-only for the extension |
| TB7 | Extension → SIEM (optional) | Network egress, metadata only |
| TB8 | Build system → release artifacts | Signing and provenance |
| TB9 | Administrator → policy and rules | Human approval boundary |

## 4. Threats

### 4.1 Web page and content script (TB1)

| ID | STRIDE | Threat | Mitigation | Feature |
|---|---|---|---|---|
| T1 | Spoofing | A malicious page dispatches synthetic `paste`/`drop` events or forges composer elements to influence detection | Treat events as hints, re-read the actual composer value, verify `isTrusted` where applicable | D2 |
| T2 | Tampering | Page script reaches into the overlay and rewrites placeholders or hides warnings | Render UI in a closed shadow root; never expose mapping data to the page world | D2, H4 |
| T3 | Information disclosure | Page reads original values from DOM attributes, `data-*`, or clipboard | Keep originals out of the page DOM; use placeholders only; clear clipboard after restore | E1, D2 |
| T4 | Denial of service | Page floods the content script with events | Rate-limit, debounce, and cap message size | G7, H3 |

### 4.2 Service worker and messaging (TB2)

| ID | STRIDE | Threat | Mitigation | Feature |
|---|---|---|---|---|
| T5 | Spoofing | Any extension context sends `DETECT_PII` or admin messages | Validate `sender.id`, URL-derived context (content/options/popup/offscreen), allowed message types per context, and payload shape before dispatch | H3 |
| T6 | Tampering | A compromised content script requests detection for an unrelated tab | Bind requests to the sender tab and exact-origin supported URL; options-only actions reject content senders | H3 |
| T7 | Information disclosure | Error responses include prompt text or spans beyond the requesting tab | Return only the minimum result; redact errors | C2, H3 |
| T8 | Elevation of privilege | Content script triggers settings writes or policy changes | Separate message channels; settings writes only from extension pages | H3 |

### 4.3 Offscreen document and detection (TB3)

| ID | STRIDE | Threat | Mitigation | Feature |
|---|---|---|---|---|
| T9 | Tampering | WASM or model file is replaced on disk or in `dist/` | Integrity manifest with hashes verified at load; signed release artifacts | H4, F4 |
| T10 | Denial of service | Crafted input or regex causes high CPU or memory use (ReDoS) | RE2 subset, input length caps, match limits, timeouts | B3, G7 |
| T11 | Information disclosure | Model or WASM phones home | No network access from the offscreen document; CSP forbids remote assets | H4 |
| T12 | Repudiation / fail-open | Detection crashes and the paste proceeds unmodified | Explicit failure state; `failClosed` policy option; visible status | D3 |
| T13 | Tampering | Company rules disappear when the offscreen document is closed | Re-apply cached rules on every offscreen start; last-known-good bundle | P0-04, B5 |

### 4.4 Identity vault and storage (A2)

| ID | STRIDE | Threat | Mitigation | Feature |
|---|---|---|---|---|
| T14 | Information disclosure | Another local process or user profile reads `chrome.storage.local` | AES-256-GCM envelope; data key only in `chrome.storage.session`; manual lock and idle auto-lock; optional OS-keystore wrap via NMH (DPAPI/Keychain/libsecret) with passphrase fallback | E1, E2 |
| T15 | Information disclosure | Vault data leaks through backups, crash dumps, or sync | Exclude from sync; document backup behaviour; secure delete | E3, E4 |
| T16 | Tampering | Vault is edited to redirect a placeholder to attacker-controlled text | Authenticated encryption (GCM tag) and integrity checks | E1 |
| T17 | Repudiation | User denies revealing or copying a value | Audit event for reveal/copy without content | C1, C8 |

**Implementation status (stage 1).** Vault encryption is opt-in and implemented as an
AES-256-GCM envelope with a PBKDF2-SHA-256-wrapped data key. The data key lives in
`chrome.storage.session` while unlocked; the passphrase is never stored. A locked vault refuses
to be overwritten with plaintext. Idle auto-lock is implemented. OS keystore
wrapping is implemented through the NMH: DPAPI on Windows, Keychain on macOS,
libsecret on Linux, with the passphrase as a fallback. A lost OS entry fails
closed and the passphrase path remains available. See
[`vault-encryption.md`](vault-encryption.md).

### 4.5 Native messaging host (TB4, TB5)

| ID | STRIDE | Threat | Mitigation | Feature |
|---|---|---|---|---|
| T18 | Spoofing | Another extension connects to the NMH | `allowed_origins` pinned to the stable extension ID | P0-01, P0-05 |
| T19 | Tampering | Local user replaces the rule file | Signature verification with embedded public key; ACLs on the directory | B4, H9 |
| T20 | Tampering | Manifest or binary is replaced | Authenticode/notarization, ACLs, integrity check at startup | F4, H9 |
| T21 | Denial of service | Oversized or truncated message crashes the host | `io.ReadFull`, max message size, schema validation, timeouts | P0-05 |
| T22 | Information disclosure | NMH logs rule contents, file paths, or vault key material to a world-readable location | Structured logging without secrets; the request logger records only type/success/duration; key material is never logged | P0-05 |
| T23 | Elevation of privilege | NMH runs with unnecessary privileges | Least-privilege service account; read-only rule directory; OS keystore calls use the current user's own keychain | H9 |

### 4.6 Managed policy and rule bundles (TB6, TB9)

| ID | STRIDE | Threat | Mitigation | Feature |
|---|---|---|---|---|
| T24 | Tampering | Local admin edits policy to disable enforcement | Policy is MDM-owned; audit policy changes; report drift | A4, C8, A9 |
| T25 | Spoofing | A forged rule bundle is accepted | Signed envelope with key ID, expiry, and rollback counter | A5, B4 |
| T26 | Elevation of privilege | A low-privilege user publishes rules | Four-eyes approval, CODEOWNERS, signing key separation | B6, A8 |
| T27 | Tampering | Rollback to a vulnerable policy or rule version | Monotonic rollback counter; reject older versions | A5, B5 |
| T28 | Information disclosure | Rule patterns reveal customer secrets | Rules never leave the device; audit stores rule IDs only | C2, E5 |
| T29 | Denial of service | A malformed or huge policy blocks startup | Schema validation, size limits, fall back to last-known-good | A3, B5 |

### 4.7 Audit and SIEM (TB7)

| ID | STRIDE | Threat | Mitigation | Feature |
|---|---|---|---|---|
| T30 | Tampering | Local audit log is edited or truncated | SHA-256 hash chain, HMAC checkpoint, single-writer append, offline verification CLI; full local rewrite with the HMAC key is not detectable | C1, C4 |
| T31 | Information disclosure | Audit events contain PII | Schema has no free-text field; metadata only, HMAC identifiers, content-smuggling tests | C2 |
| T32 | Spoofing | Attacker redirects SIEM traffic to a rogue endpoint | Not implemented; future mTLS with pinned CA and certificate validation | C5 |
| T33 | Denial of service | SIEM outage fills local storage | Not implemented; future bounded spool, backoff, drop-oldest with an audit marker | C5 |

**Implementation status (stage 1).** Local audit is implemented: metadata-only
events, a SHA-256 hash chain, an HMAC-SHA-256 checkpoint, a single background
writer, retention, JSON export, and an offline verifier. There is no SIEM
forwarding, no network egress, and no incident reporter. The export is
HMAC-signed, not public-key signed. See [`audit-log.md`](audit-log.md).
| T34 | Repudiation | Events are lost on crash | Durable queue and flush on shutdown | C5, L4 |

### 4.8 Installer, update channel, supply chain (TB8, A7)

| ID | STRIDE | Threat | Mitigation | Feature |
|---|---|---|---|---|
| T35 | Tampering | Malicious extension update | CRX3 signing, protected private key, store or pinned `update_url` | F4, F3 |
| T36 | Tampering | Compromised dependency or build | Lockfiles, SBOM, provenance, reproducible builds, dependency scanning | H5, H8 |
| T37 | Spoofing | Typosquatted installer or download | Code signing, checksums, documented official sources | F4 |
| T38 | Elevation of privilege | Installer writes to a user-writable path with elevated rights | Per-machine install, strict ACLs, no unquoted paths | H9 |
| T39 | Denial of service | Bad release bricks the fleet | Rings, version pinning, rollback under one hour | F5, L7 |

## 5. Explicit non-goals

The following are out of scope and must be stated as residual risk:

- A compromised operating system, kernel, or browser.
- A malicious or coerced administrator with signing keys.
- Physical access to an unlocked device.
- Side-channel attacks on the WASM runtime or CPU.
- Model inversion or membership inference against the local NER model.
- Legal compliance guarantees; the product supports compliance work but does not certify it.

## 6. Residual risks after planned mitigations

| Risk | Residual level | Owner |
|---|---|---|
| Local admin disables the extension or policy | Medium | Customer MDM / monitoring |
| User bypasses detection by typing or using another browser | Medium | Enforcement mode + DLP policy |
| Zero-day in Chromium or the OS | Medium | Vendor patching |
| False negatives in detection | Medium | Benchmark gates, tenant tuning |
| Signing key compromise | High impact, low likelihood | Key management, HSM, rotation |
| Model drift over time | Medium | Drift monitoring, model cards |

## 7. Review cadence

- Review this model at every major release and after any security incident.
- Update it whenever a new data flow, network destination, or privileged component is added.
- Re-test the mitigation column against the implementation before each enterprise pilot.
