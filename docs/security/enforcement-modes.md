<!-- doc-face: evidence -->
# Enforcement modes and per-site policy

Enforcement decides what happens when the review overlay detects personal data.
The default mode is `assistive`; managed policy can lock a stricter mode and
override it per host.

## Modes

| Mode | Behavior |
|---|---|
| `assistive` | Review, replace, or paste the original on request. Current beta behavior. |
| `warn` | Review, then require an explicit confirmation before pasting the original. Cancel returns to the review overlay. |
| `block` | Review and replacement only. The original paste is refused; canceling the scan never pastes it. |

Replacing detected items with placeholders is allowed in every mode. The mode
only gates the **original** text.

## Severity locks for company rules

Company rules deployed by an administrator can carry a severity (`high`,
`medium`, or `low`). Since 0.6.0 the review overlay treats `high` as
policy: the span is preselected and cannot be deselected, retyped, or
dismissed. Managed policy `companySecrets.enforceSeverity` (`high`, the
default, or `medium`) widens the lock to medium-severity rules. Matching
itself is unchanged — severity never selects or ranks detections — and
pasting the original text remains the explicit way out, subject to the mode
table above.

## Per-site policy

```json
{
  "enforcementMode": "warn",
  "siteEnforcement": {
    "chatgpt.com": "block",
    "claude.ai": "warn",
    "gemini.google.com": "assistive"
  }
}
```

- Keys are exact lowercase hostnames; no scheme, path, port, or wildcard.
- `sub.chatgpt.com` and `evil-chatgpt.com` do not match `chatgpt.com`.
- Unknown hosts use `enforcementMode`.
- The map is policy-delivered; the options page only edits the default mode.

## Policy locking

Managed policy wins over local settings. When `enforcementMode` is
policy-controlled, the options select is disabled and `saveSettings` drops local
writes to it. `siteEnforcement` is policy-only and has no local control.

Signed policy bundles and Chrome managed policy both flow through the same
validator, so a signed bundle can lock the mode as well.

## Audit

Overrides are audit metadata only:

| Reason | When |
|---|---|
| `review-paste-original` | Assistive/warn user pasted the original from the review overlay |
| `review-empty-confirm` | User confirmed with every item unchecked |
| `explicit-cancel-paste-original` | User chose to paste after canceling detection |
| `enforcement-block` | Block mode refused an original paste; severity `critical` |

The audit event contains counts and a fixed reason code, never text.

## Scope and limits

- This is a client-side control. A user can type instead of pasting, use another
  browser/profile, or disable the extension. Block mode is not a network DLP.
- Only paste into supported sites is enforced. Typing, drag-and-drop, IME, and
  context-menu paste remain outside the current paste gate (ADR 0003).
- `warn` uses a local modal; it does not require a second person or a reason
  field. Override-with-reason is a separate feature (D9).
- Site matching is exact-host only. Wildcards and path scopes are deliberately
  not supported yet.
- The options select controls the default mode; per-site entries are editable
  only through managed policy or a signed bundle.

## Tests

- `tests/shared/enforcement.test.ts` — default/site resolution, exact-host
  matching, invalid maps, warn/block helpers.
- `tests/shared/managed-policy.test.ts` — mode enum and per-site validation.
- `tests/ui/overlay-cancel.test.ts` — overlay callback teardown behavior.
- `tests/content/*` — paste review paths (mode-specific modal behavior is
  exercised through the shared helpers and content integration).
