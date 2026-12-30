<!-- doc-face: internal -->
# Reuse row 01 — manifest name and description

## DFKI source and citation

- Upstream repository: https://github.com/dfki-dsa/pii-guardrail-browser-extension at commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`, `manifest.json` (`name`, `description`), version `0.5.2`.
- Live DFKI store item: `mcfmihbghefbeeaapopamagaalkbanmp` (v0.5.2, DFKI GmbH).
- Local base copy of the manifest: [manifest.json](../../../../manifest.json).

## Reuse and modification guidance

- The upstream product name `Privacy Guardrail` identifies the DFKI project and public listing. The Enterprise item must use `Privacy Guardrail Enterprise` so the two items stay distinguishable.
- The factual sentence about local detection/review and the assistive-only caveat may be adapted with attribution under Apache-2.0 and the upstream `NOTICE`/`TERMS.md`.
- Do not keep a DFKI publisher claim in the manifest or listing; attribution belongs in the description/legal block, not the name.
- Resolved: `manifest.enterprise.json` sets `name`, `description` and `key`, and `scripts/build-manifest.js` allows and validates `description` in the overlay. The Enterprise manifest description is the exact short description, aligned with the dashboard summary.

## Final 1:1 Enterprise text

- Item name: [item-name.md](../public-store-listing/item-name.md)
- Short description: [short-description.md](../public-store-listing/short-description.md)
- Manifest description: set in [manifest.enterprise.json](../../../../manifest.enterprise.json) to the exact short description

## Review notes

- The short-description text is 123 characters, within the 132-character store summary limit.
- Duplicate-content review starts with the item name and description; the Enterprise name and distinct feature summary are part of the separation from the DFKI item.
