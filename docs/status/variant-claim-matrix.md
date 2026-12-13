<!-- doc-face: internal -->

# Varianten-Claim-Matrix

Zusammengeführt am 2026-12-12 aus den Claim-Matrizen des MCP-Servers (V2) und der VS-Code-Erweiterung (V3) und am 2026-12-12 ins Deutsche überführt. Die Gateway-Evidenz bleibt separat in `docs/status/gateway-evidence-ledger.md`. Legende: **OK** darf behauptet werden, **PARTIAL** nur mit dem genannten Qualifier, **FORBIDDEN** darf nicht behauptet werden.

## V2 – MCP-Server

Status der Aussagen, die für V2 (MCP-Server) verwendet werden dürfen.

| Aussage | Status | Evidenz |
| --- | --- | --- |
| Lokaler stdio-MCP-Server | OK | `mcp-server/src/server.ts` |
| Vier Tools: `scan_text`, `scan_files`, `redact`, `policy_check` | OK | Tool-Registrierungen in `server.ts` |
| Metadata-only Findings (keine Fundwerte) | OK | Antworten in `findings.ts`, `redact.ts`, `server.ts` |
| Redaktion nutzt typisierte Platzhalter (`[EMAIL_1]`), gleicher Wert → gleicher Platzhalter je Aufruf | OK | `redact.ts` |
| Assistiv, kein Gate | OK | `mcp-server/README.md`, Produktfamilien-Dokumente |
| Kein Netzwerk-Egress | OK | Engine lädt nur lokale WASM-Assets |
| Dateiscans begrenzt (50 Pfade, 1 MiB pro Datei, Scan-Budget) | OK | Limits in `server.ts` |
| Policy-Datei steuert Modus, Confidence und Firmenregeln | OK | `policy.ts`, `engine.ts` |
| NER / Personen- oder Organisationserkennung | PARTIAL | Optional via `PG_MCP_NER=transformers` mit lokalen Modell-Assets; standardmäßig aus; Regex und Firmenregeln laufen immer |
| Blockiert oder verhindert jedes PII-Leak | FORBIDDEN | assistives Tool, das Modell kann es umgehen |
| Verhindert Prompt-Injection | FORBIDDEN | außerhalb des Scopes |
| Reversible Anonymisierung / Restore | FORBIDDEN | kein Restore-Tool in A1 |
| Zertifiziert, konform oder auditiert | FORBIDDEN | keine Zertifizierung vorhanden |
| Funktioniert mit jedem MCP-Client | FORBIDDEN | nur getestete Clients dürfen genannt werden |
| Claude-Code-Hook enthalten | OK | `mcp-server/src/hook/pg-hook-claude.mjs`, `mcp-server/install/install-claude-hook.mjs`, Tarball-E2E |

### Notizen (V2)

- Server-Version und Engine-Version sind unterschiedliche Nummern; nicht implizieren, dass die MCP-Paketversion der Extension-Version entspricht.
- Jede Aussage zur Erkennungsqualität muss den Detektor-Satz (Regex/Firmenregeln, ggf. NER) und den Korpus nennen.
- Partnermaterial muss die Assistiv-Grenze wiederholen.

## V3 – VS-Code-Erweiterung

Stand 2026-12-11, Version 0.1.0. Nur als **OK** gelistete Aussagen dürfen ohne Qualifier verwendet werden. **PARTIAL** erfordert den Qualifier der Zeile. **FORBIDDEN** darf gar nicht verwendet werden.

| Aussage | Status | Evidenz | Qualifier |
| --- | --- | --- | --- |
| Privacy-Guardrail-VS-Code-Erweiterung | OK | `vs-plugin/package.json` | – |
| Läuft lokal und nutzt die Privacy-Guardrail-Engine erneut | OK | `vs-plugin/scripts/sync-runtime.js`, gepacktes VSIX | – |
| Regex- und Firmenregel-Erkennung | OK | gebündelte MCP-Engine (A1) | – |
| Metadata-only Findings | OK | `mcp-server/src/findings.ts` | – |
| Aus einem VSIX-Artefakt installierbar | PARTIAL | `vs-plugin/privacy-guardrail-vs-0.1.0.vsix` | „Artefakt gebaut", nicht „auf sauberem VS Code verifiziert" |
| Pre-Release / Developer Preview | OK | Version 0.1.0 | – |
| Kein Netzwerk-Egress | PARTIAL | MCP-Runtime-Design; noch kein Audit im Host | „für lokalen Betrieb ausgelegt", nicht „verifiziert" |
| Workspace-Trust-sicher | PARTIAL | im Restricted Mode nicht getestet | „nicht verifiziert" |
| Im Marketplace verfügbar | FORBIDDEN | kein Publisher-Account, nicht veröffentlicht | – |
| Funktioniert mit jeder VS-Code-Version | FORBIDDEN | nur der engines-Bereich ist definiert | – |
| NER / Personen- oder Organisationserkennung | FORBIDDEN | NER ist in der gebündelten Runtime optional, in der Erweiterung aber nicht aktiviert | – |
| Blockiert oder verhindert Datenlecks | FORBIDDEN | assistives Tool, kein erzwungenes Gate | – |
| Zertifiziert, konform oder auditiert | FORBIDDEN | keine Zertifizierung vorhanden | – |
| Reversible Anonymisierung | FORBIDDEN | kein Restore-Feature in der gebündelten Runtime | – |
| Produktionsreif | FORBIDDEN | kein E2E-Install-Test, kein Marketplace-Release | – |

### Notizen (V3)

- Jede Performance-Zahl muss Hardware, Korpus und Detektor-Satz nennen.
- Die Erweiterung erbt die Assistiv-Grenze der MCP-Runtime; in Partnermaterial wiederholen.
- `docs/developer/vscode-extension-limitations.md` nennt die Lücken und ihre geplanten Lösungen.
