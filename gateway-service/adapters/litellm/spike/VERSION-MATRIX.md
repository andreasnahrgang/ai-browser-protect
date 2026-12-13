<!-- doc-face: internal -->
# LiteLLM version matrix and timeout behavior (spike)

Status: spike evidence, not a compatibility claim. Only the Presidio hook path was
tested, with the PGE gateway facade as analyzer/anonymizer.

## Tested versions

| LiteLLM | Input masking (non-stream) | Streamed tool-call output | Timeout |
| --- | --- | --- | --- |
| 1.112.4 | NER + regex masked before upstream | raw 0 / masked 1 (email, person) | not run |
| 1.113.0 | same | raw 0 / masked 1 | not run |
| 1.113.2 | same | raw 0 / masked 1 | HTTP 500 after 2.2 s with `timeout: 2` |

Versions were installed in the project `.venv` one at a time and restored to 1.113.2
afterwards. No claim is made for versions outside this table.

## What was observed

- Input masking of EMAIL_ADDRESS, PERSON, ORGANIZATION and LOCATION was identical
  across the three versions (`<EMAIL_ADDRESS>`, `<PERSON>`, `<ORGANIZATION>`,
  `<LOCATION>` reached the mock upstream).
- Output masking of streamed tool-call arguments worked in all three versions: the
  client SSE contained no raw email or person value and one masked occurrence each.
  The historical streaming tool-call PII bug was not reproducible.
- The Presidio hook has no `fail_open` option. Guardrail errors propagate as errors:
  with the gateway stopped the request failed with HTTP 500
  (`Presidio PII analysis failed: ClientConnectorError`), and with a hanging analyzer
  plus `timeout: 2` it failed after 2.2 s (`Presidio PII analysis failed: TimeoutError`).
  Requests are not forwarded unmasked in either case.

## Limits

- One request per scenario, no load or concurrency measurement.
- No retry/5xx matrix, no per-version config differences beyond the guardrail mode.
- Tier boundary (OSS vs. enterprise) is not finally established.
- The timeout is only applied when `self.timeout` is numeric; it is passed as
  `aiohttp.ClientTimeout(total=...)` to the analyze and anonymize calls.

## Reproduce

See `RESULTS.md` in this directory for the service setup and commands. The timeout
run used a hanging analyzer on 127.0.0.1:8788 and `timeout: 2` in the guardrail
`litellm_params`.
