<!-- doc-face: internal -->
# Reuse row 05 — detailed description

## DFKI source and citation

- Upstream repository: https://github.com/dfki-dsa/pii-guardrail-browser-extension at commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`; upstream store listing for item `mcfmihbghefbeeaapopamagaalkbanmp` (v0.5.2, DFKI GmbH).
- Prior public copy in this repository: [docs/release/chrome-web-store-listing.md](../../chrome-web-store-listing.md).

## Reuse and modification guidance

- Reusable: the structure (what it does, supported chat apps, privacy posture, assistive-only limitation) and factual bullets about local detection, review overlay, placeholders, vault, restoration, packaged local AI and degraded pattern-only fallback — only after checking each sentence against the `0.7.0` Enterprise behavior.
- Must change: the item name, Enterprise features (managed policy, up to 20 custom HTTPS hosts with per-origin grants, local content-free audit, optional native host, optional metadata-only SIEM export), and the version/"what's new" block.
- Must **not** reuse: DFKI publisher/controller text, DFKI legal links or DFKI endorsement framing. The reconciled `docs/release/chrome-web-store-listing.md` matches this exact-text file; keep the DFKI credit factual and non-endorsing. The provider/legal block is filled for `Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria, andreas.nahrgang@gmail.com`, CWS publisher account `Andreas Nahrgang`, and source/release repository `https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets`.
- The three public HTTPS URLs (privacy policy, terms, support) are filled with the deployed pages on `https://ai-browser-protect.com/` (`/datenschutz.html`, `/terms.html`, `/support.html`), verified HTTP 200 on 2026-12-30.
- Duplicate-content risk: the Enterprise text must show a materially different feature set, not a renamed copy of the DFKI listing. The prepared file does this; keep the difference section near the top.
- Keep the attribution to DFKI as upstream author (commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`, Apache-2.0) and keep the assistive-only caveat. Do not claim completeness of detection or compliance certification.

## Final 1:1 Enterprise text

- [detailed-description.md](../public-store-listing/detailed-description.md) — COPY-READY (3 public HTTPS URL fields filled and verified 2026-12-30).

## Review notes

- Supports the single-purpose statement and the permission justifications; inconsistent claims between them are a review problem.
- Supports the duplicate-content answer in [difference-from-dfki.md](../dfki-difference/difference-from-dfki.md).
