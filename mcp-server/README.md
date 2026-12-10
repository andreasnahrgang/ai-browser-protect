# Privacy Guardrail — MCP-Server (A1, stdio)

Lokaler stdio-MCP-Server, der die Engine der Extension (Rust/WASM, kein
Netz-Egress) für CLI-Agenten erreichbar macht: erkennt personenbezogene Daten
in Text und Dateien, ersetzt sie durch typisierte Platzhalter und liefert
Policy-Entscheidungen (assistive/warn/block → review/confirm/block).

**Assistenz, kein Gate.** Der Server wirkt, wenn der Agent ihn ruft. Er
erzwingt nichts; deterministische Gates (Hooks, `pgscan`) folgen ab GA2
(ADR 0014). Offsets in den Fundstellen sind UTF-8-Bytes
(`schemas/engine.contract.md`).

## Tools

| Tool | Input | Output |
|---|---|---|
| `scan_text` | `text`, optional `minConfidence`, `companyRules` | metadata-only Fundstellen: Typ, Byte-Offsets, Score, Source, Counts, Laufzeit — nie Originalwerte |
| `scan_files` | `paths` (≤ 50), Budgets (Env) | pro Datei Fundstellen wie oben; `partial: true` bei abgeschnittener Datei, `truncated: true` bei überschrittenem Zeitbudget |
| `redact` | `text` | redigierter Text mit `[EMAIL_1]`-Platzhaltern (gleicher Wert → gleicher Platzhalter je Aufruf), Ersetzungs-Counts |
| `policy_check` | `text`, optional `enforcementMode`, `minConfidence`, `companyRules` | Modus + Entscheidung (`allow\|review\|confirm\|block`), Fundstellen, Schwere-Grad, Begründungen — ohne Originalwerte |

`policy` (Tool-Parameter oder Env-Datei) nutzt die relevanten Felder aus
`schemas/managed-policy.json`: `enforcementMode`, `minConfidence`,
`companyRules` (`WasmCompanyRule[]`, `schemas/engine.contract.md`). Der
Tool-Parameter überschreibt die Env-Datei feldweise.

## Betrieb

```
npm run build:wasm   # einmalig: Engine bauen (crate/pkg für Web, crate/pkg-node für Node)
npm run build:mcp    # TypeScript → dist-mcp
npm run start:mcp    # stdio-Server
npm run test:mcp     # Contract- + Härtungs-Tests
```

Registrierung (Beispiel Claude Code, `mcpServers`):

```json
{
  "mcpServers": {
    "privacy-guardrail": {
      "command": "node",
      "args": ["dist-mcp/mcp-server/src/server.js"],
      "cwd": "<repo>"
    }
  }
}
```

Env: `PG_MCP_WASM_DIR` (Basis-Verzeichnis mit `pkg/` bzw. `pkg-node/`,
Default: Repo-Wurzel; bevorzugt wird `pkg-node/`),
`PG_MCP_POLICY` (Policy-JSON), `PG_MCP_MAX_FILE_BYTES` (Default 1048576),
`PG_MCP_SCAN_BUDGET_MS` (Default 5000). Der Server schreibt nur auf stderr
und nur metadata-only Meldungen.

## Latenzprotokoll (p95, GA1)

Jeder Tool-Aufruf schreibt eine metadata-only Perf-Zeile auf stderr
(`[pg-mcp] perf {"tool":"scan_text","ms":12,"ok":true,"warm":true}`), der
einmalige Engine-Start eine Zeile mit `event":"engine_init"`. Werte dazu:
nur Tool, Laufzeit, ok, warm — keine Texte, keine Pfade.

Für den Pilot-Betrieb optional `PG_MCP_LOG_FILE` setzen: dieselben Zeilen
werden lokal in diese Datei appended (fail-open — ein nicht beschreibbares
Log bricht den Server nicht). Auswertung:

```
node scripts/latency-report.js <log-datei|->   # p50/p95/max je Tool (warm)
```

Der erste Aufruf nach dem Start (warm=false) enthält den Engine-Init und
wird separat ausgewiesen, nicht in die Perzentile gemischt.

## Klebe-Texte für Agent-Projektdateien

CLAUDE.md / AGENTS.md:

```md
- Before sending text with potential personal data to any tool or prompt,
  call privacy-guardrail `scan_text` (or `scan_files` for local files).
- Use `redact` to replace detected personal data with typed placeholders
  before including the text in a prompt.
- When unsure, call `policy_check` and follow its decision.
- scan/policy results are metadata-only; original values are never returned.
```

## Grenzen (dokumentiert)

- NER-Provider ist in A1 aus (Regex-Stufe der Engine); NER on-demand ist ein
  Folgeschritt (ADR 0014).
- Falsch-Positiv/Negativ sind ein Kalibrierungsthema (`minConfidence`), kein
  Nachweis-Problem; Laborkorpus-Analysen: `benchmark/`.
- Guard-Abdeckung: `mcp-server/src` läuft ohne Netz-Egress
  (`scripts/check-privacy-boundary.js` deckt das Verzeichnis ab).
- Der Agent entscheidet, ob er die Tools ruft (Assistenz, kein Gate);
  Eingaben des Agenten bleiben in dessen Transkript — das ist der
  dokumentierte Rest, den ab GA2 Hooks adressieren.
