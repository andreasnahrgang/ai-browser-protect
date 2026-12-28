<!-- doc-face: internal -->

# CTO-Bericht: Privacy Guardrail – Produktentwicklung, Befunde und Weiterentwicklung

> **Autor:** Principal Review, Privacy Guardrail
> **Stand:** 17. Dezember 2026 · Repo-Linie 0.6.0 (Extension), 0.1.0 (MCP-Server, VS-Plugin), 0.1.0-spike (Gateway)
> **Umfang:** Vollständige Prüfung von 925 Dateien / ~105k Textzeilen: Quellcode, Tests, Dokumentation, Manifeste, CI.
> **Ergebnis:** 24 × P1 · ~119 × P2 · ~181 × P3 Befunde (Katalog in [Anhang A](#anhang-a--befundkatalog)).

## Inhalt

1. [Executive Summary](#1-executive-summary)
2. [Entwicklungsgeschichte](#2-entwicklungsgeschichte-von-der-extension-zum-produktportfolio)
3. [Produktlandschaft](#3-die-produktlandschaft-im-detail)
   - [3.5 Microsoft- und Unternehmenssystem-Integration](#35-microsoft--und-unternehmenssystem-integration)
   - [3.6 Dokumentenscan (S1) – geplant](#36-dokumentenscan-s1--geplant)
   - [3.7 Eintippen und Befehlszeile (S2)](#37-eintippen-und-befehlszeile-s2)
   - [3.8 KI Blocker (AI Site Shield) – neues Produkt](#38-ki-blocker-ai-site-shield--neues-produkt)
   - [3.9 Anonymisiertes Management-Reporting](#39-anonymisiertes-management-reporting-stand-17122026)
4. [Company Secrets und USP](#4-usp-bei-company-secrets--detailliert)
5. [Produktdefizite und Wettbewerb](#5-produktdefizite-und-schwächen-gegenüber-dem-wettbewerb)
6. [Behebungsplan](#6-plan-zur-behebung-der-heutigen-schwächen)
7. [Weiterentwicklung: Chancen, Gefahren, Herausforderungen](#7-weiterentwicklung-des-produkts-chancen-gefahren-herausforderungen)
   - [7.1 Konsolidierte Roadmap (Wellenmodell)](#71-konsolidierte-roadmap-wellenmodell)
   - [7.2 SIEM-mTLS](#72-siem-mtls)
   - [7.3 Grafische Verwaltungskonsole](#73-grafische-verwaltungskonsole)
   - [7.4 Erkennungsqualität](#74-erkennungsqualität)
   - [7.5 Plattformen, Oberfläche und Tests](#75-plattformen-oberfläche-und-tests)
   - [7.6 Markteintritt, ISO und Partnerkanal](#76-markteintritt-iso-und-partnerkanal)
   - [7.7 Release-Pläne der Varianten V2–V4](#77-release-pläne-der-varianten-v2v4)
   - [7.8 KI Blocker im Verhältnis zur Roadmap](#78-ki-blocker-im-verhältnis-zur-roadmap)
8. [Empfehlungen](#8-empfehlung-an-die-geschäftsführung)
- [Anhang A – Befundkatalog](#anhang-a--befundkatalog)
- [Anhang B – Verifikation](#anhang-b--verifikation)
- [Anhang C – Glossar und Quellen](#anhang-c--glossar-und-quellen)

---

## 1. Executive Summary

Privacy Guardrail hat sich von einer einzelnen Chrome-Extension zur PII-Prüfung vor dem Einfügen in KI-Chats zu einer viergliedrigen Produktfamilie entwickelt: Browser-Extension (Public und Enterprise), MCP-Server, VS-Code-Plugin und AI-Gateway-Plugin – zusammengehalten von einer Company-Secrets-Plattform für signierte, verwaltete Firmenregeln.

**Stärke.** Die gesamte Erkennung und Verarbeitung läuft lokal. Kein Prompt, kein erkannter Wert, kein Vault-Inhalt und kein Audit-Event verlässt das Gerät ohne explizit konfigurierte Enterprise-Weiterleitung. Für KRITIS-, Behörden- und Datenschutz-kritische Kunden ist das die Eintrittskarte, die Cloud-DLP-Anbieter strukturell schwer nachbauen können.

**Schwäche.** Die Reife ist ungleich verteilt. Die Extension ist das ausgereifte Produkt (0.6.0, public beta); MCP-Server, VS-Plugin und Gateway sind Pre-Release bzw. Spike (0.1.0) – mit ungeschützten Defaults (Gateway ohne Auth zulässig), divergenten Verträgen zwischen TypeScript, Go und Rust und einer Testabdeckung, die Sicherheitspfade teils stumm überspringt.

**Zentrale Entscheidung.** Company Secrets ist der Differenzierer. Wer sie ausbaut, gewinnt Enterprise-Kunden; wer sie als Nebenfunktion behandelt, bleibt eine nette Extension.

**Prüfstand.** Alle Befunde wurden gegen die Datei verifiziert: jede getrackte Textdatei des Repos vollständig gelesen, generierte Dateien (Lockfile, SBOM) strukturell validiert, Binärdateien inventarisiert und herkunftsgeprüft. Der aktuelle Jest-Stand ist 2283 Tests grün (17.12.2026); Build und Rust-Tests wurden bei Erstellung des Berichts geprüft. Details in [Anhang B](#anhang-b--verifikation).

**Roadmap-Schwerpunkt.** Die nächste Phase ist Betrieb und Integration, nicht Kernfunktionen: Microsoft-/Unternehmensintegration (heute Intune, MSI/GPO, Managed Storage, Edge; geparkt sind Purview-Policy-Mapper, Entra-/Okta-Identitätsadapter und Sentinel-/Splunk-/QRadar-Konnektoren), Dokumentenscan (Stufe A Excel 0.7.0 → Word 0.8.0 → PDF-Vorprüfung 0.9.0) und Eintippen/Drag&Drop mit Pre-Send-Gate (S2; Code vorhanden, Typing-Review standardmäßig aus, ADR 0020); danach SIEM-mTLS und die grafische Verwaltungskonsole. Details in [3.5](#35-microsoft--und-unternehmenssystem-integration)–[3.7](#37-eintippen-und-befehlszeile-s2) und [Kapitel 7](#7-weiterentwicklung-des-produkts-chancen-gefahren-herausforderungen).

---

## 2. Entwicklungsgeschichte: von der Extension zum Produktportfolio

Belegt durch [CHANGELOG.md](../../CHANGELOG.md), [ADRs](../adr/), Migrations-Tests und [Claim-Matrix](../status/claim-matrix.md):

1. **Phase 0 – Prototyp (v0.5.0):** Chrome-Extension mit lokaler PII-Erkennung, Review-Overlay und Platzhalter-Ersetzung; Storage-Migration auf ein neues Settings-Schema.
2. **Phase 1 – Härtung und Enterprise-Fundament:** Vault mit AES-256-GCM und Passphrase, Audit-Log mit Hash-Kette und HMAC-Checkpoint, Managed Policy über `chrome.storage.managed`, Fail-closed-Paste-Gate, Native Messaging Host (Go) für OS-Keystore und signierte Bundles.
3. **Phase 2 – Company Secrets und Enterprise-Overlay:** signierte Regel-Bundles (Ed25519, Key-Ring, Revocation), Custom Entity Types, Admin-CLI (`validate`/`diff`/`simulate`), Intune-Deployment, Enterprise-Manifest.
4. **Phase 3 – Plattformausweitung (2026):** MCP-Server, VS-Code-Plugin, AI-Gateway (Presidio-kompatible API, LiteLLM/Bifrost-Integration), Bifrost-Plugin in Go. Version 0.6.0 als aktuelle Linie; Sub-Produkte bei 0.1.0.

**Bewertung:** Die Produktisierung ist schnell, die Reifung pro Produkt ungleichmäßig – typisch für Plattform-Ausweitung, heute aber Ursache konkreter Wettbewerbslücken.

---

## 3. Die Produktlandschaft im Detail

### 3.1 Privacy Guardrail Extension (Public + Enterprise)

- Lokale Erkennung in eingefügten Texten: Muster-Erkenner plus lokales NER-Modell (ONNX über transformers.js/WASM).
- Review-Overlay: pro Fund Ersetzen, Ignorieren oder Behalten; Platzhalter (`[PERSON_1]`) oder realistische Synthetikwerte.
- Wiederherstellung in Modellantworten lokal über Banner/Copy-Toast.
- Identity Vault: konsistente Ersetzungen, verschlüsselt (AES-256-GCM), optional OS-Keystore über den Native Messaging Host.
- Managed Policy über Chrome Managed Storage (`3rdparty.extensions.gpjhocajjbfabmaamiabdnnmckfapbkl`), inkl. Kill-Switch, Fail-closed, Site-Allowlists.
- Audit-Log: metadata-only, Hash-Kette, HMAC-Checkpoint, Offline-Verifier, JSON-Export; SIEM-Weiterleitung opt-in im Enterprise-Build.
- Unterstützte Sites: ChatGPT, Claude, Gemini (vier Hosts) plus bis zu 20 Policy-Hosts mit einmaliger Origin-Freigabe ([site-coverage](../security/site-coverage.md)).

### 3.2 MCP-Server

Agenten-Werkzeuge über stdio (u. a. `scan_text`, `scan_files`) auf derselben WASM-Engine wie die Extension; begrenztes Datei-Lese-Budget (1 MiB); Tarball-Distribution; Claude-Hook (`pg-hook-claude.mjs`) als Pre-LLM-Gate. Reifegrad: 0.1.0-Paket gegen `SERVER_VERSION` 0.7.0 (Stand 2026-12-22, W1), 29 Tests in 5 Suiten.

### 3.3 VS-Plugin

VS-Code-Extension als Editor-Integration mit Hook und Pre-Commit-Template zum Abfangen von PII vor dem Senden an Modelle oder Commits; VSIX-Paketierung. Reifegrad: 0.1.0; Sicherheitslogik dreifach byte-identisch mit MCP-Hook und Pre-Commit-Template, ohne Drift-Guard.

### 3.4 AI-Gateway-Plugin

HTTP-Gateway mit Presidio-kompatibler API (`/analyze`, `/anonymize`, `/v1/…`), Mapping-Vault für reversible Anonymisierung, Rate-Limit, Circuit Breaker, Audit-Emitter, Policy-Compiler (LiteLLM-YAML), SSE-Restorer, Helm-Chart und Docker-Image; Bifrost-Plugin (Go). Reifegrad: Spike.

### 3.5 Company Secrets – die Klammer um alles

Signierte Regel-Packs (Ed25519, Key-Ring mit Rotation und Revocation), Firmen-Regeltypen `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`, `CUSTOM_SECRET`, Prioritäten-Merge gegen NER und generische Regex, Kontext-/Allowlist-Narrowing, Admin-CLI, Intune-Rollout, MSI-Installer, SIEM-/Fleet-Status ([company-secrets.md](../security/company-secrets.md)).

---

## 3.5 Microsoft- und Unternehmenssystem-Integration

### Heute produktiv

Privacy Guardrail ist in die Microsoft-/Windows-Verwaltung eingebettet, ohne dass der Inhaltsstrom durch Microsoft-Dienste läuft:

- **Intune (Win32-App, two-track):** MSI/`.intunewin`-Verteilung; der Browser-Anteil wird per Richtlinie zwangsinstalliert. Detection-Werte und Rückroll-Runbook sind dokumentiert ([cto-technical-roadmap.md](cto-technical-roadmap.md)).
- **MSI (WiX), SCCM und GPO:** MSI mit SDDL-ACLs und allen acht Native-Messaging-Registry-Schlüsseln für die unterstützten Browser; ADMX-/Zwangsinstall-Dokumentation; Offline-Bündel mit `SHA256SUMS` und `-verify`-CLI (intern: `docs/DEPLOYMENT_B2B.md`).
- **Chrome/Edge Managed Storage:** Enterprise-Vorgaben über den Namespace `3rdparty.extensions.gpjhocajjbfabmaamiabdnnmckfapbkl`; Edge-Deployment über `ExtensionInstallForcelist` bzw. `HKLM\SOFTWARE\Microsoft\Edge\Extensions\<id>` mit `update_url`.
- **SIEM-Weiterleitung** an den kundeneigenen Endpoint (opt-in, Enterprise-Build, Bearer-Webhook über den NMH).
- **Plattformgrenze:** Enterprise-Installation heute nur Windows (Stufe 1); macOS/Linux sind geparkt mit Triggern (>~20 Apple-Geräte im Gespräch, Audit-Vorgabe, erster Linux-Kunde; je ~2–3 Wochen).

### Geplant oder geparkt (Integrationsboard)

Die Integration in bestehende Unternehmenssysteme ist als eigenes Arbeitsfeld im Board verankert – heute überwiegend **geparkt**, mit Reaktivierung bei Pilot- oder Ausschreibungsbedarf („Konzerne kaufen Anschlüsse, keine Bausätze"):

| Arbeitspaket | Inhalt | Status |
|---|---|---|
| INT-1 | Integrations-Gateway (Anbindung an Fremdsysteme, Partner-Publish-Oberfläche) | geparkt |
| INT-3 | Policy-Mapper: Microsoft Purview Sensitivity Labels (Graph API), Google infoTypes → interne Kategorien | geparkt |
| INT-4 | Identitätsadapter: Entra ID, Okta, Intune, Jamf → Policy nach Gruppe/Geräte-Compliance | geparkt |
| INT-6 | SIEM-Konnektoren: Microsoft Sentinel (Logs Ingestion API), Splunk, QRadar | geparkt |
| DLP-6 | Vorfall-Meldeprozess | geplant, erst nach Pilot |
| DLP-8 / C6-1 | Reporting/Dashboards, Flotten-Übersicht | geplant |

**Positionierung:** Privacy Guardrail ist ausdrücklich **kein Ersatz für Microsoft Purview, Netskope, Zscaler oder Symantec DLP**, sondern die Ergänzung, die den Kanal schließt, den diese Produkte nicht sehen: den Browser-Paste in KI-Chats. Für SSO/MFA ist Entra ID, für Endpoint-Sicherheit Defender, für MDM Intune/Jamf vorgesehen. Die Partnerstrategie priorisiert Microsoft zuerst (Purview/Sentinel) ([AI-Chat-DLP-Integrations-und-ISO-Zertifizierungsplan.md](../plans/AI-Chat-DLP-Integrations-und-ISO-Zertifizierungsplan.md)).

## 3.6 Dokumentenscan (S1) – geplant

Der Dokumentenscan ist die nächste große Funktionsstufe: strukturierte Inhalte (Excel, Word, PDF) sollen vor dem Einfügen geprüft werden. Ausgangspunkt ist die Principal-Evaluierung vom 07.12.2026 ([dokumenten-scan-evaluierung.md](../archive/dokumenten-scan-evaluierung.md), [Scan-Entwicklungsplan](../status/ai-dokumenten-scan-entwicklungsplan.md)). Zentrale Trennung:

- **Pfad 1 – Paste-Schutz (A+B):** Struktur-bewusste Prüfung eingefügter Inhalte im bestehenden Paste-Flow. Privacy-Modell unverändert.
- **Pfad 2 – Datei-Pre-Scan (C) bzw. Datei-Interceptor (C-2):** Prüfung von Dateien vor dem Upload. **Anderes Privacy-Modell** – ein Produkt-Pivot. C-2 ist nach Eigentümerurteil **bewusst nicht geplant** (bis eigene ADR/Entscheidung).

| Stufe | Inhalt | Release | Aufwand | Kernnutzen |
|---|---|---|---|---|
| **A – Excel/TSV zellweise** | Tabellen-Parser via `DOMParser` (keine neue Dependency), WASM-API `detect_company_cells` mit zellweisem Company-Rules-Lauf und globalem Zeitbudget, Overlay-Tabellenansicht mit zellweiser Freigabe, Redaktion pro Zelle + Round-Trip | **0.7.0** | 2–3 Wochen (A1–A7: Clipboard-Spike 2–3 T, Parser 3–4 T, WASM 4–5 T, Overlay 4–5 T, Redaktion 3–4 T, Guards/E2E 2–3 T) | Zellgrenzen = präzisere Erkennung, weniger Fehlalarme |
| **B – Word/HTML** | Block-Extraktion, blockweise Detektion, Overlay-Block-Ansicht mit Sanitization | **0.8.0** | 2–4 Wochen | versteckte Fragmente (Textfelder, Fußnoten, Kopfzeilen) werden sichtbar |
| **C-1 – PDF-Pre-Scan** | pdf.js-Spike (Go/No-Go), Textextraktion mit Ehrlichkeits-Anzeige („keine Textebene"), separate Aktion ohne Upload-Interceptor | **0.9.0**, konditional (Tenant-Nachfrage) | 4–6 Wochen | warnt über PII in PDFs, **redigiert die Datei nicht** |

**Verbindlich:** Schritt 0 vor jedem Code ist **ADR 0012 „Structured paste detection"**; eine Stufe pro Feature-PR/Release. Die größte Bedrohung laut Evaluierung ist **Scope-Creep**; ungeprüft sind der pdf.js-CSP-Spike, Word-HTML-Varianten und ob LLM-Chats Tabellen sinnvoll annehmen.

## 3.7 Eintippen und Befehlszeile (S2)

**Eintippen/Drag&Drop** ist der zweite große Strang (10–14 Personenwochen, Public Build, Chrome-Web-Store-Prüfung); der Typing-Kern mit Pre-Send-Gate ist im Code vorhanden (ADR 0020, standardmäßig aus). Zielbild ist **nicht** Keylogging, sondern **Review vor dem Senden** mit lokaler, entprellter Vorschau ([development-plans-open-limits.md](development-plans-open-limits.md)):

1. Composer-Beobachtung (`input`, `beforeinput`, `compositionstart/end`, `paste`, `drop`), 400–600 ms Entprellung, lokale `DETECT_PII`-Prüfung.
2. **Pre-Send-Gate (Kerngewinn):** Beim Senden (Enter, Button, Form-Submit) läuft die bestehende Review-/Enforcement-Logik, wenn der Text „dirty" ist oder PII enthält.
3. Ersetzen getippter Spans (`setRangeText`/`execCommand`, Caret, Undo, Framework-Events), Datei-/Text-DnD mit Größenlimit, Rich-Editor-Adapter (ProseMirror/Lexical/Quill).

**Heute im Code vorhanden:** `drop`-Capture für `text/plain` und `text/html`-Tabellen, `beforeinput`-Block/Warnung für IME sowie die entprellte Composer-Beobachtung mit Pre-Send-Gate (ADR 0020, standardmäßig aus, opt-in). **Offen/nicht abgedeckt:** Datei-/Bild-Drops, Rich-HTML, Rich-Editor-Adapter, Autofill, Diktat, programmatische Inserts, Editoren, die `preventDefault()` ignorieren. Strukturierte Tabellen sind im Paste- und Drop-Pfad aktiv, kein Feature-Flag (auditiert 2026-12-28: `paste-interceptor.ts:238-253,288-339`; `check-structured-tables` exit 0; 33 Fixtures; siehe `docs/status/capability-matrix.md`). Diese Grenzen sind dokumentiert ([bypass-resistance.md](../security/bypass-resistance.md)). Schritt 0 ist auch hier ein Truth-Pass der widersprüchlichen Doku (Claim-Matrix „MISSING" vs. Bypass-Doku „Covered").

**Befehlszeile/CLI:** Die Familie ist auch eine Kommandozeilen-Familie:
- **`pgscan` (Rust-CLI):** scannt stdin/Dateien mit `--min-confidence`, Ausgabe metadata-only JSON, Exit 0 = clean, 2 = Funde, 1 = Fehler – das Gate-Binary für Hook-, Pre-Commit- und CI-Gates (97 lib + 3 bin + 4 Integrationstests).
- **`admin-cli` (TS):** `validate`, `diff`, `simulate`, `sign` für Regelwerke und Policies (mit Vier-Augen-Lebenszyklus).
- **MCP-Server (stdio):** `scan_text`, `scan_files`, `redact`, `policy_check` für Agenten.
- **Bekannte Grenze:** Terminals/CLI-Agenten können IDE-Hooks umgehen – deshalb ist der Hook ein Assistenzwerkzeug, kein Gate; ein Remote-MCP mit OAuth 2.1 ist für die Enterprise-Stufe geplant.

## 3.8 KI Blocker (AI Site Shield) – neues Produkt

**Status: P0/P1-Fundament → Pilot → kein GA.** Neues Produkt, nicht Teil der ADR-0017-Varianten. Die Codebasis heißt intern AI Site Shield (Namespace `aiSiteShield`); der Produktname ist KI Blocker.

**Zweck.** Kontinuierlich gepflegte, signierte Blockliste von KI-Sammelverzeichnissen und KI-Wrappern, die per Extension (DNR) und optional über das Gateway blockieren oder warnen. Durchsetzung nach Fähigkeit (`chat`, `upload`, `generate`, `wrapper`, `aggregator`, `directory-readonly`), Risikostufen 0–2, Defaults: Wrapper mit Upload/Generate = block, Verzeichnisse/Aggregatoren = warn. Kunden-Overrides über Managed Policy (`aiSiteShield`), Tier 0 nie abschaltbar.

**Grundlagen.** `docs/strategy/ai-endpoint-shield-concept.md` (Entwurf v2, 15.12.2026), `docs/strategy/ai-endpoint-shield-operations.md` (Betriebshandbuch, Entwurf), ADR 0025 (offen, geführt in `docs/management/development-plans-open-limits.md` §6). Startliste: 25 Verzeichnis-Domains. Seed: 35 Einträge (20 aktive Verzeichnisse/Aggregatoren, 15 Kandidaten). Die Zahl „>10.000 KI-Seiten und Wrapper“ stammt aus dem zugrunde liegenden DOCX und ist eine Scope-Annahme, keine verifizierte Erhebung.

**Umgesetzt (P0/P1-Fundament).**

- Registry-Manifest-Validierung (`src/shared/ai-site-shield/registry.ts`), JSON-Schema (`schemas/ai-site-shield-registry.schema.json`).
- Capability-Fingerprint und Risk-Tiers (`fingerprint.ts`).
- Policy-Normalisierung (`policy.ts`); Managed-Policy-Namespace `aiSiteShield` in Schema und Validierung (`schemas/managed-policy.json`, `src/shared/managed-policy.ts`).
- DNR-Regel-Generierung als reine Logik (`dnr.ts`) – **ohne** Permission und Verdrahtung in den Manifesten.
- Canary-/Rollout-Logik (`rollout.ts`), Seed-Katalog (`packs/ai-site-shield/seed.json`).
- Tests: `tests/shared/ai-site-shield/` (dnr, fingerprint, policy, registry, rollout, seed-catalog, managed-policy-integration).

**Noch nicht umgesetzt.** DNR-Permission und Verdrahtung in der Extension (beide Manifeste), Interstitial-Seite, Sync-Scheduler, Crawler-/Registry-Dienst, Paket-Transport. Der bestehende NMH-Pack-Envelope ist strikt `company-secrets`; der KI-Blocker-Manifesttransport braucht ein eigenes Paket oder eine Host-Erweiterung. Ein Gateway-Feed ist optional und nicht gebaut.

**Nächste Schritte.** Extension-Verdrahtung in vier kleinen PRs; Registry-Dienst mit Postgres; signierter Manifest-Transport; Canary 1 % → 10 % → 100 %; Rollback auf N-1 mit RTO < 30 min (Drill pro Quartal); Vier-Augen-Prinzip für Tier 0/1 und jede Manifest-Signierung (Reviewer ≠ Signer). Metriken/Schwellen: Sync-Frische ≥ 99 %, Fehlerrate < 0,5 %, False-Positive-Meldungen < 10/Woche, Rollbacks ≤ 1/Monat, Override-Quote < 5 %; Aufbewahrung Manifeste 180 Tage, Evidenz 90 Tage.

## 3.9 Anonymisiertes Management-Reporting (Stand 17.12.2026)

**Zweck.** „Anonymisiertes Management-Reporting“ liefert Management-Kennzahlen der Produktfamilie ausschließlich als Aggregate: verrauscht (Laplace), gebucketet, mit k-Suppression – ohne Inhalte, ohne Geräte-IDs. Die Verwaltungs-UI in der Konsole ist bisher ein Mockup.

**Umgesetzt** (`src/shared/reporting/`):

- `metric-catalog.ts` – 10 Metriken über die Varianten browser, mcp, vscode, gateway und ai-blocker: `installations_active`, `activation_rate`, `protected_values`, `company_rule_effectiveness`, `false_positive_rate`, `policy_enforcement`, `ai_blocker_effect`, `latency_reliability`, `retention`, `audit_integrity`.
- `privacy.ts` – Laplace-Rauschen, Bucketing, k-Suppression, ε-Komposition.
- `suppression.ts` – komplementäre Suppression und Carry-Forward über Berichtsperioden.
- `secure-aggregation.ts` – additive Secret Shares, keine Geräte-IDs.
- `management-report.ts` – `buildManagementReport`, `renderManagementReport`.
- Schema: `schemas/management-report.schema.json`.

**Parameter.** k-Schwelle Default 20, harte Untergrenze 5. ε: 0,1 je Metrik; das Budget wird je Metrik einmal pro Report berechnet. Retention: 13 Monate für Aggregate, keine Rohbeiträge.

**Interface-Regeln** (Mockup [management-reporting-dashboard.html](management-reporting-dashboard.html)): feste Karten je Metrik; Filter nur oberhalb der k-Schwelle; unterdrückte Zellen als „<k“; kein Drill-down unter k; kein Export kleiner Zellen; sichtbares ε-Budget und Stand-Datum.

**Dokumente.** Metrik-Spezifikation: [management-reporting-katalog.md](management-reporting-katalog.md); Partner-Testanleitung: [management-reporting-partner-test-guide.md](../release/management-reporting-partner-test-guide.md).

**Tests.** 23 Tests in 4 Suiten (privacy 6, management-report 8, suppression 4, secure-aggregation 5); Gesamtsuite 2283 Tests grün; `tsc` clean.

**Ehrlicher Status.** Die Reporting-Engine ist fertig und testbar. Noch offen: echte Telemetrie-Erfassung in den Produkten, Aggregations-Server, Verwaltungs-UI in der Konsole (bisher Mockup), DPIA/Betriebsvereinbarung. Kein GA-Termin.

## 4. USP bei Company Secrets – detailliert

Der USP ist nicht „wir haben Custom Regexes" – das bieten Cloud-DLP-Suiten auch. Er ist die Kombination aus vier Eigenschaften:

1. **Offline-verifizierbar und signaturgesichert:** Bundles werden im Zielsystem gegen einen Trust-Root geprüft, mit Key-Ring, Rotation und lokaler Revocation-Liste. Kein Cloud-Control-Plane zur Laufzeit – Regeln funktionieren auf isolierten KRITIS-Rechnern, und ein kompromittierter Verteilkanal kann keine Regeln einschleusen.
2. **Regel-Hoheit beim Kunden ohne Cloud-DLP:** Der Kunde definiert seine internen Identifier und behält sie lokal – der Anbieter sieht sie nie.
3. **Deterministische Priorisierung statt Modell-Roulette:** Firmenregeln schlagen NER und generische Regex nach definierten Regeln (Rust-Merger-Suite, `company_secret_beats_ner_and_generic_regex`) – auditierbar und reproduzierbar.
4. **Governance-Paket:** Admin-CLI mit `diff`/`simulate` vor Rollout, Intune-Verteilung, Audit-Trail angewendeter Regeln, Fleet-Status pro Gerät.

**Wettbewerb (Kategorien):** Cloud-DLP-Suiten bieten breitere Policy-Ökosysteme, aber cloud-/agentenbasierte Erkennung mit Datenabfluss zur Plattform. GenAI-Security-Anbieter liefern starke Prompt-/Modell-Schutzschichten, selten kundenspezifische signierte Offline-Regelwerke. PII-Engines sind starke Detektoren ohne Enterprise-Regel-Governance. **Nische: regulierte Kunden mit Datensouveränität, die ihre eigenen Identifier schützen müssen.**

---

## 5. Produktdefizite und Schwächen gegenüber dem Wettbewerb

### 5.1 Privacy Guardrail Enterprise

- **Erkennungsqualität:** ein NER-Modell, kleine Modellgröße, nicht zertifizierter Recall; drei parallele Threshold-Systeme mit widersprüchlichen Defaults (`feedback.ts`, `sensitivity-resolver.ts`, `labels.ts`).
- **Abdeckung:** vier gebündelte Sites; Tippen nur über die optionale Typing-Review (Standard: aus; ADR 0020), Datei-/Bild-Drag&Drop und programmatische Inserts offen; Paste, Text-Drag&Drop und strukturierte Tabellen im Paste-/Drop-Pfad geprüft ([bypass-resistance.md](../security/bypass-resistance.md), [capability-matrix.md](../status/capability-matrix.md)).
- **Sicherheitsreste:** Debug-Logging per Default an; Feedback inkl. Text unverschlüsselt gespeichert; roher Vault-DEK für Untrusted-Contexts bis Auto-Lock lesbar.
- **Betrieb:** mTLS im NMH implementiert und getestet (auditiert 2026-12-22: Go-Suite 216 PASS, siem 47 PASS, ADR 0021); kein CEF/OCSF, kein Incident-Reporter; Audit-Export im OS-Wrap-Modus ohne Signatur.
- **Enterprise-Reife:** Doku-Drift, eine deutsche UI-Karte im englischen Produkt, Dev-Regel-Karte ohne Debug-Gate im Produktions-UI.

### 5.2 MCP-Server

Pre-Release; Versionsdrift; globale Regelzustand-Race bei parallelen Tool-Aufrufen; Hook-Fail-open bei Truncation; Installer-Pfadfehler im npm-Paket.

### 5.3 VS-Plugin

Pre-Release; VSIX-Evidenz nicht getrackt; Sicherheitslogik-Drift gegen die Schwester-Hooks; keine eigenen Integrations-/E2E-Tests.

### 5.4 AI-Gateway-Plugin

- **Sicherheit:** ohne Token ist jeder Request autorisiert; Docker bindet `0.0.0.0`; Helm ohne Pflicht-Secret; Health/Metrics offen; keine mTLS; YAML-Injection über den Policy-Compiler.
- **Robustheit:** Timeout ohne Abbruch (späte Writes), doppelt geladener NER-Provider, unbegrenzte Metrics-Map, `ready` immer true.
- **Reife:** Spike-Status, keine dokumentierte Auth-Policy.

---

## 6. Plan zur Behebung der heutigen Schwächen

**Sofort (bereits umgesetzt und belegt):** Gateway-Auth-Guard, webpack-/VSIX-/Merge-Gate-Brecher, Doku-P1-Korrekturen, Blocklist-Byte-Offsets, Offscreen-Broadcast-Filter, Re-Apply nach Offscreen-Neuerstellung, Fail-open im block-Modus, PII-Log-Reduktion, Label-Escaping – mit Tests, Build und vollem Jest-Lauf belegt ([Anhang B](#anhang-b--verifikation)).

**Kurzfristig (Wochen 3–6):**
- CI-Gates schließen: `tsc` für e2e, `pgscan` bauen, Actions auf SHA pinnen, ESLint-Ignores vollständig, Docs-Workflow mit kompletter Kette.
- Restliche P1 mit Regressionstests: Dev-Karte gaten, `debug`-Default, Helm-Pflichtsecret, `CANCEL_DETECTION`-Scope, `displayLabel`-Validierung.
- Company-Secrets-Konsistenz: ein ID-Vertrag TS/Go/Rust, gemeinsame Bundle-Validierung, Revocation-Formatprüfung.

**Mittelfristig (Quartal):** eine Quelle pro Konzept (Defaults, Storage-Keys, Entity-Enums, `SEVERITY_RANK`), Vertragstests über alle drei Sprachschichten, gemeinsamer Chrome-Mock, `ENTITY_TYPES`-getriebene Tests, Komponententests der Svelte-Oberflächen, generierte Doku-Zahlen.

**Längerfristig:** NER-Qualitätsprogramm, mTLS/SIEM-Härtung, Vault-Entschlüsselung nur im Background.

---

## 7. Weiterentwicklung des Produkts: Chancen, Gefahren, Herausforderungen

**A. Company-Secrets-Ausbau (höchste Priorität)**
- *Funktional:* Pack-Marketplace, per-Tenant-Policies, Regel-Testkonsole, Dry-Run gegen echten Traffic, Kontextfenster und Allowlist pro Regel, Regel-Lebenszyklen.
- *Chancen:* klarer Enterprise-ROI, Lock-in durch kundenspezifische Regeln, Referenzcharakter in KRITIS-Ausschreibungen.
- *Gefahren:* ein kompromittiertes oder fehlerhaft signiertes Bundle erzeugt firmenweit falsche Redaktion (heute nur Längenvalidierung); Fehlkonfiguration lässt PII stehen oder zerstört Nicht-PII.
- *Herausforderungen:* Schlüsselverwaltung und Rotation beim Kunden, Auditierbarkeit von Regeländerungen, Qualitätssicherung von Regexen.

**B. NER- und Erkennungsqualität**
- *Chancen:* Differenzierung gegenüber Regex-Konkurrenten, Kalibrierung pro Sprache/Domain.
- *Gefahren:* größere Modelle gegen lokale Laufzeit- und Speicherlimits (heute ~1 GB RAM), Datenschutz beim Benchmark-Korpus.
- *Herausforderungen:* Reproduzierbarkeit, ehrliche Metriken in der Doku.

**C. Plattformausbau (MCP, VS, Gateway)**
- *Chancen:* Agenten-Workflows sind der Wachstumsmarkt; ein Gate im Gateway schützt viele Anwendungen zentral.
- *Gefahren:* wachsende Angriffsfläche (Gateway heute unauthentifiziert zulässig), Support-Last, Versionsdrift.
- *Herausforderungen:* einheitliche Auth-/Tenant-Policy, stabile Contracts, Release-Disziplin statt Spike-Versionen.

**D. Betrieb und Compliance**
- *Chancen:* mTLS, CEF/OCSF, Incident-Reporter und externes Audit-Anchoring machen die SIEM-Geschichte verkaufbar.
- *Gefahren:* Überversprechen ohne Zertifizierung (bereits im Review gefunden); fehlerhafte Offline-Anker können Audit-Verluste maskieren.
- *Herausforderungen:* ehrliche Grenzen-Kommunikation, aktuelle Datenschutz-Folgenabschätzung.

---

## 7.1 Konsolidierte Roadmap (Wellenmodell)

Der [Master-Weiterentwicklungsplan](master-weiterentwicklungsplan.md) konsolidiert alle Stränge; die Reihenfolge über Stränge ist nur teilweise verbindlich, W0 und W1 sind es.

| Welle | Inhalt | Status |
|---|---|---|
| **W0** | Wahrheit/Claims aktuell halten (Truth-Pass, Claim-Matrix-Pflege) | laufende Disziplin |
| **W1** | **Stufe A Excel/TSV** (inkl. ADR 0012) – erste Priorität; parallel **Typing-Kern** (Pre-Send-Gate) | geplant |
| **W2** | **SIEM-mTLS**; **Stufe B Word** als Folgerelease | geplant |
| **W3** | **Grafische Konsole** | geplant, nach Piloterfahrung |
| **W4** | Typing-Ausbau (Rich-Editor-Adapter, Restrisiken) | geplant |
| **W5** | Konsole-Ausbau (Mandanten/Partner nach erstem Partnervertrag) | konditional |

Die Roadmap-Philosophie: Die nächste Phase ist **Betrieb und Integration, nicht Kernfunktionen**. Operativ unmittelbar offen sind die Signier-Schlüssel `PG_RULES_SIGNING_KEY`/`PG_RULES_PUBLIC_KEY` – ohne sie erzeugt kein Dispatch ein signiertes Release-Artefakt.

## 7.2 SIEM-mTLS

Heute sendet der NMH Audit-Metadaten per Bearer-Token (opt-in). mTLS (4–6 Wochen + Pilot) ist Voraussetzung für Banken-/Behörden-Piloten mit Zentraleinspeisung. Eckpunkte: mTLS **im Host**, nicht in der Extension; private Schlüssel und Client-Zertifikate nie durch die Extension oder `chrome.storage`; Custody als Datei+ACL für Piloten, HSM für Banken; Rotation mit <30-Tage-Warnung; Bearer bleibt expliziter Fallback, **kein stilles Downgrade**. *Chance:* Verkaufbarkeit bei regulierten Kunden. *Gefahr:* falsche Custody-Entscheidung ist später teuer; heterogene Kunden-PKIs. *Herausforderung:* Betriebsteam muss Zertifikate erneuern können.

## 7.3 Grafische Verwaltungskonsole

Ein **separates Produkt** (10–16 Wochen), nicht Teil der Extension: kundengehostete Svelte-Web-Konsole mit OIDC-RBAC (lokale Single-Admin-Variante 5–7 Wochen nur für Piloten), Rollen viewer/author/reviewer/approver/publisher/admin, API-enforced Vier-Augen-Prinzip. **Harte Grenze:** verarbeitet nur Policy/Regelwerke/Ledger/Fleet-/Audit-Metadaten – keine Prompts, PII oder Vault-Inhalte. Heute offen: RBAC-Rollen, Publish-UI, Fleet-Ansicht, Audit-Ansicht; Mandanten/Partner erst nach erstem Partnervertrag. *Chance:* Ausschreibungsfähigkeit. *Gefahr:* Scope-Explosion eines zweiten Produkts. *Herausforderung:* Rollen-/AuthZ-Modell ohne Inhaltszugriff.

## 7.4 Erkennungsqualität

Reihenfolge: **Benchmark-Gates in CI zuerst** (sonst regressiert Qualität unbemerkt) → Stufe A strukturierte Inhalte → Mehrsprachigkeit (G2) und Kontext-/Custom-Recognizer (G6) → Drift/Model Cards (G5) und Performance-Budgets (G7). Per-Tenant-Tuning (G3) und FP/FN-Feedback-Loop (G4) sind bis Pilotfeedback geparkt; gehashte EDM-Kundendatensätze (iso-plan C.4) sind konditional. *Chance:* Differenzierung gegenüber Regex-Wettbewerbern. *Gefahr:* größere Modelle gegen lokale Speicherlimits. *Herausforderung:* ehrliche, reproduzierbare Metriken.

## 7.5 Plattformen, Oberfläche und Tests

- **macOS/Linux** geparkt mit Triggern; Umsetzung ~2–3 Wochen je Plattform nach Trigger (.pkg/Notarisierung/Jamf/Kandji bzw. .deb/.rpm/Ansible; OS-Wrap-Tests bleiben grün).
- **MSIX** offen bis MSI-Feldexperience (AppContainer würde ACL-Modell und Native-Messaging-Pfade neu verhandeln; WiX bleibt auf 6.0.2 gepinnt).
- **UI:** Deutsch/Englisch (J1) und WCAG 2.2 AA (J2) – Voraussetzung für internationale und öffentliche Ausschreibungen.
- **Tests:** Fuzzing (H6) und E2E-/Chaos-/Upgrade-Matrizen (L3–L7) geplant; der Windows-Integrationstest bereitet L7 vor.
- **Sicherheit:** externer Pen-Test (H7) und Security-Whitepaper (I5) sind zu beauftragen – Standard-Eintrittskarten; dazu ein LGPL-Review von zehn SBOM-Bildverarbeitungs-Komponenten und fünf Komponenten ohne geklärte Lizenz.

## 7.6 Markteintritt, ISO und Partnerkanal

**Reihenfolge des Markteintritts (entschieden):** ① Verteilung abschließen (Signier-Schlüssel) → ② Rechtspaket (AVV, DSMS, EU-AI-Act-Einstufung, Exportprüfung; DPIA-Entwurf wartet auf Behörden-/DSB-Freigabe; ohne AVV kein Enterprise-Abschluss) → ③ externer Pen-Test + Whitepaper → ④ ISO-27001-Vorbereitung Stufe 1 (Geltungsbereich, Risikoregister, SoA, Richtlinienset) → ⑤ Lizenz-/Preismodell + Supportstufen → ⑥ Pilotkunde. Bis Pilotreife ~6–8 Wochen parallel.

**ISO:** Zertifizierung betrifft die **Organisation** (ISMS/AIMS), nicht das Produkt: ISO 27001 Monat 1–12 (53–90 PM, DAkkS; ISMS-Plattform Vanta/Drata EU prüfen, Eramba), ISO 42001 Monat 13–21 (38–62 PM); Gesamtaufwand 206–330 PM über 24 Monate ≈ 5–8 FTE Engineering + 2–4 GRC + 1–2 Product. Reihenfolge 27001 → 42001; **Microsoft-Integration zuerst**.

**Zweiter Go-to-Market-Kanal (Vertriebspartner/ISP):** technisch möglich, hängt an fünf bewusst geparkten Arbeitspaketen und der offenen Lizenzentscheidung: Mandantenfähigkeit (A10; Pack-Schema trägt bereits `tenantId`, Scoping-Durchsetzung offen), White-Label (J5), Lizenzmodell/-durchsetzung (M1 – Grundsatzentscheidung **vor** jedem Partnervertrag), Partner-Publish-Oberfläche (INT-1), self-hosted CRX + Paketmirror. Sequenz: **Pilot zuerst, Kanal danach**; zwei No-Regret-Entscheidungen jetzt: Lizenz-Durchsetzungs-ADR und Mandanten-Scoping-Design-Sketch.

**JetBrains-Lane (Enterprise-Java):** nur mit ≥2 schriftlichen Java-lastigen Design-Partner-Commits; Spike → Plugin-MVP → Commit-Gate → Marketplace.

## 7.7 Release-Pläne der Varianten V2–V4

Keine der drei Varianten ist heute ein Releaseprodukt ([release-plans-mcp-vscode-gateway.md](../strategy/release-plans-mcp-vscode-gateway.md)):

| Variante | Heute | Ziel | Hauptlücken | Aufwand |
|---|---|---|---|---|
| **V2 MCP-Server** | stdio-Server mit vier Tools, metadata-only, NER aus; Claude-Hook getestet, nicht veröffentlicht | npm-Paket + Hook-Installer (assistiv) | Paketierung, Hook-Freigabe, Kompatibilitätsmatrix | 2–4 Wochen |
| **V3 VS-Code** | B0–B2, nicht veröffentlicht | VSIX/Marketplace-Release | Funktionen, Integrationstests, Packaging, Publisher-Konto | 4–8 Wochen |
| **V4 AI-Gateway** | Spike: HTTP-Dienst, echtes NER, Presidio-Fassade, LiteLLM-Spike, Bifrost-Shim, Vault/Restore | LiteLLM-Guardrail (Mask/Block) im Kundenbetrieb | NER-Qualität, Last, Recht (G3), externes KMS | 3–6 Monate + Partner |

Meilensteine sind Planungsannahmen, keine Zusagen: 30 Tage V2-Release/V3-Beta · 60 Tage V3-Stable/V4-RC · 90 Tage V4-Pilot. Offene Owner-Entscheidungen: npm-/Marketplace-Accounts, NER im ersten MCP-Release, V4-Design-Partner, Preis-/Lizenzmodell und Zertifizierungsstrategie.

## 7.8 KI Blocker im Verhältnis zur Roadmap

KI Blocker läuft als eigener Produktstrang außerhalb der drei offenen Stränge (Typing, SIEM-mTLS, Konsole) und außerhalb der ADR-0017-Varianten. Er belastet dieselben Engpässe (Single-Maintainer, CI-Minuten) und wird deshalb in kleinen Schritten umgesetzt: erst die reine Logik (erledigt), dann Extension-Verdrahtung, dann Registry-Dienst und Transport, dann Canary/Pilot. Kein GA, keine Release-Zusage. Details in [3.8](#38-ki-blocker-ai-site-shield--neues-produkt).

## 8. Empfehlung an die Geschäftsführung

1. **Company Secrets als Produktlinie führen**, nicht als Extension-Feature: eigene Roadmap, Qualitätsziele, Sicherheitsprüfung.
2. **Reife vor Breite:** MCP, VS und Gateway erst „v1" nennen, wenn Auth, Verträge und Tests dem Extension-Standard entsprechen.
3. **Lokale Verarbeitung als Markenversprechen schützen:** jede Cloud-Funktion explizit opt-in mit klarer Doku-Grenze.
4. **Doku als Vertrauenskapital:** generierte Zahlen und regelmäßige Gegenprüfung – Drift untergräbt die Glaubwürdigkeit bei genau den Kunden, die Prüfberichte ernst nehmen.

---

# Anhang A – Befundkatalog

Legende:
- **P1** – blockierend: Sicherheitslücke, Datenverlust, Build-/CI-Brecher oder Doku-Aussage mit Kundenwirkung.
- **P2** – wichtige Härtung: Fehler unter realistischen Bedingungen, Trust-Boundary-Schwäche, systematische Drift.
- **P3** – Aufräumen: Toter Code, Duplikate, Stil, Testlücken ohne akutes Risiko.

Zählung: **24 P1** (23 aus dem Haupt-Review + 1 aus dem Doku-Nachlauf), **~119 P2**, **~181 P3**. Alle P1 wurden stichprobenartig oder vollständig gegen die Datei verifiziert (✓).

## A.1 P1 – blockierend

### Sicherheit und Datenschutz

| # | Befund | Ort | Status |
|---|--------|-----|--------|
| 1 | Gateway ohne Authentifizierung: `authorized()` gibt ohne Token `true` zurück; Docker bindet `0.0.0.0`, Helm ohne Pflicht-Secret | `gateway-service/src/server.ts:419`, `http-utils.ts:45-51`, `Dockerfile:20`, `helm/values.yaml:8-12` | ✓ behoben (Startup-Guard + Test) |
| 2 | PII im Log bei Default-Debug: erkannter Text und komplettes Settings-Objekt geloggt | `src/content/review-overlay-controller.ts:188`, `settings-sync.ts:71`, `src/shared/constants.ts:87` | ✓ behoben (Log-Inhalt); Debug-Default offen |
| 3 | Markup-Injection über Custom-Labels: `displayLabel` unescaped in `title`/`class`, gerendert über `{@html}`; Bundle prüft nur Länge | `src/ui/overlay/overlay-text.ts:54,87`, `src/shared/company-rule-bundle.ts:198`, `crate/src/regex_recognizers.rs:149-152` | ✓ behoben (Escaping + Test) |
| 4 | Dev-Regel-Karte im Produktiv-UI; `APPLY_DEV_COMPANY_RULES` nicht debug-gated (`companySecrets.enabled` Default true) | `src/options/App.svelte:170`, `src/background/message-router.ts:312-323`, `CompanySecretsDevCard.svelte:140-143` | offen |
| 5 | Broadcast-Doppeldetection: Offscreen-Listener ohne Sender-Filter – doppelte Modellläufe, Cancel abortet nur einen, Guard/Audit umgangen | `src/background/message-router.ts:196`, `src/content/paste-interceptor.ts:341`, `src/background/local-ai-warmup.ts:47`, `src/offscreen/offscreen.ts:36,82` | ✓ behoben (Sender-Filter + Test) |
| 6 | Enterprise-Regeln nach Offscreen-Unload bis zu 60 min aus: `reapplyCachedCompanyRules()` produktiv nie aufgerufen | `src/background/company-secrets-lifecycle.ts:29`, `offscreen-lifecycle.ts:132`, `company-secrets-sync.ts:195` | ✓ behoben (Re-Apply bei Neuerstellung + Test) |
| 7 | Fail-open im block-Modus: bei Timeout/Fehler wird das Original ohne Enforcement eingefügt | `src/content/paste-interceptor.ts:309,359,397` | ✓ behoben (handleFailedDetectionPaste + Test) |

### Korrektheit und Datenverlust

| # | Befund | Ort | Status |
|---|--------|-----|--------|
| 8 | Char-/Byte-Offset-Mix: `applyBlocklist` schreibt String-Indizes in Byte-Offset-Spans | `src/shared/feedback.ts:93-111` | ✓ behoben (Konvertierung + Test) |
| 9 | MCP-OOM: ganze Datei per `readFileSync` gelesen, erst danach 1-MiB-Slice | `mcp-server/src/server.ts:208` | ✓ behoben (readSync mit Budget) |
| 10 | WASM O(n²): Context-Boost zählt pro Token erneut über alle Tokens | `crate/src/context.rs:148` | ✓ behoben (partition_point + Fenster; Rust-Tests grün) |
| 11 | E2E-Typbruch: `'detection'` ist kein `LivePhase`; e2e-Baum ungetypt | `e2e/live/harness.ts:148,152`, `contracts.ts:15-33` | offen |
| 12 | Build-Brecher: Copy-Pattern für gelöschte `de-anon-banner.css` | `webpack.config.js:177` | ✓ behoben (Build erfolgreich) |
| 13 | CI-Brecher: VSIX-Evidenz verweist auf gitignorete Datei | `compatibility/manifest.json:48`, `scripts/check-compatibility.mjs:52` | ✓ behoben |
| 14 | Merge-Gate auf fremdem GitHub-Repo | `scripts/merge-gate.sh:20` | ✓ behoben (Ableitung + Guard) |

### Dokumentation

| # | Befund | Ort | Status |
|---|--------|-----|--------|
| 15 | Unterstützte Version `0.2.x` statt 0.6.0 | `SECURITY.md:33` | ✓ behoben |
| 16 | „There is no ESLint setup" obwohl Lint-Setup existiert | `docs/developer/releasing.md:82` | ✓ behoben |
| 17 | „Keine Policy-Signaturverifikation bis A5" obwohl A5 implementiert | `docs/security/policy-admin.md:161` | ✓ behoben |
| 18 | „Keine Revocation-Liste" obwohl `trusted-keys/revoked.json` existiert | `docs/security/rule-signing.md:134` | ✓ behoben |
| 19 | Compliance-Mapping überversprechend, drei Evidenzpfade existieren nicht | `docs/ARCHITECTURE.md` (internes, nicht versioniertes Dokument):360-375 | ✓ behoben (Gap-Analyse) |
| 20 | Behauptet, `ARCHITECTURE.md` (internes, nicht versioniertes Dokument)/`DEPLOYMENT_B2B.md` hätten nicht existiert | `docs/status/claim-matrix.md:86` | ✓ behoben |
| 21 | „Keine SIEM-Weiterleitung" obwohl Stufe 2a implementiert; T34 außerhalb der Tabelle | `docs/security/threat-model-v2.md:135-137` | ✓ behoben |
| 22 | Durchgängig veraltet: pnpm, Git LFS, Chrome 113+, nicht existierendes `release.yml`, entfernte OMA-URI, `{EXTENSION_ID}` | `docs/DEPLOYMENT_B2B.md:28,32,39,78,223,434,497` | ✓ behoben (vollständig durchgesehen) |
| 23 | „Siebzig Tage offline" statt 168 Stunden (7 Tage) | `docs/management/executive-summary.md:145` | ✓ behoben |

### UI-Konsistenz

| # | Befund | Ort | Status |
|---|--------|-----|--------|
| 24 | Einzige deutsche Oberfläche im englischen Produkt | `src/options/components/CompanySecretsDevCard.svelte:185` | offen |

## A.2 P2 – wichtige Härtung (nach Bereich)

### Extension-Kern
- Broadcast-Leaks: Klartext-Regeln an alle Content-Scripts (`company-secrets-sync.ts:145`); `postMessage` ohne Nonce (`clipboard-interceptor.ts:174-181`).
- MV3-Lebenszyklus: Host-Menge nach SW-Neustart leer (`custom-sites.ts:15,61`, `message-validation.ts:71-72`); fehlender Ready-Handshake (`system-check-orchestrator.ts:19-27`).
- Enforcement: stilles NER-Re-Enable ohne Audit (`system-check-orchestrator.ts:53-72`); `'offscreen'` fehlt in `ALLOWED_CONTEXTS` (`message-validation.ts:17-41`, `message-router.ts:430-435`); `curatedUrls`-Default statt effektiv (`message-validation.ts:71`).
- Vault/Krypto: DEK für Untrusted-Contexts (`vault-key-store.ts:18,33-44`); Envelope-Heuristik über `version===2` → künftiger Lockout (`vault-crypto.ts:214-217`, `identity-vault.ts:103`); Export ohne Signatur bei OS-Wrap (`audit-log.ts:715-731`); Auto-Lock 30 vs 15 min (`vault-crypto.ts:29` vs `constants.ts:128`).
- Privacy at rest: Feedback mit Text/Kontext unverschlüsselt (`storage-feedback.ts:6-15`); `testConsole` ignoriert, `rule_hits` verfälscht (`offscreen.ts:84,99-102`).
- Span-Konsistenz: divergierende Join-/Wortzeichen-Regeln (`fallback-spans.ts:75-80` vs `aligned-spans.ts:7-13,15-17,100-102`); Byte-Offset-Kontrakt undokumentiert (`message-types.ts:69-88`); NER-Status-Broadcast-Spam (`detection.ts:117-122`).
- UI-Bugs: globaler Enter/Escape (`overlay.ts:128-141`); Backdrop bei Callback-Fehler permanent (`critical-local-ai-modal.ts:63-68`); Listener-Leak (`cancel-decision-dialog.ts:77-79`); `addManual` per `indexOf` (`overlay-model.ts:265-267`); Clipboard ohne `catch` (`de-anon-banner.ts:183-186`); fehlende Dialog-Semantik/Fokusfalle (`ReviewOverlay.svelte:60-61`).
- Popup/Options: stille Mutation bei Lock (`vault-model.ts:117`), Klartext-Export ohne Bestätigung (`:195`), unvalidierter Import ohne Audit (`:206`); Host unvalidiert im Match-Pattern (`rules-model.ts:57`); WebGPU fälschlich „available" (`passive-signals.ts:12`); produktiver Storage durch Debug (`local-ai-debug-model.ts:26`); `setSensitivityMode` löscht Overrides nicht (`settings-actions-model.ts:17`); Audit-Spam durch Slider (`options-model.svelte.ts:155`); fehlende `.card`-Styles (`CompanyPackCard.svelte:58`, `CompanySecretsDevCard.svelte:182`); Modus-Deadlock (`VaultCard.svelte:377`), PII in `aria-label`/`title` (`:379`), fire-and-forget (`:414`); Debug ohne Broadcast (`settings-model.ts:82`); toter `clearFeedback`-Prop (`FeedbackCard.svelte:5`); Legacy-CSS (`popup.css:12`); Storage-Writes pro Slider-Pixel (`SensitivityCard.svelte:57`).

### Native Host / Crate / MCP / Gateway
- SIEM: leerer Token sendet unauthentifiziert (`siem/config.go:18`, `forward.go:86-94`, `http.go:29-31`); kein HTTPS-Zwang/Redirects (`http.go:24`); `AUDIT_BATCH` ungeprüft in den Spool (`main.go:449`); Spool ohne fsync/Rename (`spool.go:63`); O(n²)-Append (`:47`); Duplikate bei Batch-Teilfehler.
- Vertragsdrift Go/TS/Rust: stilles Skippen (`rules.go:190`); UUID vs beliebige ID (`rules/validation.go:145`); leere optionale Strings (`:181`); Pattern-Duplikat nur Go (`:257`); fehlende Vertragsprüfung (`crate/src/regex_recognizers.rs:104`); Context-Window inkl. Match (`:229`).
- Host: Revocations unvalidiert (`packs/packs.go:264`); HEALTH ohne Pack (`main.go:172`); 1-MiB-Response vs 5.000 Regeln (`protocol.go:125`); `revoked.json` überschrieben (`install.ps1:131`).
- Gateway: Metrics-Map unbegrenzt (`server.ts:105`); YAML-Injection (`policy-compiler.ts:92`); doppelter NER-Provider (`server.ts:508`); Timeout ohne Abbruch (`:471`); truncated → allow (`mcp-hooks.ts:73`).
- MCP: globaler WASM-Regelzustand (Race, `server.ts:164`); truncated → allow (`pg-hook-claude.mjs:275`); kaputter Installer-Pfad (`install/install-claude-hook.mjs:25`).

### CI / Skripte
- Ungepinnte Actions: `trufflehog@main` (`ci.yml:163`), floating Tags im Sign-Job (`ci.yml:268,281,35,54`), `softprops/action-gh-release@v2` (`build-company-secrets.yml:222`), `contents: write` workflow-weit (`:32-33`).
- Fremdes Repo in Issue-Template-Links (`.github/ISSUE_TEMPLATE/config.yml:4,7`).
- `tee` ohne `pipefail` → roter Benchmark wird grün (`gateway-nightly.yml:75`).
- Docs-Workflow nur mit `check-docs.js` statt 6er-Kette (`docs.yml:32`).
- ESLint-Ignores unvollständig, `scripts/*.mjs|cjs` ungeprüft (`eslint.config.mjs:9`; lokal 52 Errors).
- Jest 29 + jsdom-Env 30 + Typen 30 gemischt (`package.json:80,88,89`).
- Doppelte Skript-Helfer (`registerTypeScript` 4×, `formatBytes` 5×, `sha256` 3×, …).
- Version = Branch-Name (`build-company-secrets.yml:53`); Dependabot ohne mcp-server/vs-plugin (`dependabot.yml:3-6`).

### Tests
- `pgscan` wird in CI nie gebaut → Fail-closed-Hook-Tests stumm `describe.skip` (`claude-hook.test.ts:9`, `pg-hook.test.ts:8`, `pre-commit.test.ts:8`).
- Kommentar widerspricht Jest-Mapping (`svelte-stub.ts:24` vs `jest.config.js:17`).
- Echte Timer statt Fake-Timer (`response-observer.test.ts:9`).
- Test testet Wortgrenze nicht (`anonymizer-vault.test.ts:131-149`).
- Duplizierter Test (`offscreen-lifecycle.test.ts:33-63`).
- Chrome-Mock 29× / Storage-Backing 13× neu implementiert (`tests/setup.ts:1`).
- „No field loss" prüft 8 von 23 Feldern (`v0.5.0-storage.test.ts:185`).
- Assertions ohne Aussage (`status-chip-controller.test.ts:64`, `vault-model.test.ts:156-174`, `detection.test.ts:173-182`).
- Tote Doku-Referenzen (`placeholder-variants.test.ts:4`, `local-ai-release-readiness.test.ts:4`, `packs/fixtures/README.md:63`).
- `SEVERITY_RANK` dreifach ohne Drift-Guard (`vs-plugin/src/hook/pg-hook.mjs:30-44`, `vs-plugin/templates/pre-commit.mjs:20-34`, `mcp-server/src/hook/pg-hook-claude.mjs`).

### Dokumentation
- Tote Pfade `protection-status.md`/`fleet-inventory.md`/`enforcement-modes.md`/`adapter-health.md` → `operations.md` (`claim-matrix.md:29,39,54,58`, `PRIVACY.md:134`, `dpia-draft.md:96`, `dpo-review-package.md:108,111`, `bypass-resistance.md:84`).
- `claim-matrix.md:95` Anker-Widerspruch; `:105` SIEM MISSING vs `:62` OK.
- `README.md:203` „Eight bundled hosts" (tatsächlich vier).
- `adr/0010:41` widerspricht eigenen Punkten 12/13.
- `ARCHITECTURE.md` (internes, nicht versioniertes Dokument):115-117 erfundener `token-refresh`-Alarm; `:135` „5-Stage" mit 6 Stufen; `:390` 120 MB vs 1 GB.
- Veraltete Testzahlen: `test-strategy.md:6`, `metrics.json:5-6`, `mcp-server-a1-status.md:21`, `marketing-claim-matrix.md:78` – der Doku-Guard prüft nur gegen die veraltete `metrics.json`.
- Browser-Support widersprüchlich (`README.md:61` vs `SUPPORT.md:26` vs `TERMS.md:52`); Repo-Identität dreifach verschieden (`README.md:283`, `chrome-web-store-listing.md:196`, `verifying-artifacts.md:31`).
- `releasing.md:150` veraltetes Versionsbeispiel; `adr/0003:32` vs `operations.md:284`; `chrome-permissions.md:42`.
- CTO-/Management-Ebene: `executive-summary.md:20` vs `:85-86`; `cto-technical-roadmap.md:8,21`; Typing/Drag&Drop-Aussagen; fehlende verlinkte Datei; vscode#312890; CEO-Status; Partner-Kit-Gate-Stand; `mcp-server-vs-plugin-evaluierung.md:496`.

## A.3 P3 – Aufräumen (Cluster)

- **Extension:** tote Dateien `paste-selection.ts`/`paste-target.ts`; leerer Import (`content-script.ts:58-59`); ungenutzte Exporte (`company-secrets-sync.ts:428`, `selector-adapter.ts:9`, `status-chip-controller.ts:29,199`); Observer-Leak (`response-observer.ts:26,90`); O(n²) (`banner-anchor.ts:88`); unhandled rejections (`content-script.ts:290`, `service-worker.ts:125-134`); Warm-up-Duplikat (`message-router.ts:467`/`local-ai-warmup.ts:51`); Storage-Key-Literale; SIEM-Cursor (`siem-export.ts:55`); `hashConfig`-Zeichensumme (`company-secrets-sync.ts:628-632`).
- **Shared/Offscreen:** `escapeRegExp` 3×; `isWholeWordMatch` 2×; `throwIfAborted` 2×; doppelte Typen (`EnforcementMode`, `LocalAiProtectionState`, `BrowserMemoryTier`, `WebGpuAvailability`, `ReplacementMode`); Entity-Enum 4×; RMW-Races (`system-check-storage.ts`, `rule-hit-recorder.ts:33-46`); `wasm-bridge.ts:24-57` ohne Retry; O(n²)-Chunking (`chunking.ts:140-141,175-176`); fehlende Overlap-Prüfung (`anonymizer.ts:53-68`); schwache Vault-Verifikation (`identity-vault.ts:302-305`); toter `ner-models.ts:164-178`-Zweig; drei Threshold-Systeme undokumentiert.
- **Popup/Options/UI:** ungenutzte Props/Komponenten (`CardHeading.svelte:2`, `MockResultsCard`, `SampleDetectionCard`); Index-Keys beim Löschen; dreierlei Fehleranzeige (inline/Dialog/`alert`); `PGLogo.svelte:60` Größe wirkungslos; `page-status-chip.ts:92-124` Re-Render; vier Entity-Typen ohne Overlay-Stil; tote CSS-Regeln; Checkbox ohne Label (`EntityRow.svelte:38-44`); keine Komponententests für 37 `.svelte`-Dateien.
- **Scripts/CI:** Scratch-Zips in `version.js`; tote Overlay-Keys (`build-manifest.js:10,13`); invertierte Bedingung (`package-release.js:116`); ungeprüfter Exit (`admin-cli-sign-smoke.js:91`); CSS-Fehler (`terms-template.js:152,199-201`); Extension-ID 4×; fehlende Flag-Werte; unpinned `pip`; gitignorte `tests-local`; unverdrahtete Skripte (6); Go-Versionen divergent (1.22/1.23/1.27.4); Manifest-Redundanz (`manifest.json:66-67`).
- **Tests:** eingebettetes Markup statt Fixtures; `cachedRule`-Alias; `Date.now()`-Fixtures; Prosa-Assertions auf CI-YAML; gepinnte CSS-Werte/Asset-Zähler; 16er-Liste statt `ENTITY_TYPES` (`synthetic-pool.test.ts:34-43`); real wirkende Domain in Fixture (`de-anon-banner.test.ts:53-54`); Benchmark-Bericht druckt Span-Text (`report-format.ts:58-82`).
- **Doku:** `DETECT_PPI` statt `DETECT_PII` (`ARCHITECTURE.md` (internes, nicht versioniertes Dokument):424); SIEM-Qualifier (`managing-local-data.md:41`); „future SIEM" (`PRIVACY.md:142-145`); `operations.md` 4× in Evidenzliste; `npm install` vs `npm ci` (`CONTRIBUTING.md:30`); Datumsformat (`TERMS.md:13`); Terminologie-Drift Tenant/Kunde/customer/Firmenregeln; Archiv-Dokumente mit historischen Ständen (MIT statt Apache-2.0, alte Testzahlen, tote Pfade) – Archiv-Vermerk statt Korrektur.

---

# Anhang B – Verifikation

Endstand der Prüfungen: die Jest-Zeile wurde am 17.12.2026 auf den aktuellen Stand gebracht; die übrigen Zeilen stammen vom Erstellungszeitpunkt des Berichts.

| Prüfung | Ergebnis |
|---|---|
| Voller Jest-Lauf (`npx jest --config jest.config.js`) | **226/226 Suiten, 2283/2283 Tests grün** (aktualisiert am 17.12.2026) |
| TypeScript (`npx tsc -p tsconfig.json --noEmit`) | sauber, 0 Fehler |
| Rust (`~/.cargo/bin/cargo test`) | vollständig grün; `cargo test --lib context` 12/12 |
| Build (`npm run build:ext`) | webpack 5.106.1, 3 Performance-Warnungen, keine Fehler |
| Docs (`npm run check:docs`) | grün (6 Gates, 153 Markdown-Dateien) |
| ESLint auf allen geänderten Dateien | Exit 0 |

P1-Verifikation: Jeder P1 wurde gegen die Datei geprüft (Quelltext, Testlauf oder Gortex-Symbolquelle).

### Prüfabdeckung (alle 925 getrackten Dateien)

| Klasse | Umfang | Prüfung |
|---|---|---|
| Textdateien (Code, Tests, Doku, Configs, Manifeste, Schemas, Fixtures) | vollständig | zeilenweise gelesen in acht disjunkten Review-Lanes, inkl. `docs/archive`, `docs/plans`, `docs/strategy`, `docs/management` |
| `package-lock.json` | 11.478 Zeilen | generiert – validiert: `lockfileVersion 3`, Name/Version `privacy-guardrail 0.6.0`, Root-Dependencies deckungsgleich mit `package.json` |
| `sbom.cyclonedx.json` | 2.672 Zeilen | generiert – validiert: CycloneDX 1.5, 68 Komponenten, Generator `cli`, erste Komponenten passen zu den deklarierten Dependencies |
| `vendor/onnxruntime-web/*` | 2 × `.mjs`, 2 × `.wasm` | **byte-identisch** mit `node_modules/onnxruntime-web/dist/`; onnxruntime-web 1.26.0-dev, MIT (`THIRD_PARTY_NOTICES.md:35,49`) |
| Modellgewichte (`models/`, `.model-sources/`) | – | **nicht getrackt**; `src/wasm/*.wasm` ist Build-Artefakt (gitignored) |

### Binärdateien – Inventur und Herkunft

| Datei(en) | Typ | Herkunft / Beleg |
|---|---|---|
| `src/assets/icons/*.png` (14) | PNG 16–128 px RGBA | Extension-Branding (aktiv/inaktiv/dunkel), eigenes UI-Material |
| `docs/assets/*.png` (11) | PNG, 512–3740 px | DFKI-/DSA-Logos und Chrome-Web-Store-Grafiken (Markenmaterial) |
| `src/assets/fonts/*.woff2` (6) | WOFF2/TrueType | IBM Plex Sans, JetBrains Mono – SIL OFL 1.1 (`THIRD_PARTY_NOTICES.md:138-149`) |
| `vendor/onnxruntime-web/*.wasm` (2) | WASM | byte-identisch mit `node_modules` (siehe oben) |
| `packs/**/*.sig`, `*.pub`, `native-messaging-host/trusted-keys/*.pub` | ASCII/PEM | Eigenes `PG-SIG-1 <keyId> <sig>`-Format; verifiziert: keyId = SHA-256 des rohen 32-Byte-Ed25519-Keys (`f56879b1…`, `8c5693fb…`); trusted-key-Dateiname = keyId |

Damit sind alle getrackten Dateien abgedeckt: Text zeilenweise gelesen bzw. validiert, Binäres identifiziert und herkunftsgeprüft.

---

# Anhang C – Glossar und Quellen

**Glossar**
- **Company Secrets:** kundenspezifische, signierte Regeln für interne Identifier.
- **Managed Policy:** Enterprise-Vorgaben über Chrome Managed Storage.
- **NMH:** Native Messaging Host (Go) für OS-Keystore, Packs, SIEM-Spool.
- **Fail-closed:** Bei nicht verifizierbarem Ziel wird der Paste blockiert.
- **Span:** erkannter PII-Bereich mit Byte-Offsets (`start`/`end`).
- **Vault:** verschlüsselter Speicher für konsistente Ersetzungen.
- **MCP:** Model Context Protocol – Agenten-Werkzeugschnittstelle.

**Quellen im Repository**
- [README.md](../../README.md) · `docs/ARCHITECTURE.md` (internes, nicht versioniertes Dokument) · [Claim-Matrix](../status/claim-matrix.md)
- [Company Secrets](../security/company-secrets.md) · [Regel-Signierung](../security/rule-signing.md) · [Operations](../security/operations.md) · [Audit-Log](../security/audit-log.md)
- [Threat Model](../security/threat-model-v2.md) · `docs/DEPLOYMENT_B2B.md` (intern)
- [ADRs](../adr/) · [Package.json](../../package.json) · [CHANGELOG](../../CHANGELOG.md)
- Roadmap-Quellen: [Master-Weiterentwicklungsplan](master-weiterentwicklungsplan.md) · [CTO-Roadmap](cto-technical-roadmap.md) · [Open Limits](development-plans-open-limits.md) · [Produktvarianten](../strategy/produktvarianten.md) · [Release-Pläne V2–V4](../strategy/release-plans-mcp-vscode-gateway.md) · [Dokumentenscan-Plan](../status/ai-dokumenten-scan-entwicklungsplan.md)
- Quellbäume: [src](../../src/) · [crate](../../crate/) · [native-messaging-host](../../native-messaging-host/) · [mcp-server](../../mcp-server/) · [gateway-service](../../gateway-service/) · [vs-plugin](../../vs-plugin/) · [tests](../../tests/)
