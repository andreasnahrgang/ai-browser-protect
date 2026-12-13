<!-- doc-face: internal -->

# LiteLLM spike results (2026-12-10)

Status: spike only, no production code. G0 and G1 are fulfilled by owner declaration (ADR 0019); the evidence stays with the owner.

## Setup

- LiteLLM OSS proxy 1.113.2 (`litellm[proxy]` in `.venv`), Presidio guardrail hook.
- PGE gateway service on `127.0.0.1:8787` with `PG_GATEWAY_NER=transformers`
  (BardsAI NER, q4f16 on CPU in the Node build).
- Mock OpenAI upstream on `127.0.0.1:4010` (`mock-upstream.mjs`): JSON responses,
  SSE content, and SSE tool-call deltas with PII in the arguments.
- `config.yaml`: `pre_call` MASK for EMAIL_ADDRESS/PERSON/ORGANIZATION/LOCATION plus a
  `post_call` output guardrail with `apply_to_output: true` (MASK EMAIL_ADDRESS/PERSON).
- `config-block.yaml`: `pre_call` BLOCK for EMAIL_ADDRESS/PERSON.

## Results

| # | Scenario | Observed |
| --- | --- | --- |
| A | Non-streaming, German text, real NER | Upstream received `Bitte kontaktiere <EMAIL_ADDRESS>, <PERSON> von der <ORGANIZATION> in <LOCATION>.` |
| B | Streaming content | Input masked; the streamed client output was also masked: `Kontakt: <EMAIL_ADDRESS>, <PERSON>.` |
| C | Streaming tool call | Tool-call arguments masked: `{"email":"<EMAIL_ADDRESS>","name":"<PERSON>"}` |
| D | BLOCK | HTTP 400 `Blocked entity detected: EMAIL_ADDRESS by Guardrail: pge-presidio-block.` |
| E | Guardrail unreachable (gateway stopped) | HTTP 500 `Presidio PII analysis failed: ClientConnectorError`; the request was not forwarded (fail-closed), but an internal error is returned |

Notes:

- The known streaming tool-call PII gap (fixed upstream in 1.113.0rc1) is not reproducible in 1.113.2.
- E shows fail-closed behaviour by default. A deliberate fail-open mode would need explicit
  configuration and should not be used for regulated traffic.

## Version matrix

| LiteLLM version | Tested | Presidio hook tier | Notes |
| --- | --- | --- | --- |
| 1.113.2 | yes | OSS (no license error observed) | Scenarios A–E |
| 1.112.4 | yes | OSS (no license error observed) | Input masking and streamed tool-call output masking |
| 1.113.0 | yes | OSS (no license error observed) | Input masking and streamed tool-call output masking |

No claim for versions outside this table. Details: `VERSION-MATRIX.md`.

## Limits of this spike

- One request per scenario; no load or latency measurement through LiteLLM.
- Offset assertions only via visible masking; no programmatic span comparison.
- Error behaviour tested only for an unreachable guardrail; timeouts, gateway 5xx, and
  partial streams are untested.
- Only the Presidio hook path was tested; the custom guardrail callback (path B) is not prototyped.
- The OSS/Enterprise tier boundary is not finally proven.
- Only `MASK` and `BLOCK` were exercised; other entity/action combinations are untested.

## Next steps

1. Load and latency measurement through LiteLLM (p95 incl. the guardrail round-trip) — no load test yet.
2. Remaining error matrix (gateway 5xx, partial streams); timeout behaviour is documented in `VERSION-MATRIX.md`.
3. Path B (custom guardrail callback) only if the OSS tier boundary blocks path A.
4. Design partner pilot (Spur 2).

## Reproduce

The E2E run is scripted: `npm run test:litellm`.

```bash
# terminal 1: gateway with real NER
PG_GATEWAY_NER=transformers node dist-gateway/gateway-service/src/server.js

# terminal 2: mock upstream
node gateway-service/adapters/litellm/spike/mock-upstream.mjs

# terminal 3: LiteLLM
.venv/bin/litellm --config gateway-service/adapters/litellm/spike/config.yaml --port 4000

# terminal 4: MASK
curl -s http://127.0.0.1:4000/v1/chat/completions \
  -H 'authorization: Bearer sk-litellm' -H 'content-type: application/json' \
  -d '{"model":"mock-gpt","messages":[{"role":"user","content":"Bitte kontaktiere max@example.com und Anna Müller von der Beispiel GmbH in Berlin."}]}'

# BLOCK variant: start LiteLLM with config-block.yaml instead
```
