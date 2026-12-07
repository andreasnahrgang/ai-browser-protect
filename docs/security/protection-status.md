<!-- doc-face: evidence -->
# Page protection status and fail-closed

The content script derives one page-level protection state and shows it in the
status chip on every supported page. The same state answers the popup's
`GET_PAGE_PROTECTION_STATE` query indirectly through `composerMatch`.

## States

| Level | Meaning | User consequence |
|---|---|---|
| `protected` | A known composer was found and the detection pipeline is healthy | Pastes are reviewed locally before they reach the page |
| `degraded` | Protection works with a caveat: a generic composer, Local AI off/failed, low memory, CPU fallback, or the composer is not verified yet | Pastes are still reviewed, but with reduced coverage |
| `unprotected` | The extension is disabled, no message box was found, or fail-closed just blocked a paste | Text is not reviewed, or the paste was refused |

## Derivation order

`derivePageProtectionStatus` in `src/shared/page-protection-status.ts` applies
this order, first match wins:

1. `enabled === false` → `unprotected` / `extension-disabled`.
2. A fail-closed block happened on this page → `unprotected` / `paste-blocked`.
3. `composerMatch === 'none'` → `unprotected` / `composer-not-found`.
4. `composerMatch === 'generic'` → `degraded` / `generic-composer`.
5. A degraded model or memory reason from `deriveChipReason` → `degraded`.
6. `composerMatch === null` → `degraded` / `composer-unverified`.
7. Otherwise → `protected`.

A disabled extension or a missing message box outranks every model or memory
reason: those describe reduced detection, not an absent guard.

While the one-time critical Local AI modal is pending, the chip is suppressed
(`shouldSuppressPageChip`). The modal owns that surface; a green "Protection
active" chip behind it would contradict it. The chip returns when the modal is
dismissed and the next status arrives.

## Composer matching

`composerMatch` is one of:

| Value | Source |
|---|---|
| `adapter` | The site adapter resolved the composer; the intended case |
| `generic` | The adapter did not vouch for the target, but the paste target is a plausible composer (textarea or contenteditable); the paste is still reviewed |
| `none` | No message box was found, and reviewed text may have nowhere to land |

The chip's `composer-not-found` warning is cleared as soon as a later lookup
succeeds, including a lookup triggered by a paste aimed elsewhere on the page.

## Fail-closed

`failClosed` is a managed-policy option (default `false`) that closes the last
paste path the extension cannot review:

- A paste into a target the adapter owns is reviewed normally.
- A paste into a plausible composer is reviewed through the generic path.
- A paste into any other **editable** target (for example a bare
  `<input type="text">`) is blocked when `failClosed` is true: the event is
  cancelled, the chip shows `paste-blocked`, and no text is inserted.
- A paste into a non-editable element is ignored, as before.

Fail-closed does not intercept typing or drag-and-drop. It is a paste gate, not
a claim of non-bypassable oversight; that limitation is tracked in ADR 0003 and
the claim matrix.

Fail-closed is applied once settings (including managed policy) have loaded. A
paste that lands in the first moments after page load, before that read
completes, follows the public default (`false`). The window is short and the
content script already holds initial pastes for the normal review path, but it
is a real limit and is documented rather than hidden.

## Tests

- `tests/shared/page-protection-status.test.ts` — every level and the
  precedence order.
- `tests/content/paste-interceptor.test.ts` — fail-closed blocks an unverified
  editable target, lets it through when off, ignores non-editable targets, and
  still reviews a plausible composer.
- `tests/ui/page-status-chip.test.ts` — the chip renders the level and copy.
- `tests/shared/managed-policy.test.ts` — `failClosed` is validated and locked.
