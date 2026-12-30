# Support

Privacy Guardrail is an assistive local-review tool. Support is focused on Chrome desktop stable
and the supported sites listed below.

## Public Support

Use GitHub Issues at
https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues for:

- bugs
- supported-site compatibility reports
- false positives and false negatives
- documentation problems
- feature requests
- general questions

Use synthetic or sanitized examples only. Do not paste real personal data, secrets, private
prompts, private responses, or private documents into public issues.

## Sensitive Reports

Send sensitive security or privacy reports to `andreas.nahrgang@gmail.com`.

## Support Scope

Supported browser:

- Chrome desktop stable (officially supported)
- Microsoft Edge ≥ 111 (best effort, not automated in CI) – see [browser support matrix](docs/status/browser-support-matrix.md)

Supported sites:

- ChatGPT at `chatgpt.com`
- ChatGPT at `chat.openai.com`
- Claude at `claude.ai`
- Gemini at `gemini.google.com`

The Enterprise build may additionally support up to 20 custom HTTPS hosts configured by managed
policy and granted per exact origin by the user. The optional native messaging host is installed
separately and is not part of the browser-extension store package.

## Before Filing

Check whether:

- the extension is installed and enabled
- the supported site tab was refreshed after installation or update
- the issue reproduces with synthetic text
- Local AI status is visible and matches what you expected
- pattern-based detection still runs when Local AI is unavailable or off

Privacy Guardrail provides assistive local review. It does not guarantee perfect detection,
prevention, or regulatory compliance.
