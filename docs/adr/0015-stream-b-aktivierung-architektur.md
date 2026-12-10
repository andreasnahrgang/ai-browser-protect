<!-- doc-face: internal -->
# ADR 0015 — Stream B aktiviert; Architektur der VS-Code-Extension

- Status: Angenommen, 2026-12-10
- Bezug: [ADR 0014](0014-mcp-server-stream.md) (B zurückgestellt) · Bauplan [docs/plans/vs-code-extension-bauplan.md](../plans/vs-code-extension-bauplan.md) · Eigentümer-Anweisung 2026-12-10 („setze den Bauplan um")

## Entscheidung

1. **Stream-B-Aktivierung:** Der Eigentümer ordnet die Priorität ausdrücklich um; der Rückstellungsvorbehalt für B aus ADR 0014 wird aufgehoben. B0/B1 starten parallel zur Feld-Phase des MCP-Servers (A1). Die Kill-Kalender beider Streams bleiben unverändert aktiv (GA2+8 Wochen, GB2+8 Wochen). Zwei Kanäle teilen sich Engine, Vertrag und Guard-Kette; das ist eine bewusste Parallelführung, keine Aussetzung der Kill-Disziplin. *(Kill-Kalender aufgehoben per [ADR 0016](0016-eigentuemerentscheidungen-2026-12-10.md), 2026-12-10; G0-B gilt dort als erfüllt.)*
   - G0-B (zwei Pilot-Commits mit nachweisbarem VS-Code/Copilot-Alltag) bleibt eine Eigentümer-Deklaration; schriftliche Fixierung analog dem Muster in ADR 0014 nachholen. *(Erfüllt per ADR 0016, 2026-12-10.)*
2. **Architektur (Bauplan §2 wird verbindlich):**
   - Editor-Pfad: WASM **in-process** — `crate/pkg-node` via `require` im Extension-Host, Modul-Reuse aus `mcp-server/src` (engine/findings/policy/redact/perf). Beweisführung: derselbe Pfad treibt den MCP-Server (13/13 Tests).
   - Gates: `pgscan`-CLI (Copilot-Hooks, Pre-Commit, CI) — nicht der Editor-Prozess.
   - Eine Engine, ein Vertrag: [`schemas/engine.contract.md`](../../schemas/engine.contract.md); Änderungen nur additiv, Bruch = Cargo-Bump + beide Testsuiten.
   - MCP-Delivery: der bestehende A1-stdio-Server wird per `vscode.lm.registerMcpServerDefinitionProvider` (GA seit VS Code 1.102) registriert; Forks erhalten Config-Snippets (`.cursor/mcp.json`, `.devin/mcp_config.json`).
   - Keine proposed APIs. Paste-Redaktion (`DocumentPasteEditProvider`) bleibt B2.3-Spike; „blockt Paste" bleibt als Claim verboten.
3. **WASM-Lokalisierung im .vsix:** Der Activation-Code setzt `PG_MCP_WASM_DIR` auf das gebündelte Verzeichnis; `mcp-server/src/engine.ts` wird dafür nicht verändert.

## Messwerte (Spike B0.1)

Befehl: `node vs-plugin/spike/latency-spike.mjs` (macOS, Node v22, Release-Builds von `crate/pkg-node` und `crate/target/release/pgscan`; je Probe 100 In-Process-Läufe und 20 CLI-Spawns, warme Engine). Proben: synthetisches Protokoll, 5,0 KB / 6 Funde, 47,6 KB / 6 Funde, 49,6 KB / 48 Funde.

| Probe | Funde | In-Process p50 | In-Process p95 | `pgscan`-Spawn p50 | Spawn p95 |
|---|---|---|---|---|---|
| 5,0 KB | 6 | 2,7 ms | 2,8 ms | 8,0 ms | 8,2 ms |
| 47,6 KB | 6 | 143,6 ms | 168,3 ms | 128,1 ms | 135,8 ms |
| 49,6 KB | 48 | 1157,4 ms | 1208,4 ms | 1023,0 ms | 1071,0 ms |

Einordnung: Der In-Process-Pfad spart den Prozessstart und ist auf typischen kleinen Dateien rund dreimal schneller als ein `pgscan`-Spawn; bei großen Dateien dominiert die Erkennung selbst, und beide Wege liegen dort im Prozentbereich beieinander (eine Engine, ein Vertrag). Das 150-ms-Budget des Save-Pfads ist mit der aktuellen Engine nur bis etwa 40 KB und wenigen Fundstellen erreichbar — die Kosten wachsen überproportional mit Textgröße und Fundzahl (über 20 ms je Fund bei 50 KB), der 1-MiB-Cap aus dem Bauplan ist daher kein Budget-Cap; engere Save-Pfad-Grenze, NER aus und inkrementelles Scannen bleiben Pflicht.


## Konsequenzen

- `vs-plugin/src` tritt ab Tag 1 in `scripts/check-privacy-boundary.js` (SOURCE_DIRS) und in die Guard-Kette ein.
- Kanalbezogene „blockt"-Claims („PreToolUse-Deny") bleiben bis GB2 gesperrt; VS-Plugin-Claims folgen der Claim-Matrix im Bauplan §4.
- Laufende Weiterentwicklung und Maintenance beider Kanäle werden prominent im Repository dokumentiert (docs/status/, verankert im Repository-README; siehe die dortigen Weiterentwicklungs-Dokumente).
