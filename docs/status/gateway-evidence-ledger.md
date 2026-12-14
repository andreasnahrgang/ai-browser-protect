<!-- doc-face: internal -->

# Evidenz-Ledger der Gateway-Variante (V4)

Stand: 2026-12-13. Eine Zeile pro Aussage, die wir über die AI-Gateway-Variante machen dürfen.
Eine Aussage ist nur auf dem Niveau der hier gelisteten Evidenz gestützt.

| Aussage | Evidenz | Status |
| --- | --- | --- |
| Erkennung läuft als tenant-lokaler HTTP-Dienst | `gateway-service/src/server.ts`, `docs/strategy/gateway-plugin-umsetzungsplan.md` | Implementiert (Spike) |
| Der Dienst nutzt die geteilte WASM-Engine weiter | `gateway-service/src/server.ts` importiert `mcp-server/src/engine.ts` | Implementiert |
| Echtes NER läuft im Dienst | `tests/gateway-service/ner-node-config.test.ts`, Smoke-Lauf (PERSON/ORG/LOCATION), `gateway-service/conformance/gateway-ner-golden.json` | Auf Referenzhardware verifiziert |
| Presidio-kompatible Fassade | `docs/developer/gateway-presidio-compatibility.md`, `tests/gateway-service/presidio-contract.test.ts` | Nur für die gelistete Oberfläche verifiziert; der Live-Vergleich an drei Texten zeigte identische Offsets und Response-Form (Presidio liefert auch überlappende Detektionen); Benchmark an 6 Texten: exakt 9 / unser 10 / presidio 15 → Precision vs. Presidio 90 %, Recall 60 %; keine Aussage über vollständige Parität |
| Reversibler Round-Trip / Vault | `gateway-service/src/{vault,stream-restorer,sse-restorer,server}.ts`, `tests/gateway-service/{vault,stream-restorer,sse-restorer,restore-stream}.test.ts` | In-Memory implementiert (AES-256-GCM, per-Tenant-HKDF, TTL, Eviction, `/v1/restore`, `/v1/restore/stream`, `/v1/restore/sse`); externes KMS und Adapter-Verdrahtung offen |
| LiteLLM-Guardrail-Integration | `gateway-service/adapters/litellm/spike/RESULTS.md` | Spike mit einem Mock-Upstream verifiziert |
| LiteLLM-Versionskompatibilität | `gateway-service/adapters/litellm/spike/VERSION-MATRIX.md` | 1.112.4, 1.113.0, 1.113.2; keine Aussage über die Tabelle hinaus |
| Bifrost-Go-Plugin | `bifrost-plugin/{go.mod,main.go}`, `docs/developer/bifrost-plugin-design.md` | Gebaut und ladbar gegen Bifrost `1b9b36d` / Go 1.27.4 (externer `plugin.Open`-Verifier); fail-closed im echten Host verifiziert (Gateway gestoppt: kein Upstream-Aufruf; Gateway läuft: Upstream erhielt `Kontakt: [EMAIL_1] und [PERSON_1]`); keine Build-Matrix, kein Response-Restore, kein MCP-Hook, kein Windows |
| Fail-closed bei Guardrail-Fehlern | VERSION-MATRIX (Timeout → HTTP 500), RESULTS (nicht erreichbares Gateway → HTTP 500) | Beobachtet; keine `fail_open`-Option im Presidio-Hook |
| NER-Qualität | `docs/status/gateway-ner-quality.md` | Einmal auf OpenPII gemessen: P 40,3 / R 65,6 / F1 49,9; Vorbehalt zum Label-Space-Mismatch |
| NER-Latenz | `npm run bench:gateway-ner` (5 Läufe) | p95 ≈ 148 ms, 1 KiB max. 156 ms; 300-ms-Gate mit Marge |
| Nächtliche Messung | `.github/workflows/gateway-nightly.yml` | Konfiguriert, noch nicht auf GitHub gelaufen |
| Design-Partner-Bedarf | `docs/adr/0019-eigentuemererklaerung-g0-g1.md` | G0/G1 per Eigentümerdeklaration am 2026-12-12 erfüllt; Partnerdokumente sind nicht im Repo |
| Keine PII in Dienst-Logs | metadata-only Logging in `server.ts` | Konstruktionsbedingt; nicht unabhängig auditiert |
| Windows-Unterstützung | keine | Für den Go-Plugin-Pfad nicht unterstützt; der Dienst läuft in Linux-Containern |

## Noch nicht behauptbar

- „Presidio-kompatibel“ ohne den Oberflächen-Qualifier.
- „LiteLLM-kompatibel“ ohne Version.
- „Zertifiziert“, „compliant“, „non-bypassable“, „jeder LLM-Aufruf“.
- „Gerätelokal“ für die Gateway-Variante: Die Aussage lautet tenant-lokal.
