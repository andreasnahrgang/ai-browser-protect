<!-- doc-face: evidence -->
# Familienblatt — Privacy Guardrail Enterprise (measured 2026-12-28)

Generiert aus `docs/status/capability-matrix.md` (P0-Interlock, Zeilen 9–30) und
den Strategie-Dokumenten für Kill-Bedingungen. Statuszeilen sind zitiert, nicht
neu behauptet. Handkritik nur zu Absicht/Zielgruppe. 🧭 = Frage, kein
Eigentümerentscheid.

| Produkt | Version (gemessen) | Status (zitiert) | Kill-Bedingung (zitiert) | 🧭 Owner-Entscheid offen |
|---|---|---|---|---|
| **V1 Browser-Extension** | 0.7.0 (`package.json:3`; `docs/status/capability-matrix.md:22`) | Stufe A Tabellenpaste **aktiv, kein Feature-Flag** (`capability-matrix.md:10`); Paste text/plain, Text-Drag&Drop und strukturierte Tabellen im Drop-Pfad vorhanden (`:9,14,16`); Typing-Review vorhanden, **Default off** (`:18-19`, `src/shared/constants.ts:126`, ADR 0020); IME block/warn (`:20-21`); offen: Datei-/Bild-Drop (gewarnt, nicht geprüft; `:17`); SIEM mTLS (`:27`) | keine datierte Kill-Bedingung; Leitvariante V1 (`docs/strategy/produktvarianten.md:32`; ADR 0017) | 🧭 Preis-/Lizenzmodell (M1); ISO-Zertifizierung |
| **V2 MCP-Server** | Paket 0.1.0 (`mcp-server/package.json`); Handshake 0.7.0 (`mcp-server/src/server.ts:34`) | A1 läuft, Hook im Tarball (`docs/strategy/produktvarianten.md:33`); GA2 offen (`docs/status/mcp-server-weiterentwicklung-maintenance.md:59,61-63`) | Kein zahlender Pilot nach GA2+8 Wo → kein A3/A4 (`docs/management/master-weiterentwicklungsplan.md:126`); Kalender per ADR 0016 aufgehoben (`docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md:19`) | 🧭 npm-Publisher; NER im ersten Release; Checkpoint-Datum |
| **V3 VS-Code-Extension** | 0.1.0 (`vs-plugin/package.json`) | B0–B2 umgesetzt (`docs/strategy/produktvarianten.md:34`); VSIX gebaut, nicht veröffentlicht (`docs/status/vs-plugin-weiterentwicklung-maintenance.md:55`) | Kein Pilot nach GB2 oder Microsoft natives Masking (`vscode#304930`) → kein B3 (`docs/management/master-weiterentwicklungsplan.md:127`; `docs/plans/vs-code-extension-bauplan.md:82`); Kalender aufgehoben, #304930-Watch bleibt aktiv (`docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md:19,22`) | 🧭 Marketplace-Publisher/Naming; Checkpoint für #304930-Watch |
| **V4 AI-Gateway-Plugin** | Dienst 0.1.0-spike (`gateway-service/src/server.ts:50`); Chart 0.1.0 / appVersion 0.6.0 (`gateway-service/helm/Chart.yaml:5-6`) | Spike, tenant-local, keine Release-Zusage (`docs/strategy/produktvarianten.md:35`; `docs/status/gateway-evidence-ledger.md:6-31`); **P1-Härtung offen** (SLO/Alerting/On-Call, Upgrade-/ABI-Tests, SBOM/Signierung, Security-Review: `docs/strategy/gateway-plugin-umsetzungsplan.md:208-220`; Phase 5, 4–8 Wochen `:280`) | K1–K6 (`docs/strategy/gateway-plugin-umsetzungsplan.md:262-267`), K1 undatiert (`:262`); 8-Wochen-Rhythmus (`docs/management/master-weiterentwicklungsplan.md:129`) | 🧭 G2-Tier, G3-Recht (`docs/adr/0019-eigentuemererklaerung-g0-g1.md:26-28`); K1-Datum |
| **Konsole** | console-web 0.0.0 (`console-web/package.json`); console-api/core im Repo (`capability-matrix.md:28`) | Login/Status-only-UI (`docs/status/capability-matrix.md:28`; `console-web/README.md:12-16`); 13 Suiten/210 Tests + 15 node-Tests grün (`capability-matrix.md:28`); Ausbau W3 offen (`docs/management/master-weiterentwicklungsplan.md:110`) | keine Kill-Bedingung dokumentiert; Ausbau W3 (RBAC/Publish/Fleet/Audit) offen (`master-weiterentwicklungsplan.md:108,110`) | 🧭 Konsole-Hosting/Auth (OIDC); Priorisierung W3 |
| **Vorstandsskill** | 1.0.0 (`docs/management/vorstandsskill.md:56`; Tag `c419e36`) | Partnerpaket v1.0.0 gebaut/geprüft, **keine Übergabe erfolgt** (`docs/management/vorstandsskill-partner-freigaben.md:15,24`) | keine Kill-Bedingung dokumentiert | 🧭 Partnerliste/NDA-Freigabe (D2, `vorstandsskill-partner-freigaben.md:15-16`) |
| **capability-truth-pass** | 0.1.0 (`skills/capability-truth-pass/SKILL.md:5`) | im Repo, CI-Guard verdrahtet (`docs/status/capability-matrix.md:26`); 22 Claims, 0 drifted, 0 audit needed | keine Kill-Bedingung dokumentiert | 🧭 Veröffentlichung als eigenständiges Skill-Repo |
| **plan-truth-pass** | 0.1.0 (`skills/plan-truth-pass/SKILL.md:5`) | neu in diesem Commit; Dogfooding-Artefakte `docs/plan-register.md` + `docs/status/plan-*.md`; Interlock P0 zu `docs/status/capability-matrix.md` | keine Kill-Bedingung dokumentiert | 🧭 Veröffentlichung/Partner-Zip |

## Handkritik (nur Absicht/Zielgruppe)

- **V1:** Schutzt den Web-Chat-Kanal für Endanwender in regulierten und beratenden
  Organisationen; bleibt Leitvariante.
- **V2/V3:** Assistenz für Entwickler und Coding-Agenten; kein Gate-Ersatz.
- **V4:** Zentrale Prüfung im Tenant für Gateway-/Plattform-Operatoren; kein
  device-local.
- **Konsole:** Getrenntes Produkt für Policy/Fleet/Audit-Metadaten, ohne Inhalte.
- **Skills:** Interne Wahrheitswerkzeuge (capability/plan), später als Apache-2.0
  veröffentlichbar.

## 🧭 Offene Owner-Entscheide (nicht beantwortet)

- **ISO 27001/42001-Zertifizierung:** 🧭 Owner-Entscheid offen; Reihenfolge und
  Aufwand in `docs/management/master-weiterentwicklungsplan.md:176` beschrieben,
  keine Zusage.
- **Preis-/Lizenzmodell (M1):** 🧭 Owner-Entscheid offen
  (`docs/management/master-weiterentwicklungsplan.md:142`;
  `docs/strategy/release-plans-mcp-vscode-gateway.md:163`).
- **Kill-/Gate-Checkpoint-Daten:** 🧭 Owner-Entscheid offen; Vorschläge in
  `docs/status/plan-gate-witness-table.md` sind nur Empfehlungen.
- **Partner-Commitments (G0/G1):** als Owner-Deklaration geführt, Nachweise
  vertraulich beim Eigentümer (`docs/adr/0019-eigentuemererklaerung-g0-g1.md:15-18`);
  kein externer Zeuge im Repo.
