<!-- doc-face: internal -->
# Reuse row 04 — permission justifications

## DFKI source and citation

- Upstream repository: https://github.com/dfki-dsa/pii-guardrail-browser-extension at commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`, `manifest.json` permissions (`storage`, `offscreen`, `tabs`, `alarms`) and the four host permissions (`chat.openai.com`, `chatgpt.com`, `claude.ai`, `gemini.google.com`).
- Upstream permission documentation: `docs/release/chrome-permissions.md` in this repository (public variant wording).
- Live DFKI store item: `mcfmihbghefbeeaapopamagaalkbanmp` (v0.5.2).

## Reuse and modification guidance

- The justification *topics* for `storage`, `offscreen`, `tabs`, `alarms` and the four host permissions are reusable; each prepared file re-states them against the current code and must be pasted as-is.
- Enterprise-only additions have **no upstream equivalent** and are new justification text: `nativeMessaging`, `scripting`, `optional_host_permissions` (`https://*/*`), and the `storage.managed_schema` declaration. Do not reuse the public claim that "the public build declares no optional host permissions" as if it described the Enterprise build; it is only context in the Enterprise-specific files.
- The `alarms` justification explains a non-obvious constraint: the service worker registers an alarm at top level, so removing the permission breaks worker load even when the feature is disabled.
- The `tabs` justification is limited to icon state and settings broadcast; do not claim it reads page content outside supported sites.
- `host-permissions.md` must keep the explicit contrast with `<all_urls>` and the custom-host rule (managed policy + per-origin user grant through optional hosts).
- `remote-code-statement.md` and `clipboard-statement.md` are Enterprise answers, not upstream text.

## Final 1:1 Enterprise text

- [storage.md](../permission-justifications/storage.md)
- [offscreen.md](../permission-justifications/offscreen.md)
- [tabs.md](../permission-justifications/tabs.md)
- [host-permissions.md](../permission-justifications/host-permissions.md)
- [alarms.md](../permission-justifications/alarms.md)
- [nativeMessaging.md](../permission-justifications/nativeMessaging.md)
- [scripting.md](../permission-justifications/scripting.md)
- [optional-host-permissions.md](../permission-justifications/optional-host-permissions.md)
- [storage-managed-schema.md](../permission-justifications/storage-managed-schema.md)
- [remote-code-statement.md](../permission-justifications/remote-code-statement.md)
- [clipboard-statement.md](../permission-justifications/clipboard-statement.md)

## Review notes

- Supporting note: [additional-permissions-policy-note.md](../reviewer-notes/additional-permissions-policy-note.md).
- Verify the exact permission list in the uploaded Enterprise manifest before pasting: the justification set must match it one-to-one.
