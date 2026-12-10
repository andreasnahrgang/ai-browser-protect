<!-- doc-face: internal -->
<!-- Intern: nicht Teil der kuratierten öffentlichen Repo-Veröffentlichung. -->
# Executive Summary Weiterentwicklung — für den CTO

| Feld | Wert |
|---|---|
| Stand | 2026-12-10 |
| Basis | `docs/management/master-weiterentwicklungsplan.md` (Masterdokument Weiterentwicklung, v0.6.0) |
| Zweck | Technische Entscheidungsgrundlage: Entwicklungswerkzeuge + Aufbau einer Software Factory für Produkt-Erweiterungen |
| Charakter | Empfehlungen, keine Beschlüsse; Eigentümer-Entscheidungen (C-2, M1, Kanalwahl via G0) bleiben unberührt |

## 1. Ausgangslage in drei Sätzen

v0.6.0 (Public Beta) ist ein lokaler, deterministischer Paste-Interceptor (RE2 + NER, 50-ms-Budget, kein Netz-Egress) für Chrome/Edge; nächste Phase ist Betrieb & Integration. Heutige Grenzen: kein Eintippen/Drag&Drop, SIEM ohne mTLS, keine grafische Konsole, UI nur EN, Enterprise nur Windows. Die echten Skalierungsrisiken sind **Single-Maintainer-Budget, CI-Minutenbudget, Ein-Stream-Regel und Kill-Kriterien** — genau dort setzt die Werkzeug- und Factory-Empfehlung an.

## 2. Empfohlene Entwicklungswerkzeuge

| # | Werkzeug | Zweck | Herkunft/Status |
|---|---|---|---|
| W1 | **Detection-Core als eigenständiges, versioniertes Artefakt** — CLI `pgscan` (cdylib) + HTTP-Detektionsservice (Semver, JSON-IO, metadata-only) | EINE Engine bedient Extension, MCP-Server, IDE-Plugins, AI-Gateway; Kanäle werden dünne Adapter | S0.2, 3–4 PW; geplant — **erstes Factory-Fundament** |
| W2 | **Benchmark- & Korpus-Fabrik** — detection-harness, OpenPII-Familie (`benchmark:openpii*`), Code-PII-Korpus (S0.3), Clipboard-Fixtures (A1), Word-HTML-Korpus (B1), Gateway-Korpus (S0.4) | Erkennungsqualität messbar machen; Benchmark-Gates klein in CI zuerst; p95-Budgets; „Laborkorpus, keine Feldgarantie“ ehrlich kommunizieren | geplant (G-Board: Gates zuerst, klein) |
| W3 | **Policy-Tooling** — `pg-admin` CLI/GitOps + Simulator, signierte Regel-/Policy-Bundles (Envelope-Signatur/Key-ID/Expiry/Rollback/Kill-Switch), später Policy-Compiler → LiteLLM/Bifrost-CEL | Gemeinsame Policy-Sprache über alle Kanäle; Policy-Drift = Glaubwürdigkeitskiller → Compiler statt Handarbeit | teils vorhanden (Simulator-Smoke), Ausbau geplant |
| W4 | **Konsole-Stack** — kundengehostete Svelte-Web-Konsole + OIDC-RBAC (Rollen viewer…admin, Vier-Augen API-enforced); Signier-Schlüssel in HSM/OS-Keystore; Fleet via status.json-Import; NUR Policy/Ledger/Metadaten, NIE Prompts/PII/Vault-Inhalte | Grafische Verwaltungskonsole als separates Produkt; harte Privacy-Boundary im Design verankern | Strang 3, 10–16 PW; geplant nach Piloterfahrung |
| W5 | **Test- & QA-Werkzeuge** — Playwright-E2E-Harness, Matrizen L3–L7 (E2E/Chaos/Upgrade), Fuzzing H6, Guards/Pack-Checker je Stufe (A6), `check:docs`/`check:privacy-boundary`/Claim-Guard | Jede Erweiterung durchläuft dieselben Tore; Rollout-Ringe mit getestetem Rückweg bereits maschinell bewiesen | teils vorhanden, Ausbau geplant |
| W6 | **Betriebs-/GRC-Werkzeuge** — host-seitiger SIEM-mTLS-Transport (nativeMessaging, off-store; Keys nie durch die Extension), ISMS-Plattform Vanta/Drata EU-Region (Eramba prüfen), DMS Confluence/Notion + Git, `docs/isms/`-Repo | Banken-/Behörden-Pilots, Zertifizierungsfähigkeit (Organisation, nicht Produkt), Nachvollziehbarkeit | geplant; Tool-Entscheidung offen |

## 3. Empfehlung: Software Factory für die Produkt-Erweiterungen

**Definition:** eine standardisierte, weitgehend automatisierte Werkzeugkette, die Produkt-Erweiterungen mit denselben wiederverwendbaren Schritten produziert — kein neues Team, keine neue Organisationsstruktur.

**Warum jetzt:** Die Pläne verlangen bis zu 4 neue Kanäle (MCP, VS-Code, JetBrains, Gateway) plus 3 In-Product-Stränge (Typing, SIEM-mTLS, Konsole) — unter Ein-Stream-Regel, 8-Wochen-Kill-Kriterien und Single-Maintainer-Budget. Nur eine Factory macht Kanal-Experimente billig genug, um sie seriös zu starten **und zu beenden**.

**Die fünf Fabrikbausteine:**

1. **F1 — Engine-Fabrik:** Detection-Core versionieren (Semver, JSON-IO metadata-only), Distributables je OS mit Signierung/Notarisierung. Effekt: Neuer Kanal = dünner Adapter statt neues Produkt.
2. **F2 — Korpus- & Gate-Fabrik:** synthetische Korpora je Kanal + Benchmark-Gates in CI; globales Zeitbudget pro Scan mit Partial-Scan-Flag (A3-Prinzip).
3. **F3 — Release-Fabrik:** eine Stufe = ein Feature-PR = ein Release (0.7.0/0.8.0/0.9.0); Ringe + getesteter Rückweg (für Chrome maschinell bewiesen) auf weitere Kanäle erweitern.
4. **F4 — Policy-Fabrik:** Simulator + signierte Bundles als gemeinsame Policy-Sprache; später Compiler-Targets (LiteLLM/Bifrost); ADR 0012 vor jedem strukturierten-Inhalte-Code.
5. **F5 — Qualitäts-Tore:** ADR-Zwang, Claim-Gate (neue claim-matrix-Zeile vor jeder Kommunikation), Privacy-Boundary-Gate, `check:docs` — als Fabrik-Tore, nicht als Bürokratie.

**Aufbau-Reihenfolge (nutzt ausschließlich bereits geplante Schritte):**

1. S0.2 Engine-Extraktion (3–4 PW) — ist bereits Factory-Schritt 1.
2. S0.3/S0.4 Korpora + Benchmark-Gates (2 PW + parallel) — F2.
3. Release-Ringe auf Kanal-Adapter ausweiten — F3 (mit Welle 3 Konsole).
4. Simulator/Compiler-Ausbau — F4.
5. F5 läuft ab heute als Disziplin (kein neuer Aufwand).

**Grenzen der Empfehlung:** kein Code vor G0-Pilot-Commits; Ein-Stream-Regel bleibt; Factory ersetzt keine Eigentümer-Entscheidungen (C-2 Pivot, M1 Lizenz, Kanalwahl); Aufwandsangaben ±30 %; CI-Minutenbudget weiterhin begrenzen (Gates klein halten).

## 4. Neue Kanäle (Stand 2026-12-10)

Kanal A1 (MCP-Server, stdio) läuft; Kanal B (VS-Code-Extension) ist in den Phasen B0–B2 umgesetzt — das Editor-E2E bleibt offen. Architektur per ADR 0015: eine WASM-Engine und ein Engine-Vertrag (`schemas/engine.contract.md`) für alle Kanäle; der Editor nutzt die Engine in-process (Modul-Reuse aus `mcp-server/src`), die Gates laufen über die `pgscan`-CLI (Exit 0/2/1). Spike-Messung: 5 KB ≈ 2,8 ms in-process gegenüber 8 ms per Prozess-Spawn; ~47 KB ≈ 150–170 ms — das 150-ms-Save-Budget ist realistisch bis ca. 40 KB bei wenigen Funden (als Budget dokumentiert). VSIX gebaut (~5 MB); die Marketplace-Publikation wartet auf Eigentümer-Schritte (Publisher-Konto, Naming). Kill-Kalender per ADR 0016 aufgehoben (bestehende Kundencommitments); die Beweis-Logik der Gates bleibt unverändert. Die Empfehlungen dieses Papiers bleiben Empfehlungen.
