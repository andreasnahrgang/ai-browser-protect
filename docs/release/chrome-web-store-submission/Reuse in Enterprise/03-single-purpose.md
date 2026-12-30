<!-- doc-face: internal -->
# Reuse row 03 — single purpose

## DFKI source and citation

- Upstream repository: https://github.com/dfki-dsa/pii-guardrail-browser-extension at commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`; upstream listing single-purpose statement for the local review flow (public DFKI item `mcfmihbghefbeeaapopamagaalkbanmp`, v0.5.2).

## Reuse and modification guidance

- The core purpose — local, in-browser review of personal or sensitive data in text before pasting into supported LLM chat sites without sending text off-device — is reusable as the foundation.
- Enterprise adds administrator-managed policy rules and up to 20 custom HTTPS chat sites (per-origin user grant). Folding these into the same single purpose is the prepared wording; leaving them out would make the single purpose inconsistent with the declared `scripting`, optional host and managed-schema permissions.
- Do not widen the purpose to general browsing monitoring, DLP, or compliance; those are not implemented and the reviewer compares the statement with the permissions.
- Keep the "without sending any text off-device" clause qualified by the actual design: the extension itself sends no user content; optional host-backed features are separate and disclosed in the privacy practices files.

## Final 1:1 Enterprise text

- [single-purpose-description.md](../public-store-listing/single-purpose-description.md)

## Review notes

- Policy reference: CWS User Data / single-purpose expectations and the permissions policy (see section 6 of the main review).
- The statement must match what the extension actually does, not what marketing would like it to do.
