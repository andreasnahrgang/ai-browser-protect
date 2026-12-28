<!-- doc-face: internal -->
<!-- Intern: nicht Teil der kuratierten öffentlichen Repo-Veröffentlichung. -->
# Masterdokument Weiterentwicklung — Privacy Guardrail Enterprise

| Feld | Wert |
|---|---|
| Stand | 2026-12-28 (W0.2–W0.6, W1′-Scheibe 1: GB1 inkrementell, Stufe-A-Fixtures, Drop-Parität, B-28-SIEM; W1′-Scheibe 2: Datei-Drop-Warnung, S2 1.9/1.10, SIEM-Validierung, version.js-Generator) |
| Basis | 0.7.0 (package.json); Board 187 Arbeitspakete (nicht auflösbar: 125 + 46 = 171), 78 erledigt, 12 bereit; Produktfamilie per ADR 0017 (2026-12-10) |
| Zweck | Einheitliche, deduplizierte Übersicht über alle geplanten Weiterentwicklungen und deren Schritte |
| Quellen | Siehe §13; die Quelldokumente bleiben unverändert und sind die Detail-Referenz |
| Status | Konsolidierung (Planungsdokument) — trifft keine Produktentscheidungen |

---

## 1. Lesart und Konsolidierungsregeln

- **Statusvokabular:** `aktiv` (in Arbeit) · `geplant` (ohne externen Trigger) · `geparkt` (mit Reaktivierungs-Trigger) · `konditional` (nur bei externer Nachfrage/Partner-Commit) · `bewusst nicht geplant` (Negative Abgrenzung, §11).
- **Konfliktregel:** Bei Widersprüchen zwischen Quellen gilt das **neuere Dokument**. Die beiden Großpläne vom 26.11.2026 (Basis 0.5.0, Issue-Backlog #3–#127) sind Rückgrat für Issue-IDs und ISO-Abläufe; für aktuelle Prioritäten und Status zählen die Dokumente vom 03.–07.12.2026. Aufgelöste Konflikte stehen in §10.
- **Aufwandsangaben:** `T` = Personentage, `PW` = Personenwochen, `PM` = Personenmonate. Die 26.11.-Pläne rechnen in PM-Blöcken, die 12/2026-Pläne in inkrementellen Wochen-/Tagesbudgets; Streuung ±30 % je Quelle.
- **Claim-Disziplin:** Alles hier ist intern. Nach außen gilt: Unveröffentlichtes nur mit Wortlaut **„geplant“**, und vor jeder Kommunikation eine neue Zeile in `docs/status/marketing-claim-matrix.md`. Planungsvokabular ist nicht als Produkt-Claim zitierbar (ADR 0013).
- **Entscheidungsdisziplin:** Eigentümer-Entscheidungen (u. a. C-2-Pivot, Lizenzmodell M1, Kanalwahl, MSIX) trifft dieses Dokument **nicht**; sie bleiben in §9 als offen markiert.

## 2. Ausgangslage (Kurzfassung)

Privacy Guardrail ist eine Produktfamilie mit gemeinsamem Erkennungskern (ADR 0017); Leitvariante V1 ist der Paste-Interceptor für Chrome/Edge: erkennt und ersetzt PII vor dem Einfügen in LLM-Chats. Erkennung läuft lokal, deterministisch (RE2-Muster + NER, 50-ms-Budget), kein Netz-Egress. Bewusste heutige Grenzen der Leitvariante: Datei-/Bild-Drag&Drop bleibt außerhalb des Schutzes — ein solcher Drop wird gewarnt, aber nicht geprüft; Eintippen wird nur über die optionale Typing-Review abgedeckt (standardmäßig aus; ADR 0020). Vollständig geprüft und aktiv sind Einfügen (Paste, text/plain), Text-Drag&Drop sowie strukturierte Tabellen im Paste- und Drop-Pfad, kein Feature-Flag (auditiert 2026-12-28: `paste-interceptor.ts:238-253,288-339`; 37 Tests über 33 Fixtures; Merge 9246071; 33 synthetische Fixtures, `check-structured-tables` exit 0; siehe `docs/status/capability-matrix.md`). SIEM-mTLS und die grafische Konsole sind implementiert und getestet (auditiert 2026-12-22: Go-Suite 216 PASS, siem 47 PASS inkl. mTLS-Tests; Konsole 13 Suiten/210 Tests + 15 node-Tests, UI Login/Status; siehe `docs/status/capability-matrix.md`), mit read-only SIEM-Status-/Validierungs-UI in den Options, ohne Konsole-UI über Login/Status hinaus. Extension-Oberfläche nur Englisch; Konsolen-Oberfläche deutsch, Enterprise nur Windows. V2 MCP-Server/Claude-Hook und V3 VS-Code-Extension ergänzen die Familie; V4 AI-Gateway-Plugin ist als Spike umgesetzt, ohne Release-Zusage, mit tenant-local statt device-local. Nächste Phase laut Roadmap: **Betrieb & Integration, nicht Kernfunktionen**. Operativ unmittelbar offen: Konfiguration der Signier-Schlüssel (`PG_RULES_SIGNING_KEY`/`PG_RULES_PUBLIC_KEY`). Seit dem 16.12.2026 kommt mit KI Blocker (intern AI Site Shield) ein weiteres Produkt hinzu: eine signierte Blockliste für KI-Sammelverzeichnisse und -Wrapper; das P0/P1-Fundament ist umgesetzt, Pilot und GA sind offen (§12).

## 3. Gesamtreihenfolge (Wellenmodell)

Die Quellen legen die Reihenfolge je Arbeitsstrom fest; über die Ströme hinweg ist nur teilweise geordnet. Vereinheitlicht ergibt sich:

| Welle | Inhalt | Status | Quelle |
|---|---|---|---|
| W0 | **W0′/W0″: Truth & Vollzug + Owner-Entscheide** — K-Paket, Distribution-Vollzug, Doku-/Claim-Nachzug, E-01…E-21 | aktiv (Truth-Pass, Claim-Matrix, Delivery-Inventur, Owner-Vorlagen) | capability-matrix, delivery-inventory, gate-witness |
| W1 | **W1′: Gate-Schließung** — GA2 (MCP), GB1/GB2 (VS Code), Stufe-A-Rest A1/A5, S2-Rest, S3-Rest, ADR-0024-Schritt 5 | geplant; Quartalsscheiben ≤3,6 PW | capability-matrix, mcp/vs-maintenance, adr 0024 |
| W2 | **W2′: Pilot-Vollzug** — SIEM-Pilot (4 Rollen), MCP A3 produktiv, Gateway P1-Härtung | geplant | adr 0021, gateway-plugin-umsetzungsplan |
| W3 | **W3′: Konsole** — ADR 0022 annehmen, OIDC real, Publisher, Audit-Hash-Kette, Fleet-Import, UI | geplant; nach ADR-Annahme | adr 0022, capability-matrix |
| W4 | **W4′: Typing-Ausbau & KI Blocker** — Rich-Editor-Adapter, KI-Blocker-Wiring, Registry-Dienst, Reporting-Telemetrie | geplant | open-limits, tests/shared/ai-site-shield |
| W5 | **W5′: konditional** — Stufe B (Word), MSIX, Partner/Mandanten, ISO-Programm | konditional, nur auf Owner-Votum | master §9/§12, E-01/E-02/E-13 |

*Abgeleitet (keine Quelle ordnet dies abschließend): Stufe A und Typing-Kern lassen sich in W1 sequenziell oder parallel fahren; die Ein-Stream-Regel (§8) verbietet nur parallele **Neukanal**-Streams, nicht parallele In-Product-Stränge.*

## 4. S1 — Strukturierte Inhalte (Excel → Word → PDF-Vorprüfung)

**Pfad 1 (Paste-Schutz A+B) ≠ Pfad 2 (Datei-Pre-Scan C = Pivot, anderes Privacy-Modell).** Bindend vor jedem Code: **Schritt 0 — ADR 0012 „Structured paste detection“ (angenommen 2026-12-14)** (1–2 T): trennt A+B von C; C-2 ausdrücklich ausgeschlossen bis eigene Folge-ADR; neue GEPLANT-Zeilen in der Claim-Matrix. Danach gilt: **eine Stufe pro Feature-PR/Release.**

### Stufe A — Excel/TSV zellweise (Status: im Code aktiv, Release offen — A1 teilweise (synthetische Fixtures 9246071; App-Captures/Messmatrix offen), A5 teilweise, 0.7.0 enthält Stufe A nicht, Stand [Unreleased])

| Schritt | Inhalt | Aufwand | Exit-Kriterium |
|---|---|---|---|
| A1 | Clipboard-Realitäts-Spike: synthetische Fixtures ≥4 Quellsysteme (Excel/LibreOffice/Google Sheets/Numbers) — **teilweise** (synthetische Fixtures umgesetzt, 9246071; App-Captures/Messmatrix offen) | 2–3 T | Fixtures + Erkenntnisse dokumentiert |
| A2 | Tabellen-Parser via `DOMParser`, keine neue Dependency; Größen-Caps; Fallback nur mit Kennzeichnung — **belegt** | 3–4 T | Parser + Caps + gekennzeichneter Fallback |
| A3 | WASM-API `detect_company_cells`: zellweise Company-Rules, globales Zeitbudget mit Partial-Scan-Flag; keine neuen kanonischen Audit-Felder — **belegt** | 4–5 T | API + Budget-Flag grün |
| A4 | Overlay-Tabellenansicht: zellweise Freigabe/Ablehnen, Severity-Lock pro Zelle, a11y — **belegt** | 4–5 T | Review-UI nutzbar |
| A5 | Redaktion pro Zelle + Round-Trip (Ersetzung beim Paste) — **teilweise** | 3–4 T | Redigierter Paste nachvollziehbar |
| A6 | Guards/Pack-Checker/E2E — **belegt** | 2–3 T | Checks in CI |
| A7 | Docs/Claims/Versionierung | — | Claim-Zeilen + Doku aktualisiert |

Code-Touchpoints: `paste-interceptor.ts::processPaste`, `wasm-bridge.ts`, `overlay-model.ts`, `company-rule-bundle.ts`. Wert: Zellgrenzen = präzisere Erkennung, weniger Fehlalarme (Zielgruppe: Daten-/Controlling-Teams, alle Enterprise-Nutzer).

### Stufe B — Word/HTML struktur-bewusst (Status: geplant · 2–4 Wo → Release 0.8.0)

| Schritt | Inhalt | Aufwand |
|---|---|---|
| B1 | Word-HTML-Korpus: ≥4 Quell-Varianten × ≥8 Fragment-Typen (Textfelder, Fußnoten, Kopfzeilen …) | 2–3 T |
| B2 | Block-Extraktion + blockweise Detektion | 4–5 T |
| B3 | Overlay-Block-Ansicht mit Sanitization | 4–5 T |
| B4/B5 | Guards + Docs/Claims | — |

Kernnutzen: versteckte Fragmente (Textfelder, Fußnoten, Kopfzeilen) werden sichtbar.

### Stufe C-1 — PDF-Pre-Scan (Status: konditional, nur bei Tenant-Nachfrage · 4–6 Wo → Release 0.9.0)

C1.1 pdf.js-Spike 3–4 T (Go/No-Go, Offscreen-Document) · C1.2 Textextraktion mit Ehrlichkeits-Anzeige („keine Textebene“-Kennzeichnung Pflicht) · C1.3 separate Aktion, **kein** Upload-Interceptor · C1.4 Speicher-Handling + Privacy-Garantie-Erweiterung 3–4 T · C1.5/6 Tests/Docs. Warnt, redigiert **nicht** die Datei.

### Stufe C-2 — Datei-Interceptor/Dokumenten-Gateway: **bewusst NICHT geplant** (~2–3 Monate, hoher Aufwand). Produkt-Pivot mit anderem Privacy-Modell; nur als bewusste Eigentümer-Entscheidung mit eigener ADR. Nie als „Erweiterung“ kommunizieren.

**Nicht geprüft (ausdrücklich offen):** pdf.js-CSP-Spike, Word-HTML-Varianten, ob LLM-Chats Tabellen sinnvoll annehmen. Größte Bedrohung laut Evaluierung: Scope-Creep.

## 5. S2 — Eintippen/Drag&Drop (Strang 1, Public Build, CWS-Prüfung · Status: Kern umgesetzt (1.0–1.4, ADR 0020), 1.9/1.10 umgesetzt in b42ebbd; Rest: 1.11 Rollout/CWS + Live-E2E ownergeführt, 1.5–1.8/W4 als Ausbau ≈ 7–10 PW)

Ziel: Review-vor-Senden statt nur Paste-Schutz. **Der eigentliche Sicherheitsgewinn ist das Pre-Send-Gate**; DnD und Rich-Editor sind zweite Welle (W4).

| Schritt | Inhalt |
|---|---|
| 1.0 | Truth-Pass/Claim-Abgleich (was darf „geplant“ heißen) |
| 1.1 | ADR „Typing Review“ — **kein Keylogging**, nur Entprellen + lokale Vorschau |
| 1.2 | Composer-Beobachtung (textarea/contenteditable) |
| 1.3 | Entprellte Erkennung DETECT_PII, lokale Vorschau (400–600 ms) |
| 1.4 | **Pre-Send-Gate** (Kerngewinn) |
| 1.5 | Text-Ersetzung (setRangeText/execCommand) |
| 1.6 | Datei-/Text-DnD mit Größenlimit; Bilder erst warnen/blocken — OCR als eigenes Inkrement |
| 1.7 | Rich-Editor-Adapter ProseMirror/Lexical/Quill (W4) |
| 1.8 | Restrisiken dokumentieren: Autofill, Diktat, programmatische Inserts |
| 1.9 | Policy/Settings/Audit-Anbindung |
| 1.10 | Testmatrix |
| 1.11 | Rollout/CWS-Prüfung |

Querschnitt: Bypass-Resistenz (D2/D3: beforeinput/input/drop/IME/Kontextmenü) ist Teil des Strangs und deckt sich mit iso-plan C.2 (6–10 PM, älterer Blockansatz). *Überholt durch die C-2-Entscheidung vom 07.12.: iso-plan C.5 „Datei-/OCR-Prüfung via Upload-Interception“ (10–15 PM) — siehe §10.*

## 6. S3 — SIEM-mTLS (Strang 2, Enterprise Build, host-seitig · Status: **implementiert und getestet**, Rest: Settings-/Status-UI, Schema-Custody, Pilot)

Off-store (nativeMessaging + `https://*/*` → nicht bei CWS einreichen). Voraussetzung für Banken-/Behörden-Pilots. Schritte: 2.0 ADR/Threat-Model → tls-Config (`certFile`/`keyFile`/`caFile`) → ACL-Custody (Keys nie durch Extension/chrome.storage) → TLS-Transport → Fehlertaxonomie/Backoff/Spool-Cap → Settings-UI ohne Secrets → `GET_SIEM_STATUS`/`VALIDATE_SIEM_CONFIG` → Rotation mit <30-Tage-Warnung → Testmatrix → Doku/DPO → Bank-/Behörden-Pilot. Bearer-Token bleibt **expliziter** Fallback, kein stilles Downgrade.

Ist-Stand: implementiert und getestet (auditiert 2026-12-22: `go test -count=1 ./...` 216 PASS, im siem-Paket 47 PASS inkl. mTLS-Tests, ADR 0021; siehe `docs/status/capability-matrix.md`).

## 7. S4 — Grafische Verwaltungskonsole (Strang 3 · Status: Backend-Kern vorhanden (RBAC umgesetzt), UI-Ausbau und Abschlussgates offen; ADR 0022 vorgeschlagen · 10–16 PW)

**Separates Produkt**, nicht Teil der Extension. Empfehlung: kundengehostete Svelte-Web-Konsole + OIDC-RBAC (lokale Single-Admin-Variante 5–7 Wo nur für Piloten). Rollen: viewer/author/reviewer/approver/publisher/admin; Vier-Augen-Prinzip API-enforced. **Harte Grenze: verarbeitet nur Policy/Regelwerke/Ledger/Fleet-/Audit-Metadaten — KEINE Prompts, PII oder Vault-Inhalte.** Signaturschlüssel im HSM/OS-Keystore. Schritte: 3.0 ADR → 3.1 Core-Extraktion (aus `admin-cli.ts`/`rule-lifecycle.ts`) → 3.2–3.4 Backend/AuthN/AuthZ/CSRF → 3.5 RBAC + Vier-Augen → 3.6 Policy-Editor + Simulator → 3.7 Lifecycle-UI → 3.8 Signieren/Publizieren → Fleet-Ansicht via status.json-Import → Audit-Ansicht mit Hash-Chain-Verify → 3.9 Mandanten/Partner (konditional, erst nach erstem Partnervertrag) → Deployment → Pen-Test → Rollout/Doku. Heute aus DLP-7 offen: RBAC-Rollen **umgesetzt**; offen: Publish-UI, Fleet-Import, Audit-Hash-Kette.

Ist-Stand: rudimentär vorhanden und getestet (auditiert 2026-12-22: console-api/core/web, UI Login/Status-only, 13 Suiten/210 Tests + 15 node-Tests grün; Ausbau W3 offen; siehe `docs/status/capability-matrix.md`).

## 8. S9 — Produktvarianten und neue Kanäle: MCP (V2), IDE-Plugin (V3), AI-Gateway (V4) (Status: konditional · Ein-Stream-Regel)

**Gemeinsames Phase-0-Fundament (vor jedem Kanal-Code):**

| Schritt | Inhalt | Aufwand | Gate |
|---|---|---|---|
| S0.1 | Design-Partner & Kanal-ADR (mit Alternativen + Kill-Datum) | 2–4 PW | **G0: 2 schriftliche Pilot-Commits** (per Eigentümerdeklaration erfüllt, ADR 0019) — ohne G0 kein Code |
| S0.2 | Engine-Extraktion: Detection-Core als versioniertes Artefakt (CLI `pgscan` + HTTP-Service, Semver) | 3–4 PW | — |
| S0.3 | Code-PII-Korpus + FP/FN-Baseline (synthetisch; „Laborkorpus, keine Feldgarantie“) | 2 PW | — |

**Ein-Stream-Regel (ADR 0023):** nur ein Adapter/Kanal gleichzeitig aktiv; „aktiver Kanal“ = Kanal mit begonnener Gate-/Aktivierungsarbeit; Gate-Register GA1/GA2/GB1/GB2/G2/G3/I0. Kill-Kriterien je Variante: für V2/V3 per ADR 0016 aufgehoben, für V4 gilt ein eigener Rhythmus; G0 scheitert → keine neue Variante. Kanal-Coverage-Matrix (mcp-eval Anhang A) ist pflichtgehaltenes Artefakt.

| Kanal | Bedingung | Kern-Schritte | Kill |
|---|---|---|---|
| MCP-Server (advisory: „Kanal ja, Produkt nein“) | G0 erfüllt (ADR 0014/0016) | A1 stdio-MVP 2–3 PW (scan_text/scan_files, redact, policy_check; metadata-only) → A2 deterministische Gates 3–4 PW (Claude-Code-Hooks, Pre-Commit, CI-Actions; Fail-open/closed je Hook schriftlich) → A3 Enterprise 4–6 PW (Remote-MCP OAuth 2.1, EU-Hosting/AVV, signierte Bundles, SIEM) → A4 Distribution 1 PW | Kein zahlender Pilot nach GA2+8 Wo → kein A3/A4 |
| VS-Code-Extension | G0 erfüllt (ADR 0014/0016) | B1 MVP 4–6 PW (on-save <150 ms ohne NER, Quick-Fix-Redaktion; ADR 0015: WASM in-process für den Editor, `pgscan` nur für Gates) → B2 Gates 3 PW (Hook-Installer mit Team-Consent, CI-Template; vorher klären: DocumentPasteEditProvider blockbar? Terminal umgeht Hooks) → B3 Enterprise 3–4 PW (Managed-Settings schwächer als Chrome; .vsix/Intune; Fork-Matrix Cursor/Windsurf) | Kein Pilot nach GB2 oder Microsoft natives Masking (vscode#304930) → kein B3 |
| JetBrains (Enterprise-Java-Lane) | **≥2 schriftliche Java-lastige Design-Partner-Commits** | C0 Spike 2 PW (Kotlin, CheckinHandler-Prototyp, macOS-Notarisierung; ohne Go: Stream endet) → C1 Plugin-MVP 5–7 PW (IDEA zuerst) → C2 Commit-Gate 2–3 PW → C3 Marketplace 3 PW (Junie-Cross-Listing-Synergie) | Keine Konversion nach GC2 → einstellen |
| AI-Gateway (V4; LiteLLM/Bifrost) | G0: per Eigentümerdeklaration erfüllt (ADR 0019); D1 LiteLLM zuerst | G1 LiteLLM zuerst (Tier-Grenze verifizieren) → G2 Bifrost via Presidio-Provider (Enterprise-Lizenz, Cache-Isolation, fail_closed) → G3 Kong/Portkey nur bei weiteren Commits; **Stream H** (Server-Vault, Round-Trip-Restorer, Streaming-Restorer, MCP-Hooks, Policy-Compiler, Audit-Emitter) **freigegeben, da D2 per Eigentümerdeklaration auf „Ja" geändert wurde (ADR 0019)**; **Stream I** (Azure) nur nach I0-Go mit Azure-Shop-Partner (Absorptionsrisiko) | 8-Wochen-Rhythmus; Bifrost-Stufenplan (0 Entscheidung → 1 Detektionsservice/Presidio-Fassade 4–8 Wo → 2 Go-Plugin reversible Pseudonymisierung 8–16 Wo (D2=Ja, ADR 0019) → 3 Enterprise-Provider-Partnerschaft) |

**Update 2026-12-10 (ADR 0015/0016; Stand 2026-12-22):** Stream B (VS-Code) ist seit dem 2026-12-10 aktiv; B0/B2 umgesetzt; B1-Teile umgesetzt, **GB1-Leistungsziel offen** (p95 <150 ms) — das Editor-E2E bleibt offen (Owner-Testplan). Die Kill-Kalender beider Streams sind per Eigentümerentscheidung aufgehoben (ADR 0016; bestehende Kundencommitments); die Beweis-Logik der Gates bleibt unverändert. A1 (MCP-Server) läuft; `pgscan` existiert als verifizierte Rust-CLI (cargo test ohne Fehlschläge; Hook-Demo).

**Korrektur zur Paste-API (2026-12-10):** Die Frage „DocumentPasteEditProvider blockbar?" ist beantwortet: Die API — stabil seit VS Code 1.97 — ersetzt eingefügten Inhalt und hat **keinen Deny-Pfad**; die früher zitierte Issue-Nummer #312890 war falsch (anderes, geschlossenes Issue zu Read-only-Dateien). „Blockt Paste" ist nie claimbar.

**Update 2026-12-11 (ADR 0017):** Das AI-Gateway ist Variante V4 der Produktfamilie, nicht das Produkt; V1 Browser-Extension bleibt Leitvariante. Für V4 gilt „tenant-local/self-hosted“, nie „device-local“. G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019); D1–D4 sind angenommen (LiteLLM zuerst, De-Anonymisierung per ADR 0019 freigegeben, kundengebetriebener Dienst mit Helm/Support durch PGE, DE+EN mit IBAN/Personalausweis/Steuer-ID, NER gemessen, aber kein Gate). Der Detektionsservice ist als Spike umgesetzt: dieselbe WASM-Engine, metadata-only, echte NER; Bench p95 ≈ 148 ms, OpenPII F1 49,9 % (Labelraum-Einschränkung: PERSON/PHONE/ORGANIZATION nicht gelabelt), Presidio-Fassade nur für die dokumentierte Oberfläche, LiteLLM-Spike für 1.112.4/1.113.0/1.113.2, Nightly-CI noch nicht auf GitHub gelaufen. G1 (Vault/Round-Trip) gilt per Eigentümerdeklaration als erfüllt (ADR 0019); der In-Memory-Vault ist umgesetzt, externes KMS offen. Evidenz: `docs/status/gateway-evidence-ledger.md`.

Offene Fragen hierzu: DPO/Legal #23 (LLM-basierte Klassifikation) gilt für alle Kanal-Claims; Codex-Sandbox × Hook-Spawn; Naming/Markenschutz `pgscan`; Remote-MCP AVV + EU-Hosting; DPIA vor Produktivsetzung (G3).

## 9. Offene Eigentümer-Entscheidungen (dieses Dokument entscheidet NICHT)

1. **C-2 Datei-Interceptor/Dokumenten-Gateway** — Pivot ja/nein; braucht Votum + eigene ADR (§4) — Status: offen.
2. **M1 Lizenzmodell & -Durchsetzung** — Grundsatzentscheidung **vor** jedem Partner-/ISP-Vertrag. Optionen: signierte Lizenzstufe im Regelwerk / Build-Variante / Vertragsbasis ohne technische Sperre. No-Regret jetzt: Lizenz-Durchsetzungs-ADR — Status: offen.
3. **Kanalwahl** (S9) — nicht vorab; G0/G1 sind per Eigentümerdeklaration erfüllt (ADR 0019) — Status: entschieden per ADR 0023 (Kanaldefinition/Ein-Stream).
4. **MSIX** — offen bis MSI-Feldexperience (§7-Deployment) — Status: offen.
5. **Typing-Modell** — Empfehlung: entprellt + Pre-Send-Gate (open-limits §6) — Status: entschieden per ADR 0020 (Default off).
6. **mTLS-Custody** — Datei+ACL für Pilot, HSM für Banken (open-limits §6) — Status: entschieden per ADR 0021 (A für Pilot).
7. **Konsole-Hosting** — Empfehlung: kundengehostet (open-limits §6); **Konsole-Auth** — Empfehlung: OIDC — Status: offen.
8. **CWS-Enterprise-Build** — off-store (§6 begründet) — Status: offen → Richtung entschieden 2026-12-28 per Eigentümermandat: Enterprise-Build off-store (E-09, Empfehlung A).

## 10. Dedupe & aufgelöste Konflikte (Regel: neueres Dokument gewinnt)

| Konflikt | Auflösung |
|---|---|
| iso-plan C.5 „Datei-/OCR-Prüfung via Upload-Interception“ (10–15 PM, 26.11.) | **Überholt** durch C-2-Urteil vom 07.12.: Upload-Interceptor ist Pivot, bewusst nicht geplant (§4). |
| iso-plan D.1 „SIEM-Partnerzertifizierungen Sentinel/Splunk/QRadar“ (2–4 PM, 26.11.) | **Überholt** durch INT-6-Parkung vom 04.12.: Konnektoren geparkt; jetzt gilt S3 SIEM-mTLS zuerst. |
| ent-plan Ph0–Ph2 P0-Blocker/Policy-Plattform (26.11., 0.5.0-Basis) | Largely abgearbeitet im Board (78/187); als Issue-Backlog-Referenz (IDs #3–#127) weiter gültig, nicht als Reihenfolge. |
| Stufe-A-Beschreibungen in dateien/roadmap/scan-plan | **Dedupliziert** zu einer kanonischen Schrittliste (§4 Stufe A); scan-plan ist Detail-Referenz. |
| Aufwand Doppelnennungen (G-Items vs. Phasenblöcke) | Beide behalten, klar getrennt: G-/INT-/DLP-/J-/H-/L-IDs = Board-Arbeitspakete (roadmap); PM-Blöcke = iso-plan Workstreams. |

## 11. Negative Abgrenzung (bewusst NICHT geplant)

- **C-2 Datei-Interceptor** — bis Eigentümer-Votum (§9.1).
- **LLM-basierte Klassifikation** — im Evaluierungszeitraum nicht; nur on-device denkbar; DPO offen #23.
- **Full-DLP-Eigenbau/Netzwerksensor** — verworfen (26.11.); Positionierung: Ergänzung zu Netzwerk-DLP/CASB und LLM-Gateways, kein Ersatz.
- **ISP-Bausteine vor verbindlicher Anfrage** — Provisioning-Konnektoren, Abrechnung (M1/M2), Partner-Zertifizierung (INT-7/MISA).
- **Parallele Adapter-Streams** (S9) — Ein-Stream-Regel.
- **macOS/Linux vor Trigger** — siehe §7-Plattform; keine Architekturarbeit vor Reaktivierung.
- **Claims vor Umsetzung** — „Dokumenten-Scan“ nur gemäß aktueller Marketing-Matrix (Claim 17: OK mit Scope, auditiert 2026-12-22; `docs/status/marketing-claim-matrix.md:78`).

## 12. Weitere geparkte/geplante Blöcke (Kurzfassung mit IDs)

- **Erkennungsqualität:** Benchmark-Gates in CI (geplant, klein, zuerst) → G2 Mehrsprachigkeit + G6 Kontext-/Custom-Recognizer (geplant, nach Stufe A) → G5 Drift/Model Cards + G7 Performance-Budgets (geplant) → G3 Per-Tenant-Tuning + G4 FP/FN-Feedback-Loop (geparkt bis Pilotfeedback). EDM gehashte Kundendaten-Sets: iso-plan C.4, 8–12 PM (konditional).
- **Betrieb:** Reporting/Dashboards DLP-8 + Fleet-Übersicht C6-1 (geplant); Vorfall-Meldeprozess DLP-6 (geplant, erst nach Pilot); GEPARKT: INT-1 Integrations-Gateway, INT-3 Policy-Mapper (Purview/Google), INT-4 Identitätsadapter (Entra/Okta), INT-6 SIEM-Konnektoren — Reaktivierung bei Pilot-/Ausschreibungsbedarf („Konzerne kaufen Anschlüsse, keine Bausätze“).
- **Plattform/UI/Tests:** macOS/Linux **geparkt** mit Triggern (>~20 Apple-Geräte im Gespräch, Audit-Vorgabe, erster Linux-Kunde; je ~2–3 Wo; .pkg/Notarisierung/Jamf/Kandji bzw. .deb/.rpm/Ansible; oswrap-Tests bleiben grün). MSIX offen nach MSI-Feldexperience. J1 UI DE/EN + J2 WCAG 2.2 AA (geplant; Ausschreibungs-Voraussetzung). H6 Fuzzing, L3–L7 E2E-/Chaos-/Upgrade-Matrizen (geplant).
- **Sicherheit:** externer Pen-Test H7 + Security-Whitepaper I5 (zu beauftragen, Standard-Eintrittskarte); intern LGPL-Review der 10 SBOM-Bildverarbeitungs-Komponenten + 5 Lizenz-ungeklärte.
- **Compliance/Markteintritt (exec-summary §2, Reihenfolge entschieden):** ① Verteilung abschließen (Signier-Schlüssel; Verteilungswege maschinell geprüft; Distributions-Vollzug 22.12. erfolgt — Commits gepusht, b2b/main = e51ef68; Trust-Root-/CI-Secret-Eintrag bleibt offen (Owner); Beleg: `docs/status/plan-delivery-inventory.md`) → ② Rechtspaket (AVV, DSMS, EU-AI-Act-Einstufung, Exportprüfung; DPIA-Entwurf wartet auf Behörden-/DSB-Freigabe; ohne AVV kein Enterprise-Abschluss) → ③ externer Pen-Test + Whitepaper → ④ ISO-27001-Vorbereitung Stufe 1 (Geltungsbereich, Risikoregister, SoA, Richtlinienset) → ⑤ Lizenz-/Preismodell + Supportstufen → ⑥ Pilotkunde. Bis Pilotreife ~6–8 Wochen parallel. **ISO-Zertifizierung = Organisation (ISMS/AIMS), nicht das Produkt:** ISO 27001 Monat 1–12 (53–90 PM, DAkkS, ISMS-Plattform Vanta/Drata EU prüfen, Eramba), ISO 42001 Monat 13–21 (38–62 PM); iso-plan-Gesamtsumme 206–330 PM als Backlog-Größe (kein Termin); Voraussetzung 5–8 FTE Eng + 2–4 GRC + 1–2 Product (kein Plan); Reihenfolge 27001→42001; Microsoft-Integration zuerst.
- **KI Blocker (AI Site Shield, Stand 16.12.2026):** neues Produkt außerhalb der ADR-0017-Varianten. **P0/P1-Fundament umgesetzt:** Registry-Manifest-Validierung, Capability-Fingerprint/Risk-Tiers, Policy-Normalisierung, DNR-Regel-Generierung (reine Logik), Canary-/Rollout-Logik, Seed-Katalog (35 Einträge: 20 aktive Verzeichnisse/Aggregatoren, 15 Kandidaten), JSON-Schema, Managed-Policy-Namespace `aiSiteShield`; Tests unter `tests/shared/ai-site-shield/`. **Noch nicht umgesetzt:** DNR-Permission/-Verdrahtung in der Extension, Interstitial, Sync-Scheduler, Crawler-/Registry-Dienst, Paket-Transport (der NMH-Envelope ist strikt `company-secrets`). **Nächste Schritte:** Extension-Verdrahtung in vier kleinen PRs, Registry-Dienst mit Postgres, signierter Manifest-Transport, Canary 1/10/100, Rollback-RTO 30 min, Vier-Augen-Prinzip. **Status: P0/P1-Fundament → Pilot → kein GA.** Konzept/Betrieb: `docs/strategy/ai-endpoint-shield-concept.md`, `ai-endpoint-shield-operations.md`; ADR 0025 ist offen, geführt in `docs/management/development-plans-open-limits.md` §6.
- **Vertrieb ISP (roadmap §4, 2. Gang-to-Market):** Voraussetzungen A10 Mandantenfähigkeit (geparkt; Pack-Schema trägt bereits `tenantId`; Scoping-Design offen), J5 White-Label (geparkt), M1 Lizenzmodell (§9.2, VOR Partnervertrag), Partner-Publish-Oberfläche (INT-1), self-hosted CRX + Paketmirror für ISP-Portale. No-Regret jetzt: Lizenz-Durchsetzungs-ADR + Mandanten-Scoping-Design-Sketch. M3 Partner-/Reseller-Programm = Geschäftspaket.
- **Anonymisiertes Management-Reporting (Stand 17.12.2026):** familienweite Management-Kennzahlen als Aggregate – verrauscht (Laplace), gebucketet, k-supprimiert, ohne Inhalte, ohne Geräte-IDs. Umgesetzt in `src/shared/reporting/`: `metric-catalog.ts` (10 Metriken: `installations_active`, `activation_rate`, `protected_values`, `company_rule_effectiveness`, `false_positive_rate`, `policy_enforcement`, `ai_blocker_effect`, `latency_reliability`, `retention`, `audit_integrity` über die Varianten browser, mcp, vscode, gateway, ai-blocker), `privacy.ts` (Laplace-Rauschen, Bucketing, k-Suppression, ε-Komposition), `suppression.ts` (komplementäre Suppression, Carry-Forward über Berichtsperioden), `secure-aggregation.ts` (additive Secret Shares, keine Geräte-IDs), `management-report.ts` (`buildManagementReport`, `renderManagementReport`); Schema `schemas/management-report.schema.json`. k-Schwelle Default 20, harte Untergrenze 5; ε 0,1 je Metrik im Code (Katalog nennt 0,12/0,08 — Dokuangleichung offen; Budget je Metrik einmal pro Report); Retention 13 Monate für Aggregate derzeit nur spezifiziert, nicht implementiert, keine Rohbeiträge. Tests: 23 in 4 Suiten (privacy 6, management-report 8, suppression 4, secure-aggregation 5); Gesamtsuite-Altzahl 2.283 Tests grün (nicht auflösbar; Autoritätsquelle `docs/status/metrics.json`, Stand 2026-12-12: 1.648 Jest-Tests in 179 Suiten, 170 Go-Tests); `tsc` clean. Interface-Regeln (Mockup `docs/management/management-reporting-dashboard.html`): feste Karten je Metrik, Filter nur oberhalb der k-Schwelle, unterdrückte Zellen als „<k“, kein Drill-down unter k, kein Export kleiner Zellen, sichtbares ε-Budget und Stand-Datum. Dokumente: `docs/management/management-reporting-katalog.md` (Metrik-Spezifikation), `docs/release/management-reporting-partner-test-guide.md` (Partner-Testanleitung). **Offen:** echte Telemetrie-Erfassung in den Produkten, Aggregations-Server, Verwaltungs-UI in der Konsole (bisher Mockup), DPIA/Betriebsvereinbarung. Kein GA-Termin.

## 13. Quellen (allesamt unverändert; Detail-Referenz)

| Kürzel | Pfad |
|---|---|
| roadmap | `docs/management/cto-technical-roadmap.md` (Stand 2026-12-11) |
| open-limits | `docs/management/development-plans-open-limits.md` (Stränge 1–3, Wellen, offene Entscheidungen) |
| exec-summary | `docs/management/executive-summary.md` (Schritte ①–⑥, §5-Ausbaustufen) |
| scan-plan | `docs/status/ai-dokumenten-scan-entwicklungsplan.md` (A1–A7/B/C1-Schritte, 2026-12-07) |
| scan-eval | `docs/archive/dokumenten-scan-evaluierung.md` (Principal-Urteil Pfad 1 vs 2, 2026-12-07) |
| dateien | `docs/archive/dateien-weiterentwicklung.md` (2026-12-03, Analyse) |
| os-coverage | `docs/archive/os-coverage-weiterentwicklung.md` (macOS/Linux-Trigger) |
| mkt-claims | `docs/status/marketing-claim-matrix.md` (Claim-Disziplin, Claim 17 GEPLANT) |
| mcp-eval | `docs/strategy/mcp-server-vs-plugin-evaluierung.md` (Kanäle A/B/C, Phase 0) |
| gw-eval | `docs/strategy/ai-gateway-plugin-evaluierung.md` (Zusammenführungs-Stub; inhaltlich in `gateway-plugin-umsetzungsplan.md`; Streams G/H/I, Phase 0) |
| bifrost | `docs/strategy/gateway-plugin-umsetzungsplan.md` (Bifrost-Stufenplan; Lücke: Originalvorlage liegt in diesem Checkout nicht vor) |
| ent-plan | `docs/plans/privacy-guardrail-enterprise-plan.md` (26.11., 10 Phasen, Issue-IDs) |
| iso-plan | `docs/plans/AI-Chat-DLP-Integrations-und-ISO-Zertifizierungsplan.md` (26.11., Phasen A–D, ISO-Zeitpläne) |
| owner-test | `docs/release/owner-test-plan.md` (Pilot-Evidenz-Priorisierung aus Realität) |
| capability-matrix | `docs/status/capability-matrix.md` (generiert; 22 Claims) |
| family-sheet | `docs/status/plan-family-sheet.md` (generiertes Familienblatt) |
| gate-witness | `docs/status/plan-gate-witness-table.md` (Gate-Zeugen/Kill-Checkpoints) |
| delivery-inventory | `docs/status/plan-delivery-inventory.md` (gebaut-aber-nicht-ausgeliefert) |
| capacity-feeder | `docs/status/plan-capacity-feeder.md` (gemessene Git-Kapazität) |
| truth-retro | `docs/status/truth-retro-ledger.md` (Korrekturprotokoll) |

*ADR 0012 (angenommen 2026-12-14) ist Voraussetzung für §4; ADR 0013 regelt die Doc-Klassifikation dieses Dokuments.*
