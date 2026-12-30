<!-- doc-face: internal -->
# Reuse in Enterprise — reuse map

Date: 2026-12-30. Upstream baseline: `dfki-dsa/pii-guardrail-browser-extension` at commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`, Apache-2.0. Live DFKI item: `mcfmihbghefbeeaapopamagaalkbanmp` (v0.5.2, DFKI GmbH).

This map answers one question per row: what can Enterprise reuse from the DFKI upstream material, what must be modified, and what must not be reused. Each row links to a detailed file under `Reuse in Enterprise/`.

| Row | Topic | Reuse verdict | Final 1:1 Enterprise text | Detailed analysis |
| --- | --- | --- | --- | --- |
| 01 | Manifest name and description | Name and description are set by the Enterprise overlay; description matches the exact short description | [item-name.md](public-store-listing/item-name.md), [short-description.md](public-store-listing/short-description.md) | [01-manifest-description.md](<Reuse in Enterprise/01-manifest-description.md>) |
| 02 | Short description | Structure reusable; claims must be Enterprise-accurate (no unqualified "no uploads" given optional host/SIEM) | [short-description.md](public-store-listing/short-description.md) | [02-short-description.md](<Reuse in Enterprise/02-short-description.md>) |
| 03 | Single purpose | Core purpose reusable; Enterprise-only policy/custom-host/host-backed features must be included in the scope | [single-purpose-description.md](public-store-listing/single-purpose-description.md) | [03-single-purpose.md](<Reuse in Enterprise/03-single-purpose.md>) |
| 04 | Permission justifications | Four original permission justifications reusable after verification; Enterprise-only additions are new text | `permission-justifications/` (see analysis) | [04-permission-justifications.md](<Reuse in Enterprise/04-permission-justifications.md>) |
| 05 | Detailed description | Structure and factual bullets reusable; provider legal/URL block filled for Andreas Nahrgang, DFKI marks/endorsement not reused | [detailed-description.md](public-store-listing/detailed-description.md) | [05-detailed-description.md](<Reuse in Enterprise/05-detailed-description.md>) |
| 06 | Smoke-test sample | Synthetic sample reusable; must state native host is absent and no account is required | [reviewer-test-instructions.md](test-instructions/reviewer-test-instructions.md) | [06-smoke-test-sample.md](<Reuse in Enterprise/06-smoke-test-sample.md>) |
| 07 | Provider / legal block | Code license reusable with attribution; DFKI legal/controller text and marks not reused; provider Andreas Nahrgang legal block supplied and public HTTPS URLs live and verified HTTP 200 on 2026-12-30 | [detailed-description.md](public-store-listing/detailed-description.md), [difference-from-dfki.md](dfki-difference/difference-from-dfki.md) | [07-provider-legal-block.md](<Reuse in Enterprise/07-provider-legal-block.md>) |

## Global rules

1. Apache-2.0 covers code reuse; keep the license, `NOTICE` and the `TERMS.md` restrictions, and credit DFKI as upstream author.
2. Do not present DFKI as publisher, controller, sponsor or endorser of the Enterprise listing.
3. DFKI's original `PRIVACY.md`, `TERMS.md` and `IMPRESSUM.md` were not reused as the Enterprise policies; the repository legal documents and website were rewritten for provider Andreas Nahrgang. DFKI marks/logos are not used as Enterprise branding.
4. Re-state permissions and behavior against the Enterprise manifest, not against the DFKI 0.5.2 listing.
5. The Enterprise listing must visibly differ from the DFKI listing to address duplicate-content review; see [difference-from-dfki.md](dfki-difference/difference-from-dfki.md).
