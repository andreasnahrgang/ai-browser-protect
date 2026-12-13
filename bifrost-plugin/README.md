<!-- doc-face: internal -->

# Bifrost plugin (V4)

Status: **implemented** as a thin Go shim (2026-12-12). See
`docs/developer/bifrost-plugin-design.md` for the solution and its limits.

- Interface: Bifrost `BasePlugin` (`GetName`, `Cleanup`) and `LLMPlugin`
  (`PreRequestHook`, `PreLLMHook`, `PostLLMHook`), loaded by
  `framework/plugins/soloader.go`.
- Behavior: `PreLLMHook` sends chat input text to the Privacy Guardrail gateway
  (`POST /v1/anonymize`) and writes the masked text back. Any service error
  aborts the request (fail closed).
- Config: `PG_GATEWAY_URL`, `PG_GATEWAY_TOKEN`,
  `PG_GATEWAY_REQUEST_BUDGET_MS`.
- Build (Go 1.27.4, CGO):
  `CGO_ENABLED=1 go build -buildmode=plugin -o pge-bifrost.so .`
  with `.bifrost/` checked out at the pinned Bifrost revision.
- Verified: the built `.so` opens via an external stdlib verifier and exports
  all symbols the loader looks up.
- Not implemented yet: response restore (needs the mapping id per request),
  MCP hook, batching, build-matrix CI.

Non-goals: no Bifrost fork, no Windows support, no compatibility claim without
a tested version matrix.
