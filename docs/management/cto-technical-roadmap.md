<!-- doc-face: internal -->
<!-- Intern: nicht Teil der kuratierten öffentlichen Repo-Veröffentlichung. -->
# Privacy Guardrail: Technische Roadmap für den CTO

| Feld | Wert |
|---|---|
| Stand | 17. Dezember 2026 (Management-Reporting ergänzt; übrige Angaben 13.12.2026) |
| Produktversion | 0.6.0 (Public Beta); Hauptstand `ca890cb` — Verteilungswelle abgeschlossen, seither Prozess- und Kommunikationsmerges (#259–#264) |
| Zielgruppe | CTO; technisch, planungsorientiert |
| Grundlage | Projekt-Board (187 Arbeitspakete, 78 erledigt, 12 bereit), Claim-Matrix und Marketing-Claim-Matrix, CI-Budget-Dokument, ADRs 0001–0019 (0018 Accepted, 0019 G0/G1-Eigentümerdeklaration), Gateway-Evidenz-Ledger |
| Schwesterdokument | `docs/management/executive-summary.md` (Geschäftsführung, nicht-technisch) |

## Kurzfassung für den CTO

Die Leitvariante V1 ist ein dreistufiges lokales System: eine TypeScript/Svelte-Browser-Erweiterung
(MV3), eine Rust/WASM-Erkennungs-Engine (RE2-only, ReDoS-Budgets) mit gepackten lokalen
NER-Modellen, und ein Go-Native-Messaging-Host für signierte Regelwerke, OS-Schlüsselbund und
SIEM-Spool. Kein Bestandteil sendet Inhalte nach außen; eine CI-Prüfung erzwingt das. Die
Windows-Verteilung ist abgeschlossen und maschinell bewiesen (Intune, MSI, Offline-Bündel,
Rückroll-Runbook mit getesteter Ein-Stunden-Vorgabe, Host-Prüf-CLI für Regelwerke). Die
Qualitätsinfrastruktur trägt 1.648 Jest-Tests, 170 Go-Tests und Rust-Tests in der Pipeline
mit Abdeckungsgates, Lint-Gate, SAST/DAST, Sigstore-Signatur und SBOM. Die nächste
Entwicklungsphase ist Betrieb und Integration, nicht Kernfunktionen. Ein zweiter
Gang-of-to-Market-Kanal — Vertriebspartner wie Internetdienstanbieter — ist technisch
möglich, hängt aber an fünf bewusst geparkten Arbeitspaketen und einer offenen
Lizenz-Entscheidung; die Voraussetzungen stehen in Abschnitt 5 und sind planbar.

Seit dem 10. Dezember 2026 ist die Produktfamilie per ADR 0017 festgelegt: V1
Browser-Erweiterung bleibt Leitvariante; V2 MCP-Server/Claude-Hook, V3 VS-Code-Extension und
V4 AI-Gateway-Plugin sind Varianten mit eigenen Adaptern, Zielgruppen und Claims. Für V4 gilt
der Claim „self-hosted/tenant-local“, nie „device-local“; das Gateway ist eine Variante, nicht
das Produkt.

## 1. Architekturstand (was fertig ist)

| Baustein | Stand | Beweis |
|---|---|---|
| Erweiterung (MV3, Svelte) | Produktionsreif: Policy > lokal > Defaults, Enforcement-Modi assistiv/warn/block, Fail-Closed-Paste-Gate | 1.648 Jest-Tests, Coverage-Gates, DAST-Matrix (Linux/Windows) |
| Erkennung (Rust/WASM + lokale NER-Modelle) | RE2-only mit Muster-/Regel-/Match-/Zeit-Budgets; Modelle gepackt, kein Netzabruf | Rust-Tests in CI, Privacy-Boundary-Prüfung im Build |
| Native-Messaging-Host (Go) | Ed25519-signierte Regelwerke (Schema v2, keyId, Ablauf, Rollback-Zähler), Trust-Root-Dateisystem, OS-Schlüsselbund (DPAPI/Keychain/libsecret), Fleet-Status-Datei, SIEM-Spool mit Bearer-Webhook (opt-in) | 170 Go-Tests, Windows-Installationsintegrationstest in CI |
| Verteilung (Windows) | `.intunewin` (Intune, two-track mit Browser-Zwangsinstall per Richtlinie), MSI (WiX 6.0.2, SDDL-ACLs, alle acht Native-Messaging-Registry-Schlüssel, Detection-Werte), Offline-Bündel mit `SHA256SUMS`, `-verify`-CLI zur Vorab-Prüfung | Silent-Install/Reinstall/Uninstall maschinell bewiesen (Windows-Runner), Rollback-Timer unter Budget |
| Prüfprotokoll | Hash-Kette + HMAC-Checkpunkt, nur Metadaten, Offline-Verifizierer | Manipulationstest-Matrix, DPO-Review-Paket aktualisiert für SIEM-Stufe 2a |
| Tresor | AES-256-GCM-Hülle, PBKDF2 (600.000 Iterationen), Idle-Autolock, optionale OS-Wicklung | Krypto-Tests, 0.5.0-Migrationstest verlustfrei bewiesen |
| Lieferkette | Semgrep-SAST, Abhängigkeits-/Geheimnis-Scans, Sigstore-signierte Release-ZIPs und SBOM (CycloneDX), Claim-Matrix-Disziplin im Build | CI-Kette; `docs/release/verifying-artifacts.md` |

Bewusste Grenzen, die im Kundengespräch ehrlich benannt werden: Nicht abgedeckt sind
Datei-/Bild-Drag&Drop sowie strukturierte Tabellen im Drag&Drop-Pfad; Eintippen wird nur
über die optionale Typing-Review abgedeckt (standardmäßig aus; ADR 0020). Vollständig
geprüft und aktiv sind Einfügen (Paste, text/plain) und Text-Drag&Drop; strukturierte
Tabellen im Paste-Pfad sind aktiv, kein Feature-Flag (auditiert 2026-12-22:
`paste-interceptor.ts:238-253`; 7 Suiten/95 Tests grün; `check-structured-tables` exit 0;
siehe `docs/status/capability-matrix.md`). SIEM-mTLS und die grafische Verwaltungskonsole
sind implementiert und getestet (auditiert 2026-12-22: Go-Suite 216 PASS, siem 47 PASS;
Konsole 13 Suiten/210 Tests + 15 node-Tests, UI Login/Status; siehe
`docs/status/capability-matrix.md`). Oberfläche einsprachig englisch, Enterprise-Installation nur
Windows (Stufe 1; Erweiterung plattformneutral).

## 2. Technische Weiterentwicklung nach Arbeitsströmen

Status jeweils aus dem Board: **aktiv** (Ready/In Progress), **geplant** (Backlog, P1),
**geparkt** (bewusst zurückgestellt, P2, mit Trigger).

### 2.1 Erkennungsqualität

| Schritt | Status | Abhängigkeit / Risiko für die Planung |
|---|---|---|
| Benchmark-Gates in CI (OpenPIE-Korpus existiert, nur das Gate fehlt) | geplant, klein | Vor jeder Tuning-Arbeit nötig, sonst regressiert Erkennungsqualität unbemerkt |
| Strukturierte Inhalte: Stufe A Excel-Zellen präzise, Stufe B Word-HTML, Stufe C-1 PDF-Vorprüfung | konzipiert; Evaluierung und Stufenplan mit Exit-Kriterien liegen vor (`docs/archive/dokumenten-scan-evaluierung.md`, `docs/status/ai-dokumenten-scan-entwicklungsplan.md`); Schritt 0 ist ADR 0012 vor jedem Code | Stufe A ist ein sauberer Inkrement im bestehenden Paste-Flow (2–3 Wochen); C-2 (Datei-Interceptor) wäre ein Produkt-Pivot und bleibt bewusst außen |
| Mehrsprachige Erkennung (G2), Kontext-/Custom-Recognizer (G6), Drift/Model Cards (G5), Performance-Budgets (G7) | geplant | Reihenfolge: Gates → Struktur (A) → dann G2/G6; Per-Tenant-Tuning (G3) und FP/FN-Feedback-Loop (G4) geparkt bis Pilotfeedback |

### 2.2 Betrieb und Integration

| Schritt | Status | Abhängigkeit / Risiko |
|---|---|---|
| Reporting/Dashboards (DLP-8) und Fleet-Übersicht (C6-1) | geplant | Voraussetzung für Security-Operations-Käufer; heute nur redigierter Einzelgerät-Status + MDM-Reader |
| Vorfall-Meldeprozess (DLP-6) | geplant | Erst nach Pilot klar, welche Meldewege Kunden wirklich wollen; SIEM-Weiterleitung liefert bereits die Rohereignisse |
| SIEM-Rest: mTLS, CEF/OCSF-Formate (C5-Rest / INT-2) | geplant | mTLS ist Voraussetzung für Banken-/Behörden-Pilots mit Zentraleinspeisung |
| SIEM-Konnektoren (Sentinel/Splunk/QRadar, INT-6), Identitätsadapter (Entra/Okta, INT-4), Policy-Mapper (Purview/Google, INT-3), Integrations-Gateway (INT-1) | geparkt | Kanal für Konzerne mit Security-Center; Erwartung: Pilotvalidierung vor dem Bau |
| Grafische Verwaltungskonsole (DLP-7) | teilweise (CLI + Lifecycle existieren; Board-Karte zurück im Backlog) | Offener Rest: RBAC-Rollen, Publish-UI, Fleet-Ansicht, Audit-Ansicht; der GUI-Teil folgt nach Pilotnähe |

### 2.3 Plattform und Oberfläche

| Schritt | Status | Abhängigkeit / Risiko |
|---|---|---|
| macOS/Linux-Installation (Stufe 2) | dokumentiert geparkt (`docs/archive/os-coverage-weiterentwicklung.md`) mit Triggern: Kundengespräch > ~20 Apple-Geräte, Audit-Vorgabe, erster Linux-Kunde | Go-Basis ist portabel und bleibt gepflegt (`oswrap_darwin`/`oswrap_linux` grün in CI); Umsetzungsschätzung 2–3 Wochen je Plattform nach Trigger |
| MSIX-Entscheidung | offen, bewusst nach MSI-Feldexperience | AppContainer würde ACL-Modell und Native-Messaging-Pfadkonventionen neu verhandeln; WiX auf 6.0.2 gepinnt (v7 verlangt die OSMF-Wartungsgebühr-EULA, eine Lizenzentscheidung, die nicht vom Tooling getroffen wird) |
| Oberfläche Deutsch/Englisch, WCAG 2.2 AA (J1/J2) | geplant | Voraussetzung für internationale und öffentliche Ausschreibungen |
| Fuzzing (H6), E2E-/Chaos-/Upgrade-Testmatrizen (L3–L7) | geplant | L7 (Upgrade-/Rollback-Tests) teilweise durch den Windows-Integrationstest vorbereitet |

### 2.4 Sicherheit und Compliance-Nachweise

Extern getrieben: Penetrationstest (H7) und Security-Whitepaper (I5) — Vorlauf beachten.
Intern: LGPL-Review der zehn SBOM-Komponenten aus der Bildverarbeitungsbibliothek plus
fünf Komponenten ohne geklärte Lizenzangabe (im Annex des Schwesterdokuments); gehört ins
Rechtspaket derselben Welle.

### 2.5 KI Blocker (AI Site Shield) – neues Produkt

| Schritt | Status | Abhängigkeit / Risiko für die Planung |
|---|---|---|
| P0/P1-Fundament: Registry-Manifest-Validierung, Capability-Fingerprint/Risk-Tiers, Policy-Normalisierung, DNR-Regel-Generierung (reine Logik), Canary-/Rollout-Logik, Seed-Katalog, JSON-Schema, Managed-Policy-Namespace `aiSiteShield` | umgesetzt (16.12.2026) | Tests unter `tests/shared/ai-site-shield/`; keine DNR-Permission, keine Verdrahtung |
| DNR-Permission + Verdrahtung in der Extension, Interstitial-Seite | geplant, vier kleine PRs | beide Manifeste betroffen; Store- und Enterprise-Build getrennt prüfen |
| Sync-Scheduler, Crawler-/Registry-Dienst (Postgres), signierter Manifest-Transport | geplant | NMH-Pack-Envelope ist strikt `company-secrets`; eigenes Paket oder Host-Erweiterung nötig |
| Canary 1/10/100, Rollback-RTO 30 min, Vier-Augen-Prinzip | geplant | Manifeste 180 Tage, Evidenz 90 Tage; Tier 0 nie abschaltbar |

Status: **P0/P1-Fundament → Pilot → kein GA.** Konzept und Betrieb: `docs/strategy/ai-endpoint-shield-concept.md`, `ai-endpoint-shield-operations.md`. Das P0-Design (ADR 0025) ist offen, geführt in `docs/management/development-plans-open-limits.md` §6. Die Zahl „>10.000 KI-Seiten und Wrapper“ ist eine Scope-Annahme aus dem zugrunde liegenden DOCX, keine geprüfte Erhebung.

### 2.6 Anonymisiertes Management-Reporting (Stand 17.12.2026)

Familienweite Management-Kennzahlen als Aggregate: verrauscht (Laplace), gebucketet, k-supprimiert, ohne Inhalte, ohne Geräte-IDs. Bibliothek in `src/shared/reporting/`:

- `metric-catalog.ts` – 10 Metriken (`installations_active`, `activation_rate`, `protected_values`, `company_rule_effectiveness`, `false_positive_rate`, `policy_enforcement`, `ai_blocker_effect`, `latency_reliability`, `retention`, `audit_integrity`) über die Varianten browser, mcp, vscode, gateway, ai-blocker.
- `privacy.ts` – Laplace-Rauschen, Bucketing, k-Suppression, ε-Komposition.
- `suppression.ts` – komplementäre Suppression und Carry-Forward über Berichtsperioden.
- `secure-aggregation.ts` – additive Secret Shares, keine Geräte-IDs.
- `management-report.ts` – `buildManagementReport`, `renderManagementReport`; Schema `schemas/management-report.schema.json`.

Parameter: k-Schwelle Default 20, harte Untergrenze 5; ε 0,1 je Metrik (Budget je Metrik einmal pro Report); Retention 13 Monate für Aggregate, keine Rohbeiträge. Tests: 23 in 4 Suiten (privacy 6, management-report 8, suppression 4, secure-aggregation 5); Gesamtsuite 2283 Tests grün; `tsc` clean.

UI-Regeln (bisher Mockup `docs/management/management-reporting-dashboard.html`): feste Karten je Metrik, Filter nur oberhalb der k-Schwelle, unterdrückte Zellen als „<k“, kein Drill-down unter k, kein Export kleiner Zellen, sichtbares ε-Budget und Stand-Datum. Spezifikation: `docs/management/management-reporting-katalog.md`; Partner-Testanleitung: `docs/release/management-reporting-partner-test-guide.md`.

**Ehrlicher Status:** Reporting-Engine fertig und testbar. Offen: echte Telemetrie-Erfassung in den Produkten, Aggregations-Server, Verwaltungs-UI in der Konsole (bisher Mockup), DPIA/Betriebsvereinbarung. Kein GA-Termin.

## 3. Qualitäts- und Budgetgrößen, die der CTO im Blick behält

- **CI-Minuten:** rund 60 % des 2.000-Minuten-Zyklus verbraucht, getrieben von der
  Debug-Serie der Verteilungswelle. Hebel: lokaler WiX-Compile-Check vor jedem MSI-Push
  (hat bereits einen Fehler vor dem Push gefangen), Pfadeingrenzung des Pull-Request-Triggers
  für NMH-only-Änderungen. Regeln: `docs/status/ci-minutes-budget.md`.
- **Testbericht:** maschinell erzeugt (`npm run test:report`), nie von Hand; Stand je Merge
  in `TEST_REPORT.md`.
- **Board-Wahrheit:** Status einer Karte folgt dem Issue-Zustand automatisch und in beide
  Richtungen (geschlossen → erledigt, wieder geöffnet → zurück ins Backlog); der Sync läuft
  serverseitig in GitHub Actions (`tools/sync-project-board.sh`, bei Issue-Events und im
  Zeitplan). Evidenzregel: geschlossen nur mit Code-, Test- oder Laufzeitnachweis.
- **Aussagendisziplin:** die Claim-Matrix erzwingt belegte öffentliche Aussagen im Build;
  neue Kundenversprechen laufen über sie, sonst scheitert der Build.
- **Single-Maintainer-Risiko:** Merges laufen über das Gate, aber Wissen liegt bei einer
  Person; die ADRs 0001–0011 sind die Gegemaßnahme.
- **Signier-Schlüssel:** `PG_RULES_SIGNING_KEY`/`PG_RULES_PUBLIC_KEY` sind noch nicht
  konfiguriert; ohne sie erzeugt kein Dispatch ein signiertes Release-Artefakt. Das ist der
  nächste operative Schritt nach diesem Dokument.

## 4. Neuer Kanal: Vertriebspartner, insbesondere Internetdienstanbieter

Warum dieser Kanal passt: ISPs verkaufen Geschäftskunden Konnektivität plus
Sicherheitspakete. „KI-Sicherheit für die Belegschaft" füllt ein Bündelfach, das sie heute
mit cloudbasierten DLP-Produkten füllen — deren Architektur Inhaltsströme beim Anbieter
vorbeiführt. Privacy Guardrail ist hier strukturell im Vorteil: kein Hersteller-Backend,
keine Inhaltsübertragung, Audit nur mit Metadaten. Ein ISP trägt damit keine
Inhalts-Haftung, die sein Kunde nicht selbst kontrolliert. Das ist das technische
Verkaufsargument; es ist bereits heute belegbar (Privacy-Boundary-Prüfung im Build).

### 4.1 Technische Voraussetzungen (planbar, mit Board-Bezug)

| Voraussetzung | Stand heute | Zu planen |
|---|---|---|
| Mandantenfähigkeit (A10, geparkt) | Pack-Schema trägt bereits `tenantId`; deployment-seitig gilt heute ein Mandant je Auslieferung | Scoping-Durchsetzung je Mandant/Partner: getrennte Trust-Roots je ISP-Schlüssel, Namensräume für Regelwerke; Design vor dem ersten Partnervertrag |
| White-Label/Branding (J5, geparkt) | Manifest, Icons und Store-Liste sind DFKI-geprägt | Partner-Ansicht von Name, Icons, Store-Eintrag; berührt die Aussagenmatrix (jede Partnerkennzeichnung muss belegt sein) |
| Lizenzmodell und Durchsetzung (M1 offen; ADR 0008 Lizenz, ADR 0009 Apache-2 für das Repo) | Der Repo-Kern ist Apache-2.0; ein kommerzielles Modell existiert nicht | Grundsatzentscheidung, die jedem Partnervertrag vorausgeht: wie wird ein kommerzielles Feature markiert — signierte Lizenzstufe im Regelwerk, Build-Variante oder Vertragsbasis ohne technische Sperre? Jede Variante hat unterschiedliche Ops-Folgen (Schlüsselverwahrung, Update-Disziplin) |
| Partner-Verwaltungsoberfläche | Admin-CLI (validate/diff/simulate/sign) und Vier-Augen-Lifecycle existieren; grafische Konsole fehlt (DLP-7 in Review) | Partnerseitiges Publishen mit eigener Schlüsselverwahrung: Erweiterung des Lifecycle um Partnerrollen; Anschluss an INT-1-Gateway (geparkt) für Fremdsysteme |
| Deployment ohne Intune-Annahme | MSI (SCCM/GPO), Offline-Bündel, ADMX/Zwangsinstall-Dokumentation vorhanden | ISPs bedienen heterogene Kunden-Umgebungen: die vorhandenen Wege decken Windows vollständig ab; macOS/Linux-Kunden fallen unter Stufe 2 (Trigger beachten) |
| Fortschrittsmessung des Partners | Fleet-Status-Datei + MDM-Reader (`-FailOnStale`), SIEM-Weiterleitung opt-in | Aggregierte Übersicht (C6-1) und Reporting (DLP-8) machen den Kanal betreibbar; Erfolgsmessung bleibt inhaltsfrei — ein Verkaufsargument, kein Mangel |
| Update-Verteilung | Erweiterung über Chrome-Web-Store (Zwangsinstall zieht Updates automatisch); NMH über MDM-Republish; selbst gehosteter CRX-Weg dokumentiert | Für ISP-Portale: selbst gehosteter CRX-Pfad und Paketmirror; rechtliche Klärung der Update-Verantwortung im Partnervertrag |

### 4.2 Empfohlene Sequenz (Principal Reviewer)

1. **Pilot zuerst, Kanal danach.** Die ISP-Voraussetzungen sind überwiegend die geparkten
   P2-Pakete (A10, J5, INT-1, M3); sie sind bewusst zurückgestellt, damit der erste Pilot
   die Anforderungen real macht statt sie blind zu bauen. Der Kanal ist der zweite
   Gang-of-to-Market, nicht der erste.
2. **Zwei No-Regret-Entscheidungen jetzt:** (a) das Lizenz-Durchsetzungsdesign als ADR —
   jedes Partnergespräch landet bei dieser Frage, und sie ist billiger zu entscheiden,
   solange kein Vertragswerk existiert; (b) ein Design-Sketch zur Mandanten-Scoping-
   Durchsetzung (A10), weil er die Schlüsselverwahrung der Partner festlegt, die sich
   nachträglich nur schwer ändern lässt.
3. **Was nicht gebaut wird, bevor ein ISP verbindlich fragt:** Konnektoren für
   ISPspezifische Provisioning-Systeme, Abrechnungsintegration (M1/M2), Partner-
   Zertifizierung (INT-7/MISA).

## 5. Wie der CTO den Fortschritt im Blick behält

| Quelle | Was sie zeigt | Takt |
|---|---|---|
| Projekt-Board (GitHub Project, 187 Arbeitspakete) | Status je Arbeitspaket; geschlossen == erledigt, serverseitig synchronisiert (GitHub Actions, bidirektional) | jederzeit; bei Issue-Events und im Zeitplan |
| `TEST_REPORT.md` | maschinell erzeugter Teststand je Merge | je Merge |
| `docs/status/claim-matrix.md` | die belegte Aussagenfläche; Repository-Status „OK/PARTIAL/MISSING" je Anspruch | je Release-Änderung |
| `docs/status/ci-minutes-budget.md` | verbrauchte CI-Minuten und Push-Regeln | je Zyklus |
| `CHANGELOG.md` | öffentliche Änderungen unter [Unreleased] bis zum nächsten Release | je Merge |
| Dieses Dokument | Arbeitsströme, Kanalvoraussetzungen, Überwachungsgrößen | je Welle; nächste Aktualisierung nach der Rechtspaket- bzw. Pilot-Entscheidung |

## 6. Produktvarianten und neue Kanäle (Stand 2026-12-11)

- **Kanal A — MCP-Server A1 (läuft):** lokaler stdio-Node-Server auf der offiziellen MCP-SDK; vier Tools (`scan_text`, `scan_files`, `redact`, `policy_check`); Ausgaben metadata-only (kein Originalwert in irgendeinem Response-Feld, per Test erzwungen); `PG_MCP_POLICY` wird fail-closed gelesen; 13/13 Tests inkl. echtem stdio-Protocol-Smoke; Perf-Logging pro Aufruf (`engine_init` separat, warm/kalt) mit `node scripts/latency-report.js <log>`; Engine-Vertrag: `schemas/engine.contract.md`.
- **`pgscan` (Rust-CLI):** scannt stdin/Dateien mit `--min-confidence`, Ausgabe metadata-only JSON, Exit-Konvention 0 = clean / 2 = Funde / 1 = Fehler; cargo test ohne Fehlschläge (97 lib + 3 bin + 4 Integrationstests). Gate-Binary für Hook-, Pre-Commit- und CI-Gates.
- **Kanal B — VS-Code-Extension v0.1.0 (B0–B2 umgesetzt):** On-open/On-save-Scan mit der WASM-Engine in-process; Diagnostics + Quick-Fix mit typisierten Platzhaltern; „Scan workspace"-Kommando + Status-Item; registriert denselben stdio-MCP-Server für Copilot (VS Code ≥ 1.102). Copilot-PreToolUse-Hook-Gate (`vs-plugin/src/hook/pg-hook.mjs`): `permissionDecision` allow/deny, deny bei High-Severity per Default, Grund metadata-only, immer Exit 0, internes 4-s-Deny vor dem Plattform-Timeout (`timeoutSec: 10`), Consent-Installer-Kommando, JSONL-Audit metadata-only (`.pg-guardrail/audit.jsonl`). Pre-Commit-Consent-Installer (lefthook/husky, QuickPick) + Templates (`pre-commit.mjs` mit Exit 1 bei High-Severity, `github-workflow.yml`, `gitlab-ci.yml`, fail-on-severity). Paste-Redaktion per `DocumentPasteEditProvider` („Einfügen mit Privacy Guardrail") — angeboten, nie erzwungen; die API ersetzt eingefügten Inhalt und hat keinen Deny-Pfad. 39/39 Tests (10 Suiten); VSIX gebaut (`privacy-guardrail-vs-0.1.0.vsix`, ~5 MB, inkl. Hook + Templates + LICENSE) — Publikation wartet auf Eigentümer-Schritte (Publisher-Konto, Naming). Editor-E2E offen: echter Copilot-Agent-Deny, echte lefthook/husky-Installation, Paste-Widget-Verhalten, CI als Required-Check.
- **V4 — AI-Gateway-Plugin (Spike, keine Release-Zusage):** Node-HTTP-Detektionsdienst in `gateway-service/` (`/v1/analyze`, `/v1/anonymize`, `/v1/health`, `/v1/ready`, `/metrics`; Presidio-kompatible Fassade `/analyze`/`/anonymize` nur für die dokumentierte Oberfläche). Nutzt dieselbe WASM-Engine wie V1/V2, antwortet metadata-only und loggt keinen Text; echte NER über Transformers.js/BardsAI auf Node/CPU (kein „wasm“-Device, fest „cpu“), Warmup vor dem Listen fail-closed. Bench: p95 ≈ 148 ms, 1 KiB max 156 ms (300-ms-Gate erfüllt; 250 ms p95 Alarm). OpenPII-NER: P 40,3 %, R 65,6 %, F1 49,9 %, Typgenauigkeit 76,1 %, 6/34 Negativbeispiele; PERSON/PHONE/ORGANIZATION sind im Korpus nicht gelabelt (Typraum-Mismatch), echte Schwächen sind DATE-Recall und LOCATION-Präzision. Presidio-Kompatibilität nur für die dokumentierte Matrix; Live-Abgleich auf drei Texten zeigte identische Offsets und Antwortform (Presidio liefert zusätzlich überlappende Funde), Benchmark auf dem 6-Text-Korpus: exakt 9 / unsere 10 / Presidio 15 → Präzision 90 %, Recall 60 %; LiteLLM-Adapter-Spike gegen Mock-Upstream für 1.112.4/1.113.0/1.113.2, keine Aussage darüber hinaus, kein Lasttest. Nightly-CI konfiguriert, noch nicht auf GitHub gelaufen. Evidenz: `docs/status/gateway-evidence-ledger.md`; G0 und G1 per Eigentümerdeklaration erfüllt (ADR 0019).
- **KI Blocker (AI Site Shield, Stand 16.12.2026):** neues Produkt außerhalb der ADR-0017-Variantenliste; P0/P1-Fundament umgesetzt, Pilot noch nicht erreicht, kein GA. Details in §2.5.
- **Entscheidungen (ADR 0015/0016/0017):** eine WASM-Engine, ein Engine-Vertrag für alle Kanäle — Editor in-process (Spike: 5 KB ≈ 2,8 ms vs. 8 ms per Spawn; ~47 KB ≈ 150–170 ms; das 150-ms-Save-Budget ist realistisch bis ca. 40 KB bei wenigen Funden, als Budget dokumentiert), Gates via `pgscan`. Kill-Kalender beider Streams per ADR 0016 aufgehoben (bestehende Kundencommitments); die Beweis-Logik der Gates (Befehl + Exit + Artefakt) bleibt unverändert.

## Nicht geprüft / offene Punkte

- Die Schätzung „2–3 Wochen je Plattform" für Stufe 2 beruht auf der portablen Go-Basis und
  dem existierenden Windows-Muster, nicht auf einem begonnenen Umbau.
- Der Lizenz-Durchsetzungsentwurf ist eine zu treffende Entscheidung; dieses Dokument benennt
  die Optionen, wählt aber keine.
- M3 (Partner-/Reseller-Programm) ist ein Geschäftsarbeitspaket; die technischen Folgen
  stehen hier, das Programm selbst gehört in die Kommerzialisierungsschiene.
