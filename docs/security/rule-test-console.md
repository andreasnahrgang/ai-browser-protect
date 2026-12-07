<!-- doc-face: evidence -->
# Rule test console

The options page includes a local sample tester for company rules. Operators can
paste a synthetic text and see which active rules match, which placeholder would
be produced, and the rule ID. Nothing is uploaded, stored, or written to the
audit log.

## How it works

1. The operator enters a synthetic sample.
2. The options page sends a normal `DETECT_PII` request with
   `testConsole: true` to the background.
3. The background forwards it to the offscreen WASM matcher with the current
   settings.
4. The result is rendered locally: type, placeholder, rule ID, score, matched
   text.
5. The request is marked as a test, so the background does not write a
   `detection.*` audit event.

The sample exists only in the options page memory and the offscreen request. It
is not persisted in `chrome.storage`, not sent to the native host, and not sent
over the network.

## What the table shows

| Column | Meaning |
|---|---|
| Type | Effective label: built-in type or custom company label |
| Placeholder | `[LABEL_n]` that the normal replacement flow would use |
| Rule | Company rule ID, or `—` for built-in detectors |
| Score | Detector confidence |
| Match | The matched text from the synthetic sample |

At most 200 matches are rendered. The console does not alter the vault,
feedback, settings, or rule cache.

## Privacy

- Use synthetic examples, never real personal data. The sample is still visible
  on the options page and in browser memory.
- No network request is made by the test console.
- No audit event is written for a `testConsole` request.
- Detection still uses the packaged local model and the active company rules;
  no remote inference.
- Browser devtools can see the message payload, as with any extension page.

## Limits

- It is a detector preview, not a benchmark. A miss here is not a guarantee that
  the rule is wrong, and a hit is not a judgement that the text is sensitive.
- It uses the same WASM matcher as paste review, but not the vault replay or
  review-overlay filtering.
- The score is detector confidence, not a legal risk score.
- The console does not test policy delivery, signing, or lifecycle.

## Tests

- `tests/shared/rule-test-console.test.ts` — labels, placeholders, byte offsets,
  custom company labels, match cap.
- `tests/background/message-validation.test.ts` — options may send a detection
  request; other contexts remain restricted.
- `svelte-check` covers the card markup and model typing.
