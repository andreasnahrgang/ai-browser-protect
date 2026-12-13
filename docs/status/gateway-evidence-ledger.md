<!-- doc-face: internal -->

# Gateway variant (V4) evidence ledger

Status: 2026-12-13. One row per claim we may make about the AI gateway variant.
A claim is only supported at the level of the evidence listed here.

| Claim | Evidence | Status |
| --- | --- | --- |
| Detection runs as a tenant-local HTTP service | `gateway-service/src/server.ts`, `docs/strategy/gateway-plugin-umsetzungsplan.md` | Implemented (spike) |
| The service reuses the shared WASM engine | `gateway-service/src/server.ts` imports `mcp-server/src/engine.ts` | Implemented |
| Real NER runs in the service | `tests/gateway-service/ner-node-config.test.ts`, smoke run (PERSON/ORG/LOCATION), `gateway-service/conformance/gateway-ner-golden.json` | Verified on reference hardware |
| Presidio-compatible facade | `docs/developer/gateway-presidio-compatibility.md`, `tests/gateway-service/presidio-contract.test.ts` | Verified for the listed surface only; live comparison on three texts showed identical offsets and response shape (Presidio also returns overlapping detections); benchmark on 6 texts: exact 9 / ours 10 / presidio 15 → precision vs Presidio 90 %, recall 60 %; no full-parity claim |
| Reversible round-trip / vault | `gateway-service/src/{vault,stream-restorer,sse-restorer,server}.ts`, `tests/gateway-service/{vault,stream-restorer,sse-restorer,restore-stream}.test.ts` | Implemented in-memory (AES-256-GCM, per-tenant HKDF, TTL, eviction, `/v1/restore`, `/v1/restore/stream`, `/v1/restore/sse`); external KMS and adapter wiring open |
| LiteLLM guardrail integration | `gateway-service/adapters/litellm/spike/RESULTS.md` | Spike verified with a mock upstream |
| LiteLLM version compatibility | `gateway-service/adapters/litellm/spike/VERSION-MATRIX.md` | 1.112.4, 1.113.0, 1.113.2; no claim beyond the table |
| Bifrost Go plugin | `bifrost-plugin/{go.mod,main.go}`, `docs/developer/bifrost-plugin-design.md` | Built and loadable against Bifrost `1b9b36d` / Go 1.27.4 (external `plugin.Open` verifier); fail-closed verified in the real host (gateway stopped: no upstream call; gateway running: upstream received `Kontakt: [EMAIL_1] und [PERSON_1]`); no build matrix, no response restore, no MCP hook, no Windows |
| Fail-closed on guardrail errors | VERSION-MATRIX (timeout → HTTP 500), RESULTS (unreachable gateway → HTTP 500) | Observed; no `fail_open` option in the Presidio hook |
| NER quality | `docs/status/gateway-ner-quality.md` | Measured once on OpenPII: P 40.3 / R 65.6 / F1 49.9; label-space mismatch caveat |
| NER latency | `npm run bench:gateway-ner` (5 runs) | p95 ≈ 148 ms, 1 KiB max 156 ms; 300 ms gate with margin |
| Nightly measurement | `.github/workflows/gateway-nightly.yml` | Configured, not yet run on GitHub |
| Design partner demand | `docs/adr/0019-eigentuemererklaerung-g0-g1.md` | G0/G1 fulfilled by owner declaration 2026-12-12; partner documents are not in the repo |
| No PII in service logs | metadata-only logging in `server.ts` | By construction; not independently audited |
| Windows support | none | Not supported for the Go plugin path; the service is Linux containers |

## Not claimable yet

- "Presidio-compatible" without the surface qualifier.
- "LiteLLM-compatible" without a version.
- "Certified", "compliant", "non-bypassable", "every LLM call".
- "Device-local" for the gateway variant: the claim is tenant-local.
