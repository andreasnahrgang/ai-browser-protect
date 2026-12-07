<!-- doc-face: external -->
# Managing Local Data

Privacy Guardrail stores its data in Chrome extension local storage for your browser profile. The project does not collect this data.

## What May Be Stored

Depending on enabled features and usage, local storage can include:

- extension settings
- placeholder maps for supported conversations
- identity vault records
- replacement mode choices
- allowlist and blocklist entries
- local feedback or correction logs

This data can include original sensitive text because placeholder restoration needs a local mapping from placeholders or synthetic values back to the original value.

## Identity Vault

The identity vault keeps consistent replacements across supported conversations and providers. For example, the same name can resolve to the same placeholder or synthetic value on `chatgpt.com`, `chat.openai.com`, `claude.ai`, and `gemini.google.com`.

Vault records are stored locally in the browser profile. They are not placed in Chrome sync storage by this project.

### Vault encryption

You can encrypt the vault in the options page. When enabled, records are stored as an AES-256-GCM envelope, and the data key is wrapped with a key derived from your passphrase. The passphrase is never stored. The unwrapped data key is held only in browser session storage while the vault is unlocked, and it is cleared when you click **Lock now** or when the browser session ends.

If the native messaging host is installed, you can enable **OS unlock**. The data key is then protected by DPAPI on Windows, Keychain on macOS, or libsecret on Linux, and you can unlock without a passphrase on the same user/profile. The passphrase remains a fallback.

There is no recovery key. If you lose the passphrase and cannot unlock through the OS keystore (for example on another machine or profile), the vault cannot be decrypted; the only option is **Reset vault**, which deletes the records and the OS entry. Export a JSON backup before enabling encryption if the records matter, and treat that export as sensitive because it is plaintext.

When the vault is locked, the extension cannot view or add vault records. Pastes on supported pages fall back to the per-conversation replacement map for that page, and previously filed vault tokens cannot be restored until you unlock the vault again.

## Feedback Logs

When correction or feedback features are enabled, the extension may keep local records used to adjust detection behavior. These records are local and are not used for training by this project unless you separately create and contribute a sanitized sample outside the extension.

## Audit Log

The extension keeps a local audit log of event metadata when auditing is enabled. Events contain event type, counts, setting names, rule identifiers, fixed reason/error codes, timestamps, and pseudonymous HMAC identifiers. They never contain prompt text, response text, original values, or rule patterns. The log is hash-chained and checked against an HMAC checkpoint; the options page can verify it and export it as JSON. There is no SIEM forwarding and no network egress.

By default the log keeps 90 days and at most 10,000 entries. Both can be changed in the options page or locked by managed policy. Clearing the log removes it together with its HMAC key and identity seeds. Exported JSON files are outside the extension's control and contain pseudonymous activity metadata.

## Clearing Local Data

Use the extension options page for available controls such as clearing feedback, clearing stored mappings, or managing vault records. Removing the extension from Chrome also removes extension-owned local storage for that browser profile.

Before sharing screenshots, bug reports, logs, or exported diagnostics, remove real personal data, secrets, private prompts, private responses, and private documents.

## Export Concepts

Future diagnostics may exist as user-initiated local exports. An export should only leave your browser after you deliberately create it and choose to share it. Public issue reports should use synthetic or sanitized examples.
