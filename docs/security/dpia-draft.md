# DPIA draft — Privacy Guardrail

| Field | Value |
|---|---|
| Status | **Draft for DPO and legal review** |
| Date | 2026-11-26 |
| Controller | DFKI GmbH (see `PRIVACY.md`) |
| Scope | Public beta extension and enterprise deployment components |
| Related | `PRIVACY.md`, `docs/security/dpo-review-package.md`, `docs/security/threat-model-v2.md`, ADR 0006, ADR 0007 |

> This is a working draft, not a completed Data Protection Impact Assessment and
> not legal advice. It records the processing, the assessed risks, and the
> controls that exist in code. A DPO review and a product/legal sign-off are
> still required before the document is treated as final.

## 1. Why a DPIA

The extension processes text that can contain personal data and special
categories of data (Art. 9 GDPR), and it can store original values in the
identity vault. Processing is local, but the scale of the enterprise deployment
and the sensitivity of the data make a structured assessment appropriate even
where a DPIA is not strictly mandatory.

## 2. Processing description

| Element | Description |
|---|---|
| Data subjects | Users of the extension and any person whose data appears in pasted text |
| Data categories | Names, contact data, financial data, network identifiers, locations, credentials, organization data, free text, and potentially Art. 9 data |
| Source | Text the user pastes into a supported chat page, or copies on such a page |
| Purpose | Detect, review, replace, and restore personal data before it reaches a third-party AI service |
| Storage | `chrome.storage.local` (settings, placeholders, vault, feedback, system check) and `chrome.storage.session` (session-only mappings and the vault data key) |
| Recipients | None at DFKI; optional customer-controlled SIEM only if an administrator enables it (not implemented in the public build) |
| Transfers | None by the extension; a user's later submission to an AI provider is governed by that provider |
| Retention | Until the user deletes the data; feedback capped at 1,000 entries; session storage cleared at browser-session end |

## 3. Necessity and proportionality

- Detection and replacement are the function the user requests. Data is
  processed locally and only for the duration of the review.
- The identity vault is optional. It exists to keep replacements consistent
  across sessions and providers, which reduces accidental disclosure in
  follow-up messages. It can be switched off; with cross-session memory off,
  originals stay in session storage only.
- Vault encryption is optional and off by default. When enabled, originals are
  stored as an AES-256-GCM envelope; the data key is wrapped with a
  PBKDF2-derived key and held only in session memory.
- The extension does not create profiles, does not run analytics, and does not
  transmit content to DFKI.

## 4. Risks and controls

| Risk | Likelihood | Impact | Controls | Residual |
|---|---|---|---|---|
| Local process or other profile reads the vault | Medium | High | Optional AES-256-GCM envelope; session-only data key; manual lock; OS keystore wrap; idle auto-lock | Low–Medium; same-user trust boundary |
| Lost passphrase destroys the vault | Medium | Medium | Explicit warning before encryption; plaintext export available; reset path documented | Accepted, user-visible |
| Page script reads originals from the DOM | Low | High | Closed shadow-root UI; originals kept out of the page DOM; placeholders only | Low |
| Malicious page forges paste/composer events | Medium | Medium | Events treated as hints; composer re-read; generic and fail-closed paths | Low–Medium |
| Extension update or NMH binary is replaced | Low | Critical | Signed release artifacts, stable extension ID, NMH signature checks, ProgramData ACLs, least-privilege installer | Low |
| Company rules leak | Low | High | Rules stay local; signed bundles; audit stores rule IDs only | Low |
| Local audit metadata is abused or leaks | Low | Medium | Metadata-only schema, HMAC identifiers, hash chain, retention, local only; export is manual | Low |
| SIEM forwarding leaks content | Low (not implemented) | High | Metadata-only design, opt-in, mTLS, redaction tests required before release | Not assessable until SIEM stage |
| User pastes special-category data and sends it to an AI provider | Medium | High | Review UI, warnings, assistive positioning; the provider remains a separate controller | Shared with the user/provider |
| Browser compromise while the vault is unlocked | Low | Critical | Session memory only; lock control; OS-level protection is the user's/administrator's responsibility | Accepted |

## 5. Data subject rights

Because DFKI holds no user content, access, rectification, erasure, restriction,
and portability are exercised locally:

- view and edit records in the Vault card,
- export a JSON copy,
- delete records, clear the vault, or reset a locked vault,
- reset settings and clear the feedback log,
- uninstall the extension, which removes `chrome.storage.local`.

The privacy policy describes these paths in §9.

## 6. Enterprise components

- **Managed policy** contains configuration, not user content. It is read
  locally from Chrome managed storage.
- **NMH** provides signed rule bundles and OS key wrapping (DPAPI, Keychain,
  libsecret). It does not receive prompts, responses, or original PII.
- **Audit** stage 1 is implemented locally: metadata-only events, a hash chain,
  an HMAC checkpoint, retention, and a manual JSON export. It has no network
  egress. **SIEM forwarding is not implemented**; any future forwarding must be
  metadata-only, opt-in, and assessed before release.
- **Fleet status** is a local metadata snapshot written by the NMH under the
  user's application-data directory: versions, policy counts/hash, rule counts,
  signature state, and sync timestamps. It contains no content and no user or
  device identifiers. An administrator's MDM may read it locally; DFKI does not
  receive it. See `docs/security/fleet-inventory.md`.

## 7. Open items before sign-off

1. DPO review of this draft, `PRIVACY.md`, and
   `docs/security/dpo-review-package.md`.
2. Confirm the controller role given that all content processing is local and
   DFKI receives no user content.
3. Retention configuration for enterprise deployments and the resulting DPIA
   addendum.
4. Confirm the legal wording for "assistive, not compliant" in all customer
   material.
5. Separate review before SIEM forwarding or an incident reporter is
   implemented (ADR 0007).
6. Engineering follow-ups, not blockers for this review: signing-key rotation
   and multi-version rule rollback.

Already implemented since the draft: OS-keystore wrap (#185, ADR 0006) and idle
auto-lock (#185); audit stage 1 (#22, ADR 0007).

## 8. Review log

| Date | Reviewer | Result |
|---|---|---|
| 2026-11-26 | Engineering | Draft created; not reviewed by DPO or legal |
| 2026-11-26 | Engineering | Updated for implemented OS wrap and auto-lock; review package prepared; DPO/legal decision pending |
