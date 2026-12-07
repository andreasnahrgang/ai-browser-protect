<!-- doc-face: evidence -->
# Site adapter health

Each supported chat page reports whether its adapter still finds a composer.
The report is local, content-free metadata. A missing composer is the early
signal that a vendor changed its DOM and the page is running on the generic or
fail-closed path.

## What is reported

| Field | Meaning |
|---|---|
| `host` | Lowercase hostname |
| `adapter` | Adapter name (`ChatGPT`, `Claude`, `Gemini`, `Generic`, …) |
| `status` | `ok` or `missing-input` |
| `inputFound` | Whether `getInputElement()` returned a composer |
| `responseCount` | Response containers currently found |
| `userMessageCount` | User message containers currently found |
| `checkedAt` | Local epoch timestamp |

The content script reports at page start (after a short delay), every 60
seconds, and the options page can refresh the stored map. Reports are kept under
`pg_adapter_health`, newest per host, capped at 50 entries.

No prompt, response, placeholder, URL path, or user identifier is stored. The
hostname and adapter name are already known from the supported-site list.

## Reading it

- **`ok`**: the composer selector matched. Response count may be zero on a new
  conversation; that is not a failure.
- **`missing-input`**: the adapter did not find a composer. The page falls back
  to the generic/plausible-composer path, and fail-closed applies if enabled.
- **Stale > 24 h**: the page has not been opened recently; the report is a
  historical snapshot, not live state.

The first `missing-input` transition per host writes an `error` audit event with
`errorCode: adapter-input-missing`. Repeated reports do not duplicate it. The
event contains no page content.

## Options card

`Site adapter health` lists the stored reports, their status, counts, and check
time. It is read-only; there is no remote health check and no upload.

## Limits

- A report only exists after the page has been opened with the extension
  active. A machine that never visits a site has no row.
- The canary checks the composer, not every response selector. A broken
  response selector with a working composer still reports `ok`; response counts
  are informational.
- A selector can match the wrong element; "input found" is not proof of correct
  composer behavior. The page status chip and review flow remain the runtime
  checks.
- Users can reset extension storage, and local tools can edit reports. Treat
  them as diagnostics, not attestation.
- Custom hosts use the generic adapter and therefore do not validate a
  site-specific selector contract.

## Tests

- `tests/shared/adapter-health.test.ts` — ok/missing reports, stale detection,
  stored-map sanitizing.
- `tests/background/message-validation.test.ts` — content-only health reports.
- `tests/content/new-site-adapters.test.ts` — selector adapters find their
  composer/response fixtures.
