<!-- doc-face: internal -->

# Detection-Channels-Matrix (Kanal × Detektor × NER)

Stand: 2026-12-13. Abgeglichen mit Code, README und `docs/status/claim-matrix.md`.
Zweck: verhindern, dass ein Kanal mehr Detektion verspricht, als er tatsächlich hat.
Kanäle sind Auslieferungsformen der PGE-Produktfamilie; die Variantenübersicht steht in
`docs/strategy/produktvarianten.md`.

| Kanal | Laufzeit | Detektions-Engine | NER | Hinweise |
|---|---|---|---|---|
| **Browser-Extension** | Chrome/Edge MV3, TypeScript/Svelte | Rust/WASM (Pattern, Company Rules) + TS-Orchestrierung | **Ja**, Transformers.js im Offscreen-Document | NER-Spans werden extern an WASM übergeben; `crate/src/ner.rs` ist ein Stub (`detect_ner` leer, `is_model_loaded` false, „Phase 2 tract ONNX") |
| **Native Messaging Host** | Go, lokal | keine eigene PII-Detektion | Nein | Policy, signierte Regeln, Keystore, Audit/SIEM |
| **MCP-Server (A1)** | Node stdio | Rust/WASM | **Optional** (`PG_MCP_NER`), Default aus | `mcp-server/README.md`: Assistenz, kein Gate; metadata-only Fundstellen |
| **Claude-Code-Hook (A2)** | Node | ruft `pgscan` auf | Nein | PreToolUse, deny/allow, fail-closed; Bypass-Matrix dokumentiert |
| **Benchmark-Harness** | Node | volle TS-Pipeline inkl. NER | **Ja** | `benchmark/detection-harness.ts`; nicht für Produktion |
| **VS-Code-Plugin** | TypeScript | shared Engine | zu verifizieren | `vs-plugin/` ist in Arbeit (Status B0–B2); keine Aussage ohne Prüfung |
| **AI-Gateway-Plugin (V4, Spike)** | Node-Detektionsservice im Tenant + Gateway-Adapter (LiteLLM, Bifrost-Go-Shim) | Rust/WASM + TS-Orchestrierung | **Ja**, sofern der Detektionsservice mit NER betrieben wird | Kein Release; Evidenz: `docs/status/gateway-evidence-ledger.md`; Plan: `docs/strategy/gateway-plugin-umsetzungsplan.md` |

## Regeln für Aussagen

1. NER nur dort behaupten, wo sie tatsächlich läuft (Extension, Benchmark-Harness, Gateway-Detektionsdienst bei aktivem NER) – nicht pauschal für „das Produkt".
2. Am MCP-/Hook-Kanal klar sagen: Regex-basiert, Assistenz, kein Gate.
3. Byte-Offsets sind die kanonische Grenze (WASM); TypeScript konvertiert für die UI in Character-Indizes (`src/shared/text-offsets.ts`).
4. Jede Änderung an dieser Matrix braucht einen Code- oder Doku-Beleg; sie ist Teil der Claim-Pflege.
