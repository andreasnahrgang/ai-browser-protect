<!-- doc-face: internal -->

# Release-Pläne: MCP-Server (V2), VS Code Extension (V3), AI Gateway Plugin (V4) und KI Blocker

Stand: 2026-12-17. Gültig für die Produktfamilie Privacy Guardrail (ADR 0017). Dieses Dokument beschreibt, was heute tatsächlich existiert und welche Schritte bis zu einem Releaseprodukt fehlen. Es beschönigt nichts: Keine der drei Varianten ist heute ein Releaseprodukt. Das neueste Produkt der Familie, der KI Blocker (AI Site Shield), ist ebenfalls kein Releaseprodukt und wird unten separat geführt.

## Ausgangslage

| Variante | Heute | Release-Ziel | Hauptlücke |
|---|---|---|---|
| V2 MCP-Server | Lokaler stdio-Server mit `scan_text`, `scan_files`, `redact`, `policy_check`; metadata-only; NER aus; Claude-Hook implementiert und getestet, nicht veröffentlicht | npm-Paket + Hook-Installer als Assistenzwerkzeug | Paketierung, Hook-Freigabe, Kompatibilitätsmatrix |
| V3 VS Code Extension | Gerüst B0–B2, nicht veröffentlicht | VSIX / Marketplace-Release | Funktionen, Integrationstests, Packaging |
| V4 AI Gateway Plugin | Spike: HTTP-Dienst, echtes NER, Presidio-Fassade (contract-getestet und live verglichen), LiteLLM-Spike, Bifrost-Go-Shim, Vault/Restore, Goldens, Nightly konfiguriert | LiteLLM-Guardrail mit Mask/Block, Kundenbetrieb | NER-Qualität, Last, Recht (G3), externes KMS |

Gemeinsam: Der WASM-Kern ist derselbe. Eine Variante definiert nicht die Architektur der anderen (ADR 0017).

## Gemeinsame Grundlagen (vor jedem Release)

1. **Claim-Matrix pro Variante**: Jede Aussage in README, Marketplace-Text und Doku hat eine Evidenzzeile (Test, Artefakt, Messung) oder wird als geplant markiert.
2. **Evidenz-Ledger pro Variante**: Behauptung → Evidenz → Status, fortgeschrieben bei jedem Release.
3. **Release-Engineering**: SemVer, CHANGELOG, SBOM, Signierung, reproduzierbarer Build, Offline-Bundle.
4. **Versionierte Kompatibilitätsmatrix**: Node, VS Code, Claude Code, MCP SDK, LiteLLM, Presidio – nur getestete Kombinationen werden behauptet.
5. **Support und Security**: SECURITY.md, Disclosure-Prozess, Update-Kanal, Ansprechperson.
6. **Owner-Entscheidungen**: npm-Publisher, VS Marketplace Publisher, Preis-/Lizenzmodell, Zertifizierungsstrategie.

## V2 – MCP-Server als Releaseprodukt

**Heute:** Der stdio-Server läuft (A1). Der Claude-Hook (A2) ist implementiert und getestet, aber nicht veröffentlicht.

**Ziel:** Ein versioniertes, installierbares MCP-Paket plus Hook-Installer – assistiv, kein Gate.

1. **Scope-Freeze**: Tools (`scan_text`, `scan_files`, `redact`, `policy_check`), Policy-Felder, Hook-Matcher. Entscheidung: NER im ersten Release ja/nein. Empfehlung: nein, ehrlich dokumentiert (regex-only), NER später.
2. **Hook produktisieren**: Arbeitsstand committen, Installer (`--user`), Settings-Schema, deny/ask-Verhalten, Fail-closed, Audit-Zeile, Uninstall, Tests.
3. **Paketierung**: `package.json` mit Name, `bin`, `files`, `engines`, Lizenz, README, CHANGELOG; npm-Publish durch den Owner.
4. **Sicherheit**: Input-Limits, Pfadvalidierung bei `scan_files` (Symlinks, `..`), keine Netz-Egress, keine Klartext-Logs.
5. **Kompatibilität**: Node 20/22, macOS/Linux, Claude-Code-Version, MCP-SDK-Version.
6. **Tests**: bestehende MCP-Suiten plus End-to-End mit einem echten MCP-Client und Golden-Scans.
7. **Doku**: Installation, Tool-Referenz, Policy, Grenzen (assistiv, kein Gate, NER-Status).
8. **Release**: Tag, npm-Publish, Smoke-Test auf frischem Rechner, Ankündigung.

**Exit-Kriterien:** Frischer Rechner installiert per `npx`/npm, alle Tools funktionieren, Hook installiert/deinstalliert idempotent, keine PII in Logs, `check:docs` grün.

**Aufwand:** 2–4 Wochen.

## V3 – VS Code Extension als Releaseprodukt

**Heute:** Gerüst B0–B2, keine Veröffentlichung.

**Ziel:** VSIX- und Marketplace-Release.

1. **Scope**: Commands, Diagnostics, Workspace-Scan, Statusbar, Konfiguration.
2. **Architektur**: Engine-Sharing (WASM/TS-NER) im VS-Code-Host verifizieren, Activation Events, Workspace Trust.
3. **Funktionen**: Scan bei Save/Workspace, Findings-Liste, Redact/Copy, Policy-Datei, keine Telemetrie und kein Netz-Egress.
4. **Tests**: Unit-Tests plus `@vscode/test-electron`-Integration; Matrix VS Code stable/insiders, macOS/Linux/Windows.
5. **Paketierung**: `vsce package`, `.vscodeignore`, Icon, README, LICENSE, CHANGELOG.
6. **Marketplace**: Publisher-Account (Owner), privat vs. öffentlich, Paket-Signierung.
7. **Sicherheit/Privacy**: keine Netz-Egress, Secret Storage, Limits für große Workspaces.
8. **Doku und Release**: Nutzerhandbuch, Troubleshooting, Privacy Statement; Pre-Release → Stable.

**Exit-Kriterien:** VSIX-Install auf cleanem VS Code, Scan eines echten Repos, keine Netzaufrufe, Tests grün, Marketplace-Text claim-geprüft.

**Aufwand:** 4–8 Wochen.

## V4 – AI Gateway Plugin als Releaseprodukt

**Heute:** Spike. Echtes NER läuft, Presidio ist contract-getestet und live verglichen, die NER-Qualität hat den Typraum-Caveat, G0/G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019), ADR 0018 ist Accepted, Vault/Restore sind in-memory umgesetzt.

**Ziel:** Erster Release als LiteLLM-Guardrail (Mask/Block, ohne De-Anonymisierung) im Kundenbetrieb.

1. **Release-Boundary entscheiden**: LiteLLM zuerst; Mask + Block; Round-Trip per D2 „Ja" freigegeben (ADR 0019); Kundenbetrieb mit Helm/Support (D3).
2. **ADR 0018 ist Accepted** (2026-12-11, Eigentümer-Go). G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019), Nachweise vertraulich beim Eigentümer; G3 bleibt Release-Kriterium.
3. **NER-Qualität**: Gold-Labels auf den PGE-Typsatz mappen, per-Entity-Schwellen, Korpus mit PERSON/ORG/PHONE, DATE-Recall und LOCATION-Präzision verbessern, Ziel-F1 vereinbaren.
4. **Detektionsdienst härten**: Batching/Backpressure, Memory-Limit, SLO, mTLS am Ingress, Auth/Rate-Limit, Metriken, Runbook, Circuit Breaker.
5. **Presidio-Vertiefung**: Live-Abgleich und Benchmark sind erfolgt; offen sind weitere Texte, Sprachabdeckung und die Bewertung der Overlap-Unterschiede.
6. **LiteLLM-Adapter**: Config-Generator aus der PGE-Policy, Lasttest, Versionsmatrix erweitern, Pfad B evaluieren, Tier-Grenze belegen.
7. **Deployment**: Image, Helm, Observability, Degraded Mode.
8. **Recht und Sicherheit**: DPIA-Vorlage, AVV, Betriebsrat, Pen-Test, Tenant-Isolation.
9. **Evidenz**: Claim-Matrix, gemessene Latenz und Qualität, Versionen.
10. **Pilot (G0)**: zwei Design Partner, echte Traffic-Zahlen, vereinbarte Erfolgskriterien.
11. **Release-Kriterien**: G0 per Eigentümerdeklaration (ADR 0019) und G3-Evidenz, stabile Versionsmatrix, SLO, ADR Accepted, Doku.

**Exit-Kriterien:** Pilot mit echtem Gateway, PII maskiert oder blockiert, Fail-closed belegt, p95 ≤ 300 ms, keine PII in Logs, rechtliche Freigabe.

**Aufwand:** 3–6 Monate plus Partner.

## KI Blocker (AI Site Shield) – neues Produkt

**Heute:** P0/P1-Fundament, noch kein Pilot, kein GA. Nutzerbenennung: KI Blocker; intern:
AI Site Shield; Managed-Policy-Namespace: `aiSiteShield`. Das Produkt sperrt oder
warnt KI-Verzeichnisse und KI-Wrapper anhand eines signierten Registry-Manifests.
Es nutzt die Auslieferungswege der bestehenden Varianten (Managed Policy, Native
Messaging Host, DNR-Regeln der Extension; optional Gateway) und ist keine neue
Engine.

**Vorhanden (Commit e51eca7):**

- Registry-Manifest-Validierung und JSON-Schema
  (`schemas/ai-site-shield-registry.schema.json`),
- Capability-Fingerprint und Risk-Tiers,
- Policy-Normalisierung (`src/shared/ai-site-shield/policy.ts`) inkl.
  Managed-Policy-Namespace `aiSiteShield` (Default aus),
- DNR-Regel-Generierung als reine Logik (`dnr.ts`), Canary-/Rollout-Logik
  (`rollout.ts`),
- Seed-Katalog `packs/ai-site-shield/seed.json`.

**Nicht vorhanden:**

- DNR-Permission und Verdrahtung in der Extension,
- Interstitial-Seite,
- Sync-Scheduler,
- Crawler-/Registry-Dienst,
- Paket-Transport (der Company-Secrets-Envelope ist strikt `company-secrets`;
  AI-Shield-Payload braucht ein eigenes Paket oder eine Host-Erweiterung).

**Nächste Schritte:**

1. Extension-Verdrahtung in vier kleinen PRs.
2. Registry-Dienst mit Postgres.
3. Signierter Manifest-Transport.
4. Canary 1 → 10 → 100 und Rollback mit RTO 30 min.
5. Vier-Augen-Prinzip für Tier 0/1 und jede Manifest-Signierung.

**Exit-Kriterien:** Browser-Durchsetzung block/warn inkl. Interstitial belegt,
zweimal täglicher Sync 14 Tage ohne Rollback, Metriken alarmiert,
Rollback-Drill mit RTO unter 30 min, Admin-Guide für Overrides, Interstitial und
Widerspruch veröffentlicht. Es gibt keine Release-Zusage.

## Anonymisiertes Management-Reporting (Querschnitt)

**Heute:** Engine umgesetzt und testbar. `src/shared/reporting/` enthält `metric-catalog.ts`
(10 Metriken über `browser`, `mcp`, `vscode`, `gateway` und `ai-blocker`), `privacy.ts`
(Laplace, Bucketing, k-Suppression, ε-Komposition), `suppression.ts` (komplementäre
Suppression, Carry-Forward über Perioden), `secure-aggregation.ts` (additive Secret Shares)
und `management-report.ts` (`buildManagementReport`, `renderManagementReport`); Schema
`schemas/management-report.schema.json`. k: Default 20, harte Untergrenze 5. ε: 0,1 je
Metrik, Budget je Metrik einmal pro Report. Retention 13 Monate, keine Rohbeiträge.
23 Tests in 4 Suiten; Gesamtsuite 2283 Tests grün; `tsc` clean.

**Offen:** echte Telemetrie-Erfassung in den Produkten, Aggregations-Server,
Verwaltungs-UI in der Konsole (bisher Mockup), DPIA/Betriebsvereinbarung.

**Doku:** Katalog `docs/management/management-reporting-katalog.md`; Partner-Test
`docs/release/management-reporting-partner-test-guide.md`; Mockup
`docs/management/management-reporting-dashboard.html`.

## Vorgeschlagene Meilensteine

- **30 Tage**: V2 Release, V3 Beta.
- **60 Tage**: V3 Stable, V4 interner Release Candidate.
- **90 Tage**: V4 Pilot mit Partnern.

Diese Daten sind Planungsannahmen, keine Zusagen.

## Was ich nicht tun werde

Keine Release-Zusage ohne Exit-Kriterien, keine Zertifizierungs- oder Kompatibilitätsbehauptung ohne Evidenz, keine Vault-Produktivsetzung ohne KMS, Security-Review und Pen-Test, kein „device-local" für die Gateway-Variante.

## Owner-Entscheidungen

- npm- und Marketplace-Accounts.
- NER im ersten MCP-Release?
- V4: Design-Partner-Kontakte (G0 ist per Eigentümerdeklaration erfüllt, ADR 0019).
- Preis-/Lizenzmodell und Zertifizierungsstrategie.

## Eigentümer-Go (2026-12-11)

Der Eigentümer hat entschieden, dass alle drei Produkte (MCP-Server, VS Code Extension, AI Gateway Plugin) umgesetzt werden; G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019). Damit gilt:

- G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019, 2026-12-12); die Nachweise sind vertraulich und liegen beim Eigentümer.
- Die Umsetzung startet sofort; Pilotpartner sind für Distribution und Feedback weiterhin wünschenswert, aber keine Voraussetzung.
- G3 (DPIA, AVV, Betriebsrat, Logging-/Reveal-Policy) bleibt ein Release-Kriterium für den produktiven Einsatz – ein Go ersetzt keine Rechtsgrundlage.
- Zeitplan V4 ohne Partner-Zusatz; die technischen Exit-Kriterien und die ehrlichen Schätzungen (3–6 Monate) bleiben.
