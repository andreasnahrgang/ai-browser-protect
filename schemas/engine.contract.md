# Engine-Vertrag (Grenzmodul Rust/WASM ↔ Konsumenten)

Bezug: `docs/strategy/mcp-server-konzept-report.md` §5 (S0.2a), ADR 0014.
Grenzmodul: `crate/src/lib.rs` (wasm-bindgen, `--target web` für die
Extension in `crate/pkg`, `--target nodejs` für Node-Konsumenten in
`crate/pkg-node`). Konsumenten:
Extension-Offscreen (`src/offscreen/wasm-bridge.ts`) und MCP-Server
(`mcp-server/src/engine.ts`). Der Vertrag beschreibt die JSON-IO der
Engine-Grenze; beide Konsumenten halten ihn ein, geprüft durch
Contract-Tests (Rust-seitig `crate/src/types.rs`, Node-seitig
`tests/mcp-server/engine.contract.test.ts`).

## Exporte

| Export | Input | Output |
|---|---|---|
| `init()` | — | — (Reserve) |
| `detect_pii(text, config_json)` | `text: string` (UTF-8), `config_json: ''` oder `Partial<PipelineConfig>` | JSON-Array `PiiSpan[]` |
| `detect_pii_with_external_spans(text, config_json, external_spans_json)` | wie oben plus NER-Spans (`PiiSpan[]`) | JSON-Array `PiiSpan[]` |
| `update_company_rules(rules_json)` | `WasmCompanyRule[]` (leeres Array löscht alle Regeln) | `{"success":true,"applied":n}` oder `{"success":false,"errors":[…]}` |
| `is_ner_ready()` | — | `bool` |
| `default_config()` | — | `PipelineConfig` (JSON) |

## PipelineConfig (Overrides, alle optional)

`min_confidence` (f64, Default 0,5) · `context_boost` (f64, Default 0,15) ·
`context_window` (usize, Default 5) · `ner_enabled` (bool, Default false).
Ungültiges JSON → Defaults.

## PiiSpan (Output)

`start` (Byte-Offset, inklusiv) · `end` (Byte-Offset, exklusiv) ·
`entity_type` (SCREAMING_SNAKE; Werte siehe `src/shared/message-types.ts`,
derzeit 20) · `score` (0..1) · `text` (Originalwert) · `source`
(`regex|ner|manual`) · optional `rule_id`, `custom_entity_type`,
`display_label`, `severity`.

**Offsets sind UTF-8-Byte-Offsets, keine UTF-16-Indizes.** Konsumenten
konvertieren für JS-Strings (`mcp-server/src/findings.ts`, Funktion
`byteSpansToUtf16`).

## Metadata-only-Regel (GA1-Kernbeweis)

Das Feld `text` verlässt die Engine-Grenze nur in Richtung Redaktion
(Ersetzen durch typisierte Platzhalter). Scan- und Policy-Ausgaben bestehen
aus `entity_type`, Offsets, `score`, `source`, `rule_id`, `severity` und
Counts — ohne Originalwerte. Prüfung:
`tests/mcp-server/tools.test.ts` („kein Originalwert in irgendeinem
Response-Feld von scan_text/scan_files/policy_check").

## WasmCompanyRule (Input `update_company_rules`)

`id` (Pflichtfeld, String) · `pattern` (Regex) · `entity_type` (String) ·
`replacement` (Template) · `priority` (i32, 100..200) ·
`source: 'company-secret'` · optional `custom_entity_type`, `context`
(`WasmCompanyRuleContext`), `allowlist` (String[]), `display_label`,
`severity` (Quelle: `crate/src/regex_recognizers.rs::WasmCompanyRule`).
Fehlt `id`, lehnt serde das gesamte Payload ab. Die Engine validiert
Pattern und Typen und meldet Fehler im Output; ungültige Bundles werden
ganz abgelehnt.

## Stabilität

- Felder werden nur additiv erweitert (neue optionale Felder erlaubt).
- Entfernen oder Umbenennen eines Feldes ist ein Bruch: Version bump in
  `crate/Cargo.toml`, und beide Contract-Testsuiten werden in derselben
  Änderung angepasst.
- Neue `entity_type`-Werte sind additiv; Konsumenten müssen unbekannte Typen
  durchreichen, nicht verwerfen.
