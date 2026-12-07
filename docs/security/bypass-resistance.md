<!-- doc-face: evidence -->
# Bypass resistance

Enforcement is only meaningful if the obvious non-paste paths are covered too.
This page lists what the content script intercepts, what it deliberately leaves
alone, and how warn/block modes apply.

## Covered paths

| Path | Handling |
|---|---|
| Paste (keyboard, context menu, programmatic paste event) | The existing capture-phase `paste` listener reviews the text before insertion. |
| Drop | A capture-phase `drop` listener takes `text/plain`, prevents the default insertion, and runs the same review flow. |
| IME composition | A capture-phase `beforeinput` listener sees `insertCompositionText` / `insertFromComposition`. |
| Context-menu paste | Chrome dispatches a normal `paste` event, so it goes through the same listener. |

All reviewed paths share the enforcement modes:

- `assistive`: review, replace, or paste the original on request.
- `warn`: require explicit confirmation before the original.
- `block`: refuse the original; replace or cancel.

A drop or paste with no detected PII is inserted normally. A drop or paste with
PII opens the review overlay.

## IME behavior

IME text is not clipboard text and cannot be reviewed before composition
without breaking the input method. The content script therefore enforces at the
`beforeinput` boundary:

| Mode | IME behavior |
|---|---|
| `assistive` | Allowed, no warning. |
| `warn` | Allowed, with a throttled warning indicator (once per 10 seconds) and an audit event. |
| `block` | Composition into a verified/plausible composer is prevented; the user is told to paste and review instead. |

Blocking IME is intentionally coarse. It is a policy control for high-sensitivity
tenants, not a claim that all typed text is inspected.

## Fail-closed

With `failClosed` enabled, a drop or paste into an editable target that cannot
be tied to a verified or plausible message box is blocked, even if it would
otherwise be a stray paste. The page status reports the blocked lookup.

## Audit

Metadata-only events:

| Reason | Meaning |
|---|---|
| `bypass-blocked-ime` | Block mode refused IME composition; severity `critical` |
| `bypass-warning-ime` | Warn mode allowed IME composition after warning |
| `enforcement-block` | Block mode refused an original paste |
| `review-paste-original` / `explicit-cancel-paste-original` | Original paste after review/cancel |

No text, composition buffer, or dropped payload enters the audit log.

## What is still not covered

- **Typing**: ordinary keystrokes are not reviewed. Blocking all typing would
  make the product unusable and is out of scope for this control.
- **Drag-and-drop of files/images**: only `text/plain` drops are reviewed.
- **Other apps/browsers, other profiles, extension disabled**: client-side
  controls cannot stop these.
- **Page scripts that insert text directly** into the composer without a
  paste/drop/beforeinput event.
- **Browser autofill, spellcheck replacements, or dictation** that do not
  produce the intercepted events.
- **Rich editors that ignore `beforeinput` cancellation** can still accept IME
  text; the status chip and audit warn do not make that text reviewed.

The product remains assistive. These controls reduce accidental bypasses; they
do not make the client non-bypassable.

## Tests

- `tests/content/paste-interceptor.test.ts` — paste hold, drop review, IME block
  and warn, fail-closed drop, composer target handling.
- `tests/shared/enforcement.test.ts` — mode and per-site resolution.
- `tests/ui/overlay-cancel.test.ts` — overlay keep-open/close behavior when the
  original paste is refused or allowed.
- `docs/security/enforcement-modes.md` — mode semantics and policy locking.
