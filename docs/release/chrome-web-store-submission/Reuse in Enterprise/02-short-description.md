<!-- doc-face: internal -->
# Reuse row 02 — short description

## DFKI source and citation

- Upstream repository: https://github.com/dfki-dsa/pii-guardrail-browser-extension at commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`, `manifest.json` `description` field (the 132-character summary surface).
- Live DFKI store item: `mcfmihbghefbeeaapopamagaalkbanmp` (v0.5.2, DFKI GmbH).

## Reuse and modification guidance

- Reuse only the purpose-level idea: local review of personal data before pasting into chat. Do not copy a consumer-only summary that omits Enterprise-specific behavior.
- Do not use an unqualified "no uploads" or "no data leaves the device" claim: Enterprise deployments may enable a separate customer-installed host with signed-rule fetching and optional metadata-only SIEM export. The prepared text says "no prompt uploads" and "Managed policy", which matches the disclosed boundary.
- The prepared short description names ChatGPT, Claude and Gemini; keep it aligned with the four supported host permissions (`chat.openai.com`, `chatgpt.com`, `claude.ai`, `gemini.google.com`).
- Source of truth resolved: [docs/release/chrome-web-store-listing.md](../../chrome-web-store-listing.md), the Enterprise manifest `description` in [manifest.enterprise.json](../../../../manifest.enterprise.json), and this exact text now match. Paste only this text.

## Final 1:1 Enterprise text

- [short-description.md](../public-store-listing/short-description.md) (`Local review of personal or company data before pasting into ChatGPT, Claude, or Gemini. Managed policy, no prompt uploads.`)

## Review notes

- Length fits the 132-character summary limit (123 characters plus newline).
- Duplicate-content risk: the summary must remain distinguishable from the DFKI listing, not a copy of its wording.
