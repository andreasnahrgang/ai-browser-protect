# Detected Categories And Limitations

Privacy Guardrail detects a beta set of structured and free-text personal or sensitive data categories before paste.

Supported beta sites:

- `chatgpt.com`
- `chat.openai.com`
- `claude.ai`
- `gemini.google.com`

## Categories

| Group | Categories |
| --- | --- |
| Identity | `PERSON`, `USERNAME` |
| Contact | `EMAIL`, `PHONE`, `ADDRESS` |
| Financial | `CREDIT_CARD`, `IBAN`, `BANK_ACCOUNT`, `SSN` |
| Network | `IP_ADDRESS` |
| Location | `LOCATION` |
| Password | `PASSWORD` |
| Organization | `ORGANIZATION` |
| Low-signal | `URL`, `DATE`, `MISC` |

Low-signal categories can be noisy and may be disabled by default or tuned in settings.

## What Pattern Detection Handles Best

Pattern recognizers are strongest when the text has a stable format, such as email addresses, credit card numbers, IBANs, IP addresses, and some phone numbers.

## What Local AI Helps With

Local AI can help identify context-sensitive spans such as person names, organizations, addresses, locations, usernames, passwords, and miscellaneous sensitive phrases. It can still miss spans or flag harmless text.

## Known Limits

- Detection can miss sensitive content.
- Detection can flag text that is not sensitive in context.
- Ambiguous words, short names, code, tables, and unusual formatting can reduce quality.
- Local AI can be unavailable, slow, or degraded depending on browser and device resources.
- Restoration depends on local placeholder or vault records and may not handle every response rewrite.
- Unsupported sites are outside the first public beta scope.

## Company Secrets Categories

When a managed Company Secrets pack is active, the same review overlay can also flag organization-specific identifiers:

| Group | Categories |
| --- | --- |
| Company identifiers | `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`, `CUSTOM_SECRET` |

A pack supplies the patterns and labels behind those four types. The starter pack is a generic 10-rule reference and is off by default for consumer installs; a managed Windows/Intune deployment can activate the starter pack or a tenant pack.

## Company Secrets Limits

- A Company Secrets rule is a regular expression with optional context keywords and an exact-value allowlist. It has no semantic understanding; it can over-match or miss.
- Tenant packs are authored outside this repository. Privacy Guardrail can validate a pack's shape and signature, not whether its rules match the organization's policy.
- Severity only orders review items. It never auto-approves, blocks, or sends anything.
- A rule with a replacement template produces a fixed label with no original value to restore. A rule with an empty template uses the placeholder/vault path and can be restored when local restoration is enabled.
- The starter pack is deliberately generic. Review it before a managed deployment activates it for a team; it may flag text that is not sensitive to your organization. The Chrome extension does not activate it on its own.
- Company rules are available only while the native host reports a valid active pack. If the popup or options page reports a missing host, rejected pack, or invalid signature, company rules are not running.
- Managed deployment is Windows/Intune-only in this cycle.
- Company Secrets is not a data-loss-prevention system and does not provide a compliance guarantee. Review the pasted text before sending it.

Privacy Guardrail supports local review before sending. It does not guarantee perfect detection, prevention, or regulatory compliance.
