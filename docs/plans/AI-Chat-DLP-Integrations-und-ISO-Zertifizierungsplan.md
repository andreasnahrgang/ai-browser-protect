<!-- doc-face: internal -->
> Interner Arbeitsplan (ADR 0013) — keine externen Claims. Begriffe wie „DLP-Integration“ und „ISO-Zertifizierung“ beschreiben Ziele dieser Planung, nicht den Ist-Zustand des Produkts.
# AI Chat DLP — Integrations- und ISO-Zertifizierungsplan

| Feld | Wert |
|---|---|
| Datum | 2026-11-26 |
| Variante | Integration statt Eigenbau; Positionierung „AI Chat DLP“; ISO 27001 → ISO 42001 |
| Bezug | Enterprise-Plan, Gap-Analyse, Executive Summary |
| Produktstand | Public Beta 0.5.0 + B2B-Branch, P0-Blocker offen |
| Annahmen | DACH 2026, EUR, Personenmonate (PM), Schätzungen ±30 % |
| Ziel | Zertifizierungsfähiger, integrationsfähiger AI-Chat-DLP-Anbieter in 24 Monaten |
| Hinweis | Dieser Plan präzisiert und ersetzt die groben Aufwandsschätzungen der Gap-Analyse |

---

## 0. Management Summary

Die gewählte Variante hat fünf Säulen:

1. **Fokus statt Breite:** Privacy Guardrail wird kein Full-DLP und kein Netzwerksensor, sondern die browser-native Kontrollschicht für KI-Chats.
2. **Integration statt Eigenbau:** Anbindung an vorhandene DLP-, CASB-, SIEM- und Identity-Plattformen der Kunden.
3. **AI Chat DLP als Kategorie:** Enforcement, EDM, Datei-/OCR-Prüfung und Incident-Workflow nur für den KI-Chat-Kanal.
4. **ISO 27001 zuerst:** Aufbau eines ISMS, das die Organisation und das Produkt vertriebsfähig macht.
5. **ISO 42001 danach:** AI-Governance als Differenzierung und Brücke zum EU AI Act.

**Eckdaten:**

| Position | Dauer | Aufwand | Externe Kosten (2 Jahre) |
|---|---|---|---|
| P0-Blocker (Fundament) | 3–4 Monate | 18–28 PM | — |
| Integrations-MVP | 3–6 Monate | 10–15 PM | 0–150 T€ |
| AI-Chat-DLP-Ausbau | 12–18 Monate | 65–100 PM | 2–4 Mio. € (Eigenleistung) |
| ISO 27001 | 9–15 Monate | 53–90 PM | 60–125 T€ |
| ISO 42001 | 6–9 Monate nach 27001 | 38–62 PM | 40–90 T€ |
| Dokumentations-Stack | laufend | 10–15 PM | 40–90 T€/Jahr |
| **Gesamt** | **24 Monate** | **206–330 PM** | **250–665 T€ extern** |

**Kernentscheidung:** Zertifiziert wird die **Organisation** (ISMS/AIMS), nicht das Produkt. Die Produkt-Roadmap liefert die technischen Nachweise (Audit-Log, Vault, Incident-Prozess), die Zertifizierung liefert den Vertriebsnachweis. Beide laufen parallel und teilen sich dieselben Evidenzquellen.

---

## 1. Positionierung als „AI Chat DLP“

### 1.1 Kategorie-Definition

**AI Chat DLP** ist die Kontrolle von Daten, die Mitarbeitende in generative KI-Systeme eingeben oder aus ihnen herausnehmen — lokal im Browser, ohne dass der Inhalt an einen Cloud-DLP-Dienst übertragen wird.

| Merkmal | Full-DLP | CASB/SWG | **AI Chat DLP** |
|---|---|---|---|
| Kanäle | Endpoint, Mail, Netz, Cloud, Druck, USB | Netz/Cloud | Browser-KI-Chats, Clipboard, Datei-Upload |
| Ort der Prüfung | Agent, Gateway, Cloud | Netz/Proxy | Endpoint/Browser |
| Inhaltsverlust | zentral sichtbar | zentral sichtbar | **verlässt das Gerät nicht** |
| Enforcement | blockieren/quarantänisieren | blockieren | warnen/blockieren/Override |
| Betrieb | schwere Plattform | Netzinfrastruktur | Extension + optionaler Connector |
| Zeit bis Wert | Monate | Monate | Tage |

### 1.2 Ein-Satz-Positionierung

> „Privacy Guardrail verhindert, dass sensible Daten in KI-Chats gelangen — lokal, nachvollziehbar und ohne Cloud-DLP.“

### 1.3 Botschaften pro Rolle

| Rolle | Botschaft |
|---|---|
| CISO | „Schließt den Kanal, den Purview und Ihr CASB nicht sehen: den Browser-Paste in KI-Chats.“ |
| Datenschutz | „Kein Nutzerinhalt verlässt das Gerät; Audit enthält nur Metadaten.“ |
| IT-Admin | „Eine Extension, per Intune/GPO verteilt, mit signierten Regeln und zentralem Status.“ |
| Fachbereich | „Weniger Reibung als ein Blockier-Dialog; Platzhalter statt Arbeitsverbot.“ |
| Betriebsrat | „Lokale Verarbeitung, keine Leistungs- oder Verhaltenskontrolle, transparente Regeln.“ |

### 1.4 Abgrenzung, die aktiv kommuniziert werden muss

- Kein Ersatz für Microsoft Purview, Netskope, Zscaler oder Symantec DLP.
- Kein Netzwerksensor, keine TLS-Interception, kein Endpoint-Agent.
- Kein vollständiges Datenklassifikations- und Labeling-System.
- Keine Zertifizierung „out of the box“; Zertifikate gelten für die Organisation.

### 1.5 Preismodell (Vorschlag)

| Tier | Zielgruppe | Umfang | Preisindikation |
|---|---|---|---|
| Core | KMU, Public Beta | Detection, Pseudonymisierung, lokale Regeln | 3–5 €/Nutzer/Monat |
| Business | Mittelstand | Managed Policy, Company Secrets, Audit-Export | 6–9 €/Nutzer/Monat |
| Enterprise | Regulierte Großkunden | Enforcement, SIEM-Integration, SSO, Support-SLA | 10–15 €/Nutzer/Monat |
| Regulated | KRITIS/Finanzen | On-Prem-Connector, Audit-Aufbewahrung, DPA, Pen-Test | individuell |

---

## 2. Zielarchitektur der Integration

### 2.1 Integrationsprinzipien

1. **Nur Metadaten verlassen das Gerät.** Keine Prompt-, Antwort- oder Originalwerte.
2. **Keine Langzeit-Secrets in der Extension.** Tokens kurzlebig oder über einen kundenseitig gehosteten Connector.
3. **Offline-first.** Integrationen sind optional; ohne sie bleibt das Produkt funktionsfähig.
4. **Signierte Konfiguration.** Policies und Regel-Bundles werden verifiziert.
5. **Ein Datenmodell.** Alle Kanäle liefern dasselbe normalisierte Ereignis.

### 2.2 Komponenten

| Komponente | Aufgabe | Ort |
|---|---|---|
| **Integration Gateway** | Übersetzt zwischen Extension und Kundenplattformen; hält Credentials | Kunde (Docker/Windows Service) oder Vendor-Cloud |
| **Policy Mapper** | Übersetzt DLP-Labels/InfoTypes in interne Kategorien | Gateway |
| **Event Exporter** | Sendet normalisierte Ereignisse als CEF/OCSF/JSON/Syslog | Gateway oder Extension |
| **EDM Service** | Erzeugt gehashte Exact-Data-Match-Sets | Gateway |
| **Identity Adapter** | Liefert Gruppen/Geräte aus Entra ID, Okta, Intune, Jamf | Gateway |
| **Connector SDK** | Einheitliche Schnittstelle für neue Partner | Repository |

### 2.3 Referenzarchitektur

```text
                         ┌──────────────────────────────┐
                         │  Kunden-DLP / CASB / SIEM    │
                         │  Purview · Netskope · Splunk │
                         └──────────▲───────────┬───────┘
                                    │           │ Labels, EDM, Gruppen
                    CEF/OCSF/JSON   │           │
                         ┌──────────┴───────────▼───────┐
                         │      Integration Gateway      │
                         │  Policy Mapper · EDM · Auth   │
                         └──────────▲───────────┬───────┘
                                    │           │ signiertes Bundle
                         Metadaten  │           │
                         ┌──────────┴───────────▼───────┐
                         │   Browser-Extension           │
                         │   Content · Offscreen · Vault │
                         └───────────────────────────────┘
```

### 2.4 Integrationsmatrix

| Partner-Typ | Systeme | Richtung | Protokoll | Nutzen |
|---|---|---|---|---|
| DLP | Microsoft Purview | eingehend | Graph API, Sensitivity Labels | Gleiche Klassifikation wie im Unternehmen |
| DLP | Google Cloud DLP | eingehend | REST API (infoTypes) | Einheitliche Erkennungstypen |
| DLP | Symantec, Forcepoint, Trellix | ausgehend | CEF, Syslog TLS | Incidents im bestehenden DLP |
| CASB/SWG | Netskope, Zscaler, Palo Alto | ausgehend | Webhook, CEF | Korrelation mit Netz-Sicht |
| SIEM | Microsoft Sentinel | ausgehend | Logs Ingestion API | Zentrale Auswertung |
| SIEM | Splunk | ausgehend | HEC | Dashboards, Alerting |
| SIEM | IBM QRadar | ausgehend | Syslog/LEEF | Enterprise-Standard |
| Identity | Entra ID, Okta | eingehend | SCIM/OIDC | Policy nach Gruppe |
| MDM | Intune, Jamf | eingehend | Graph API, Jamf Pro API | Geräte-Compliance |
| IT-Service | ServiceNow, Jira SM | ausgehend | REST/Webhook | Incident-Workflow |
| BI | Power BI, Grafana | ausgehend | OData/JSON | Reporting |

### 2.5 Normalisiertes Ereignis

```json
{
  "schemaVersion": "1.0",
  "eventId": "uuid",
  "timestamp": "2026-11-26T12:00:00Z",
  "tenantId": "tenant-hash",
  "deviceId": "device-hash",
  "actorId": "hmac-user",
  "eventType": "detection|block|override|reveal|copy|policy_change|rule_sync|error",
  "severity": "info|low|medium|high|critical",
  "site": "chatgpt.com",
  "categories": [{ "type": "PERSON", "count": 2 }],
  "ruleIds": ["company-rule-17"],
  "policyVersion": "2026.11.1",
  "action": "pseudonymized|blocked|overridden",
  "reasonCode": "user_override"
}
```

**Verboten:** Prompt-Text, Antwort-Text, Originalwerte, Regel-Patterns, Dateinamen, URLs mit Query-Parametern.

### 2.6 Fehler- und Offline-Verhalten

| Fall | Verhalten |
|---|---|
| Gateway nicht erreichbar | Lokale Detection läuft weiter; Events werden gepuffert |
| DLP-API nicht erreichbar | Letztes bekanntes Policy-/Label-Bundle bleibt aktiv |
| SIEM nicht erreichbar | Bounded Spool, Retry mit Backoff, Drop-Oldest mit Audit-Marker |
| Ungültige Signatur | Bundle wird verworfen; letzter bekannter Stand bleibt |
| Uhrzeit abweichend | Ereignisse werden mit lokalem und Server-Zeitstempel markiert |

### 2.7 Privacy Boundary der Integration

| Datenkategorie | Verlässt Gerät | Zweck | Rechtsgrundlage |
|---|---|---|---|
| Detection-Metadaten (Kategorie, Anzahl) | ja, optional | Reporting, SIEM | berechtigtes Interesse / Vertrag |
| Aktionsmetadaten (blockiert, überschrieben) | ja, optional | Audit, Incident | Vertrag |
| Pseudonyme IDs (HMAC) | ja, optional | Korrelation | berechtigtes Interesse |
| Prompt-/Antwortinhalt | **nein** | — | — |
| Original-PII | **nein** | — | — |
| Regel-Patterns | **nein** | — | — |
| Gehashte EDM-Sets | eingehend | Erkennung | Vertrag |

Die Integration muss in `PRIVACY.md`, DPIA und Threat Model v2 ergänzt werden (Feature E5).

---

## 3. Produkt-Roadmap

### Phase A — Fundament (Monat 0–4)

Ziel: Die P0-Blocker sind gelöst; das Produkt ist überhaupt enterprise-fähig.

| Arbeitspaket | Inhalt | Issues | Aufwand |
|---|---|---|---|
| A.1 Manifest & Permissions | Zwei Varianten: Public (`alarms`, `minimum_chrome_version`) und Enterprise (`nativeMessaging`, `storage.managed_schema`, Schema-Datei); `key` offen bis ADR 0005 | #14 | 2–3 PM |
| A.2 Managed Policy | Laden, validieren, Precedence, Locks | #15, #16 | 4–6 PM |
| A.3 Company Rules | Offscreen-Rehydrierung, LKG, atomares Apply | #17 | 2–3 PM |
| A.4 NMH | `io.ReadFull`, Signatur, ACLs, Protokoll v2 | #18 | 3–5 PM |
| A.5 Tests & CI | Company-Secrets-, Policy-, NMH-Tests, CI | #20, #21 | 3–5 PM |
| A.6 Audit & Vault Start | Event-Schema, Hash-Kette, Vault-Konzept | #22, #23 | 4–6 PM |
| **Summe** | | | **18–28 PM** |

**Build-Varianten (umgesetzt in #14):**

| Variante | Befehl | Manifest |
|---|---|---|
| Public | `npm run build:ext` | `manifest.json`, ohne `nativeMessaging` und ohne Managed Schema |
| Enterprise | `npm run build:ext:enterprise` | `manifest.json` + `manifest.enterprise.json`, mit `nativeMessaging` und `storage.managed_schema` |

Beide Varianten teilen dieselbe Basis; das Enterprise-Overlay darf nur `permissions`, `storage` und `key` setzen. `key` bleibt zurückgestellt, bis ADR 0005 (Verteilung) entschieden ist und ein sicherer Ablageort für das private Gegenstück feststeht.

**Managed Policy (umgesetzt in #15/#16):**

- Precedence: managed > local > defaults, pro Feld.
- Jedes gültige Managed-Feld ist gelockt; lokale Schreibversuche auf diese Felder werden verworfen.
- Ungültige Policy-Werte werden mit Fehler protokolliert und nicht angewendet. Die UI listet die abgelehnten Werte.
- Wird die Policy entfernt, greifen wieder die lokalen Werte und danach die Defaults.
- `schemas/managed-policy.json` ist ein reines Chrome-JSON-Schema auf Root-Ebene, ohne `locked` und nur mit den Attributen, die Chromes Parser akzeptiert (kein `default`, kein `minLength`, `minimum`/`maximum` nur bei Integer, `additionalProperties` nur als Schema).
- Änderungen an `chrome.storage.managed` lösen im Service Worker ein Neu-Laden, einen Broadcast an alle Tabs und eine Neubewertung des Local-AI-Runtimes aus.
- Alle Settings-Consumer (Content Script, Options, Popup) lesen bei lokalen Änderungen erneut über `loadSettings()`, damit ein Hintergrund-Write die Policy nicht bis zum nächsten Broadcast überschreibt.
- Nachweis: `docs/release/managed-policy-test-plan.md`. Schema-Akzeptanz und Werteankunft sind am 2026-11-26 mit Chromium 156 (Linux-Container) verifiziert. Chrome hat keinen `null`-Typ; `localAiUnloadTimeoutMs` ist deshalb ein Integer-Enum, und „Session“ wird durch Nicht-Setzen der Policy ausgedrückt.

**Exit-Kriterien:** Company Rule überlebt Offscreen-Restart; Managed Policy wirkt; NMH liefert signierte Regeln; CI grün.

### Phase B — Integrations-MVP (Monat 3–7)

Ziel: Ein Kunde kann Ereignisse in sein SIEM/DLP exportieren und Labels importieren.

| Arbeitspaket | Inhalt | Aufwand |
|---|---|---|
| B.1 Integration Gateway | Docker-Service, Konfiguration, Health, Auth | 3–4 PM |
| B.2 Event Exporter | CEF, OCSF, JSON-Webhook, Syslog TLS, Spool | 2–3 PM |
| B.3 Policy Mapper | Purview-Labels, Google-infoTypes → interne Kategorien | 2–3 PM |
| B.4 Identity Adapter | Entra ID/Okta-Gruppen, Intune/Jamf-Geräte | 2–3 PM |
| B.5 Connector SDK & Doku | Einheitliche Schnittstelle, Beispiel-Connector | 1–2 PM |
| **Summe** | | **10–15 PM** |

**Exit-Kriterien:** Ein Referenzkunde sieht Ereignisse in Sentinel/Splunk; Labels werden übernommen; kein Inhalt verlässt das Gerät.

### Phase C — AI Chat DLP Grade (Monat 6–18)

Ziel: Vom Assistenzmodus zum durchsetzbaren Kanal.

| Arbeitspaket | Inhalt | Feature | Aufwand |
|---|---|---|---|
| C.1 Enforcement | assistive/warn/block, policy-gelockt, Override mit Grund | D1, D9 | 8–12 PM |
| C.2 Bypass-Resistenz | Drop, IME, Kontextmenü, `beforeinput` | D2 | 6–10 PM |
| C.3 Status & Fail-closed | Protected/Unprotected, Warnungen | D3 | 3–5 PM |
| C.4 EDM | Gehashte Kundendaten-Sets, Rotation | B7 | 8–12 PM |
| C.5 Datei-/OCR-Prüfung | Upload-Interception, lokale OCR | G6 | 10–15 PM |
| C.6 Incident-Workflow | Fallakte, Status, Export, Retention | C1–C5 | 12–18 PM |
| C.7 Admin-Konsole | Policy, Rules, Status, Audit, Rollen | A3–A9 | 12–18 PM |
| C.8 Reporting | Dashboards, Compliance-Report | C6 | 6–10 PM |
| **Summe** | | | **65–100 PM** |

**Exit-Kriterien:** Block-Modus technisch durchgesetzt; EDM erkennt Kundendaten; Incident ist im SIEM sichtbar; Konsole zeigt Flottenstatus.

### Phase D — Enterprise-Betrieb (Monat 15–24)

| Arbeitspaket | Inhalt | Aufwand |
|---|---|---|
| D.1 SIEM-Partnerzertifizierungen | Sentinel, Splunk, QRadar | 2–4 PM |
| D.2 Multi-Tenant & Skalierung | Tenant-Isolation, Quoten, Betrieb | 4–6 PM |
| D.3 Support & SLA | Runbooks, Eskalation, Status-Page | 3–5 PM |
| D.4 Pen-Test & Remediation | Externer Test, Fixes, Retest | 3–5 PM |
| **Summe** | | **12–20 PM** |

---

## 4. ISO/IEC 27001 — Umsetzungsplan

### 4.1 Geltungsbereich

**Vorschlag für die Scope-Erklärung:**

> „Entwicklung, Betrieb und Vertrieb der Privacy-Guardrail-Browser-Extension und der zugehörigen Integrationskomponenten, einschließlich der dafür genutzten IT-Infrastruktur, Cloud-Dienste und Lieferanten, an den Standorten X und Y.“

Der Scope muss **klar, klein und verteidigbar** sein. Nicht zertifizieren: alles, was nicht dokumentiert werden kann.

### 4.2 Rollen und Governance

| Rolle | Verantwortung | Besetzung |
|---|---|---|
| ISMS-Lead | Aufbau, Betrieb, Audit-Schnittstelle | 1,0 FTE |
| CISO / Sicherheitsverantwortlicher | Genehmigung, Risikoakzeptanz | Geschäftsführung |
| Risk Owner | Risiken je Bereich | Teamlead |
| Asset Owner | Systeme und Daten | Engineering/IT |
| Internal Auditor | Unabhängige Prüfung | extern oder andere Abteilung |
| Datenschutzbeauftragter | DSGVO-Schnittstelle | extern |
| Management Review | Lenkung, Ressourcen | Geschäftsführung |

### 4.3 Arbeitspakete

| ID | Arbeitspaket | Inhalt | Aufwand |
|---|---|---|---|
| ISO27-1 | Mobilisierung | Scope, Rollen, Projektplan, Budget | 2–3 PM |
| ISO27-2 | Risikomethodik | 5×5-Matrix, Kriterien, Register | 2–3 PM |
| ISO27-3 | Risikoanalyse | Assets, Bedrohungen, Schwachstellen, Treatment | 5–8 PM |
| ISO27-4 | Statement of Applicability | 93 Controls bewerten und begründen | 4–6 PM |
| ISO27-5 | Policy-Set | 20–30 Policies, Freigabe, Kommunikation | 8–12 PM |
| ISO27-6 | Technische Controls | Zugriff, Logging, Krypto, Backup, SDLC | 15–30 PM |
| ISO27-7 | Lieferanten | Bewertung, DPAs, Reviews | 3–5 PM |
| ISO27-8 | Incident & BCP | Prozess, Runbooks, Übung | 5–8 PM |
| ISO27-9 | Awareness | Schulung, Nachweise | 2–3 PM |
| ISO27-10 | Internes Audit | Programm, Checklisten, Findings | 3–5 PM |
| ISO27-11 | Management Review | Agenda, Beschlüsse, Maßnahmen | 1–2 PM |
| ISO27-12 | Zertifizierungsaudit | Stage 1 + 2, Nachbesserung | 3–5 PM |
| **Summe** | | | **53–90 PM** |

### 4.4 Risikomanagement

**Methodik:** 5×5-Matrix, Risiko = Eintrittswahrscheinlichkeit × Auswirkung. Schwellenwerte:

| Risikowert | Behandlung |
|---|---|
| 1–4 | akzeptieren |
| 5–9 | beobachten, Maßnahmen planen |
| 10–16 | behandeln, Termin und Owner |
| 17–25 | sofort behandeln, Geschäftsführung informieren |

**Registerfelder:** ID, Asset, Bedrohung, Schwachstelle, bestehende Kontrollen, Wahrscheinlichkeit, Auswirkung, Risikowert, Behandlung, Restrisiko, Owner, Termin, Status, Evidenz.

### 4.5 Statement of Applicability (Kurzfassung)

Status: **V** = vorhanden, **T** = teilweise, **G** = geplant, **N/A** = nicht anwendbar mit Begründung.

#### A.5 Organisatorische Controls (37)

| ID | Control | Status | Evidenz |
|---|---|---|---|
| 5.1 | Informationssicherheits-Policies | G | Policy-Set, ISMS-Plattform |
| 5.2 | Rollen und Verantwortlichkeiten | T | Organigramm, Rollenbeschreibungen |
| 5.3 | Funktionstrennung | G | Rollenmatrix |
| 5.4 | Management-Verantwortung | G | Review-Protokolle |
| 5.5 | Kontakt zu Behörden | G | Kontaktliste |
| 5.6 | Kontakt zu Fachgruppen | G | Mitgliedschaften |
| 5.7 | Threat Intelligence | G | Feeds, Review |
| 5.8 | Sicherheit im Projektmanagement | T | SDLC, Tickets |
| 5.9 | Asset-Inventar | T | ISMS-Plattform, GitHub, MDM |
| 5.10 | Zulässige Nutzung | G | AUP |
| 5.11 | Rückgabe von Assets | G | Offboarding-Checkliste |
| 5.12 | Klassifikation von Informationen | G | Klassifikationsschema |
| 5.13 | Kennzeichnung von Informationen | G | Labeling-Regeln |
| 5.14 | Informationsübertragung | G | Transfer-Policy |
| 5.15 | Zugriffskontrolle | T | SSO, MFA, Rollen |
| 5.16 | Identitätsmanagement | T | Entra ID/Okta |
| 5.17 | Authentifizierungsinformationen | T | Passwortmanager, MFA |
| 5.18 | Zugriffsrechte | G | Access-Review |
| 5.19 | Lieferantensicherheit | G | Lieferantenregister |
| 5.20 | Lieferantenverträge | G | DPAs, Security-Annex |
| 5.21 | ICT-Lieferkette | G | SBOM, Supplier-Reviews |
| 5.22 | Lieferantenüberwachung | G | Review-Zyklus |
| 5.23 | Cloud-Sicherheit | T | Cloud-Inventar, Konfiguration |
| 5.24 | Incident-Planung | G | Incident-Policy |
| 5.25 | Bewertung von Ereignissen | G | Triage-Prozess |
| 5.26 | Reaktion auf Incidents | G | Runbooks |
| 5.27 | Lernen aus Incidents | G | Postmortems |
| 5.28 | Beweissicherung | G | Forensik-Runbook |
| 5.29 | Sicherheit bei Störungen | G | BCP |
| 5.30 | ICT-Business-Continuity | G | BIA, RTO/RPO, Test |
| 5.31 | Rechtliche Anforderungen | G | Rechtsregister |
| 5.32 | Geistiges Eigentum | G | OSS-Lizenzaudit |
| 5.33 | Schutz von Aufzeichnungen | G | Retention-Policy |
| 5.34 | Datenschutz | T | DPIA, Privacy Policy |
| 5.35 | Unabhängige Überprüfung | G | Internes Audit |
| 5.36 | Compliance-Prüfung | G | Kontrolltests |
| 5.37 | Dokumentierte Betriebsverfahren | G | Runbooks |

#### A.6 Personenbezogene Controls (8)

| ID | Control | Status | Evidenz |
|---|---|---|---|
| 6.1 | Screening | G | HR-Prozess |
| 6.2 | Beschäftigungsbedingungen | G | Verträge |
| 6.3 | Awareness und Schulung | G | LMS-Nachweise |
| 6.4 | Disziplinarprozess | G | HR-Policy |
| 6.5 | Verantwortlichkeiten nach Austritt | G | Offboarding |
| 6.6 | Vertraulichkeitsvereinbarungen | G | NDAs |
| 6.7 | Remote-Arbeit | G | Remote-Policy |
| 6.8 | Meldung von Sicherheitsereignissen | G | Meldeweg |

#### A.7 Physische Controls (14)

| ID | Control | Status | Evidenz |
|---|---|---|---|
| 7.1 | Physische Sicherheitsperimeter | N/A/T | Büro-/Cloud-Scope |
| 7.2 | Physischer Zutritt | N/A/T | Zutrittsprotokolle |
| 7.3 | Sicherung von Büros und Räumen | T | Standortdoku |
| 7.4 | Physische Überwachung | N/A | keine Überwachung |
| 7.5 | Schutz vor Umwelteinflüssen | T | Standortdoku |
| 7.6 | Arbeiten in sicheren Bereichen | N/A | keine |
| 7.7 | Clean Desk / Clean Screen | G | Policy |
| 7.8 | Aufstellung und Schutz von Geräten | T | MDM |
| 7.9 | Sicherheit von Assets außerhalb | G | Remote-Policy |
| 7.10 | Speichermedien | G | Medien-Policy |
| 7.11 | Versorgungsmedien | N/A | Cloud |
| 7.12 | Verkabelung | N/A | Cloud |
| 7.13 | Wartung | G | Wartungsplan |
| 7.14 | Sichere Entsorgung | G | Entsorgungsnachweis |

#### A.8 Technologische Controls (34)

| ID | Control | Status | Evidenz |
|---|---|---|---|
| 8.1 | Endgeräte | T | Intune/Jamf |
| 8.2 | Privilegierte Zugriffe | G | PAM, Rollen |
| 8.3 | Informationszugriffsbeschränkung | T | RBAC |
| 8.4 | Zugriff auf Quellcode | T | GitHub-Berechtigungen |
| 8.5 | Sichere Authentifizierung | T | MFA, SSO |
| 8.6 | Kapazitätsmanagement | G | Monitoring |
| 8.7 | Malware-Schutz | T | EDR |
| 8.8 | Technische Schwachstellen | T | Dependabot, Snyk |
| 8.9 | Konfigurationsmanagement | G | IaC, Baseline |
| 8.10 | Löschung von Informationen | G | Retention, Secure Delete |
| 8.11 | Datenmaskierung | T | Pseudonymisierung |
| 8.12 | Data Leakage Prevention | T | Produkt selbst |
| 8.13 | Backup | G | restic, Object Lock |
| 8.14 | Redundanz | G | Cloud-Architektur |
| 8.15 | Logging | G | Audit-Log, SIEM |
| 8.16 | Monitoring | G | Grafana, Alerts |
| 8.17 | Zeitsynchronisation | G | NTP |
| 8.18 | Privilegierte Utility-Programme | G | Policy |
| 8.19 | Software-Installation | T | MDM |
| 8.20 | Netzwerksicherheit | G | Cloud-Netz |
| 8.21 | Sicherheit von Netzwerkdiensten | G | TLS, Firewalls |
| 8.22 | Netzsegmentierung | G | Cloud |
| 8.23 | Web-Filtering | N/A | kein Endpoint-Angebot |
| 8.24 | Kryptographie | T | TLS, Vault (geplant) |
| 8.25 | Secure SDLC | T | GitHub, Reviews |
| 8.26 | Anwendungssicherheitsanforderungen | T | Threat Model |
| 8.27 | Sichere Architektur | T | ADRs |
| 8.28 | Sichere Programmierung | T | Linters, Reviews |
| 8.29 | Sicherheitstests | T | CI, SAST |
| 8.30 | Outsourced Development | N/A | kein Outsourcing |
| 8.31 | Trennung von Umgebungen | G | Dev/Test/Prod |
| 8.32 | Change Management | T | PR-Prozess |
| 8.33 | Testinformationen | G | synthetische Daten |
| 8.34 | Schutz bei Audit-Tests | G | Audit-Regeln |

### 4.6 Policy-Set (Mindestumfang)

1. Informationssicherheitspolitik
2. Risikomanagement-Politik
3. Zugriffskontroll-Politik
4. Passwort- und MFA-Politik
5. Acceptable Use Policy
6. Klassifikations- und Labeling-Politik
7. Kryptographie-Politik
8. Backup- und Wiederherstellungs-Politik
9. Incident-Response-Politik
10. Business-Continuity-Politik
11. Lieferanten- und Beschaffungspolitik
12. Cloud-Nutzungs-Politik
13. Secure-SDLC-Politik
14. Change-Management-Politik
15. Vulnerability-Management-Politik
16. Logging- und Monitoring-Politik
17. Datenschutz-Politik
18. Remote-Work-Politik
19. Clean-Desk-/Clean-Screen-Politik
20. Offboarding-Politik
21. Schulungs- und Awareness-Politik
22. Internes-Audit-Politik
23. Management-Review-Politik
24. Dokumentenlenkungs-Politik
25. KI-Nutzungs-Politik (Brücke zu ISO 42001)

### 4.7 Nachweise und Betrieb

| Nachweis | Quelle | Frequenz |
|---|---|---|
| Zugriffsreviews | ISMS-Plattform + IdP | quartalsweise |
| Vulnerability-Scans | Snyk/Trivy/Dependabot | kontinuierlich |
| Patch-Status | MDM | monatlich |
| Backup-Restore-Test | restic + Protokoll | halbjährlich |
| Incident-Übung | Jira + Protokoll | halbjährlich |
| Schulungsnachweise | LMS | jährlich |
| Lieferanten-Reviews | ISMS-Plattform | jährlich |
| Internes Audit | Auditbericht | jährlich |
| Management Review | Protokoll | jährlich |

### 4.8 Zertifizierungsablauf

| Schritt | Inhalt | Dauer |
|---|---|---|
| Stage 1 | Dokumentenprüfung, Scope, Reifegrad | 1 Tag |
| Nachbesserung | Findings schließen | 2–6 Wochen |
| Stage 2 | Wirksamkeitsprüfung, Interviews, Stichproben | 2–4 Tage |
| Zertifikat | Ausstellung | 2–4 Wochen |
| Surveillance 1 | Jahr 1 | 1–2 Tage |
| Surveillance 2 | Jahr 2 | 1–2 Tage |
| Rezertifizierung | Jahr 3 | 2–4 Tage |

### 4.9 Zeitplan ISO 27001

| Monat | Meilenstein |
|---|---|
| 1 | Scope, Rollen, Projektstart |
| 2 | Risikomethodik, Asset-Inventar |
| 3 | Risikoanalyse, SoA-Entwurf |
| 4 | Policy-Set, Kommunikation |
| 5–7 | Controls implementieren, Evidenz aufbauen |
| 8 | Internes Audit |
| 9 | Management Review, Lücken schließen |
| 10 | Stage 1 |
| 11 | Stage 2 |
| 12 | Zertifikat |
| 15/21 | Surveillance |

---

## 5. ISO/IEC 42001 — Umsetzungsplan

### 5.1 Geltungsbereich

> „Entwicklung, Betrieb und Überwachung der KI-gestützten Erkennungs- und Pseudonymisierungsfunktionen von Privacy Guardrail sowie der zugehörigen Modelle, Daten und Lieferanten.“

Wichtig: ISO 42001 zertifiziert das **AI-Management-System**, nicht die Modellgenauigkeit.

### 5.2 AI-Policy (Mindestinhalt)

- Zweck und Geltungsbereich der KI-Nutzung
- Rollen und Verantwortlichkeiten
- Grundsätze: Datenschutz, Fairness, Transparenz, menschliche Aufsicht, Sicherheit
- Umgang mit Hochrisiko-KI
- Verbote (z. B. verdeckte Profilbildung)
- Beschwerde- und Eskalationsweg
- Überprüfungszyklus

### 5.3 AI-System-Inventar

| Feld | Beispiel |
|---|---|
| ID | AI-001 |
| Name | PII-Detection-Pipeline |
| Zweck | Erkennung personenbezogener Daten in KI-Chats |
| Typ | Klassifikation/NER + Regex |
| Modell | Transformers.js ONNX, Version, Hash |
| Daten | Trainingskorpora, Herkunft, Lizenz |
| Nutzer | Mitarbeitende des Kunden |
| Risikoklasse | begrenzt / hoch (zu bewerten) |
| Menschliche Aufsicht | Review-Overlay, Override |
| Lieferanten | Hugging Face, Modellanbieter |
| Status | in Betrieb / geplant / ausgemustert |

### 5.4 AI-Risiko- und Impact-Assessment

**Risikodimensionen:** Genauigkeit (FP/FN), Bias, Datenschutz, Sicherheit, Missbrauch, Intransparenz, menschliche Aufsicht, Umwelt.

**Impact-Dimensionen:** Grundrechte, Diskriminierung, Meinungsfreiheit, Zugang zu Diensten, wirtschaftliche Auswirkungen, Reputation.

**Methode:** ISO/IEC 23894 als Leitfaden; 5×5-Bewertung; Review durch Datenschutz und Ethik.

### 5.5 Lifecycle und Daten-Governance

| Phase | Nachweis |
|---|---|
| Datenauswahl | Herkunft, Lizenz, Qualität, PII-Behandlung |
| Modellauswahl | Kriterien, Alternativen, Lizenz |
| Training/Fine-Tuning | Reproduzierbarkeit, Datensätze, Versionen |
| Evaluation | Benchmark, Precision/Recall, Bias-Tests |
| Deployment | Freigabe, Model Card, Rollback |
| Monitoring | Drift, Fehlerraten, Feedback |
| Außerbetriebnahme | Löschung, Archivierung |

### 5.6 Drittanbieter-KI

- Modell-Lieferanten: Lizenz, Herkunft, Integrität (Hash), Support
- Keine Weitergabe von Kundendaten an Modellanbieter
- SBOM für Modelle und Runtime
- Bewertung im Lieferantenregister
- Vertragliche Regelungen (keine Trainingsnutzung mit Kundendaten)

### 5.7 Transparenz und Model Cards

Pro Modell: Zweck, Trainingsdaten, Metriken, Grenzen, bekannte Fehler, bestimmungsgemäße Nutzung, ethische Hinweise, Version, Hash.

### 5.8 AI-Incident-Prozess

| Schwere | Beispiel | Reaktion |
|---|---|---|
| Kritisch | Systemische Fehlerkennung mit Datenabfluss | Sofort, Geschäftsführung, Kunde |
| Hoch | Wiederholte False Negatives bei sensibler Kategorie | 24 h, Fix, Kunde |
| Mittel | Drift, Leistungsabfall | 1 Woche |
| Niedrig | Dokumentationsfehler | nächster Zyklus |

### 5.9 Arbeitspakete

| ID | Arbeitspaket | Aufwand |
|---|---|---|
| ISO42-1 | Gap-Analyse und Scope | 3–5 PM |
| ISO42-2 | AI-Policy und Governance | 4–6 PM |
| ISO42-3 | AI-System-Inventar | 3–5 PM |
| ISO42-4 | AI-Risikoassessment | 4–6 PM |
| ISO42-5 | AI-Impact-Assessment | 3–5 PM |
| ISO42-6 | Lifecycle und Daten-Governance | 6–10 PM |
| ISO42-7 | Drittanbieter-KI | 3–5 PM |
| ISO42-8 | Transparenz und Model Cards | 3–5 PM |
| ISO42-9 | AI-Incident-Prozess | 3–5 PM |
| ISO42-10 | Internes Audit und Review | 3–5 PM |
| ISO42-11 | Zertifizierungsaudit | 3–5 PM |
| **Summe** | | **38–62 PM** |

### 5.10 Zeitplan ISO 42001

| Monat | Meilenstein |
|---|---|
| 13 | Gap-Analyse, Scope |
| 14 | AI-Policy, Inventar |
| 15 | Risiko- und Impact-Assessments |
| 16 | Lifecycle, Daten-Governance |
| 17 | Drittanbieter, Transparenz |
| 18 | Internes Audit, Review |
| 19 | Stage 1 |
| 20 | Stage 2 |
| 21 | Zertifikat |
| 24 | Surveillance |

---

## 6. Software-Stack für Dokumentation und Nachweise

### 6.1 Auswahlkriterien

1. **EU-Hosting oder Self-Hosting** — als privacy-first Anbieter ist ein US-SaaS-GRC ein Glaubwürdigkeitsproblem.
2. **Audit-Trail und Versionierung** — jede Änderung nachvollziehbar.
3. **Freigabe-Workflow** — Vier-Augen-Prinzip für Policies.
4. **Evidenz-Automatisierung** — Integrationen in GitHub, Cloud, IdP, MDM.
5. **Exportierbarkeit** — keine Lock-in-Falle; Auditor muss lesen können.
6. **API und SSO** — Automatisierung und Zugriffskontrolle.

### 6.2 Kernstack (Dokumentation und Governance)

| # | Kategorie | Zweck | ISO-Bezug | Optionen | Empfehlung | Kosten/Jahr |
|---|---|---|---|---|---|---|
| 1 | ISMS/AIMS-Plattform | Controls, Risiken, Policies, Evidenz, Audits | 27001 4–10; 42001 4–10 | Vanta, Drata, Secureframe, Sprinto, Eramba | **Vanta oder Drata** (EU-Region prüfen); Eramba als Self-Hosted-Alternative | 15–40 T€ |
| 2 | Dokumentenmanagement | Versionierte Dokumente, Freigabe, Archiv | 7.5 | Confluence, Notion, SharePoint, Outline, GitBook | **Confluence/Notion** + Git für technische Docs | 5–15 T€ |
| 3 | Policy-Management | Templates, Attestierung, Nachweis | 5.1, 7.5 | ISMS-Plattform, DocuSign, Adobe Sign | **ISMS-Plattform + E-Signatur** | 1–3 T€ |
| 4 | Risikoregister | Methodik, Bewertung, Treatment | 6.1 | ISMS-Plattform, Eramba, Jira | **ISMS-Plattform** | inkl. |
| 5 | Asset-Inventar | Systeme, Daten, Owner | 5.9 | ISMS-Plattform, GitHub, Intune, Jamf | **ISMS-Plattform + Integrationen** | inkl. |
| 6 | Evidenz-Automatisierung | kontinuierliche Nachweise | 9.1 | Vanta/Drata-Integrationen | **ja** | inkl. |
| 7 | Ticket-/Maßnahmenmanagement | Findings, Tasks, Audits | 10.2 | Jira, GitHub Projects, Linear | **Jira oder GitHub Projects** | 5–15 T€ |
| 8 | Internes Audit | Planung, Checklisten, Findings | 9.2 | ISMS-Plattform, Jira | **ISMS-Plattform** | inkl. |
| 9 | Management-Review | Agenda, Beschlüsse | 9.3 | DMS | **Confluence** | inkl. |
| 10 | Schulung/Awareness | Nachweise, Kurse | 7.2, 7.3 | KnowBe4, Curricula, LMS | **KnowBe4/Curricula** | 3–10 T€ |
| 11 | Lieferantenmanagement | Bewertung, DPAs, Reviews | 5.19–5.22 | ISMS-Plattform, DMS | **ISMS-Plattform** | inkl. |
| 12 | Incident-Management | Meldung, Bearbeitung, Postmortem | 5.24–5.28 | Jira SM, PagerDuty, Opsgenie | **Jira Service Management + PagerDuty** | 5–20 T€ |
| 13 | E-Signatur | Freigabe von Policies | 7.5 | DocuSign, Adobe Sign | **DocuSign** | 1–3 T€ |
| 14 | Dokumentationsportal | interne/externe Docs | 7.5 | Docusaurus, MkDocs, GitBook | **Docusaurus/MkDocs (Git)** | 0–5 T€ |
| 15 | Diagramme | Architektur, Datenflüsse | 42001 A.5 | Mermaid, draw.io | **Mermaid in Git** | 0 |

### 6.3 Evidenzquellen (Security-Tooling)

| # | Kategorie | Zweck | ISO-Bezug | Optionen | Empfehlung | Kosten/Jahr |
|---|---|---|---|---|---|---|
| 16 | Vulnerability Management | Scans, Findings, Fixes | 8.8 | Dependabot, Renovate, Snyk, Trivy, Grype, OSV | **Dependabot + Snyk + Trivy** | 10–30 T€ |
| 17 | SIEM/Logging | zentrale Logs, Aufbewahrung | 8.15, 8.16 | Elastic, Wazuh, Splunk, Loki | **Wazuh/Elastic (self-hosted)** | 5–40 T€ |
| 18 | SBOM/Provenance | Softwarebestandteile | 8.28; 42001 A.7 | Syft, cdxgen, cosign | **Syft + cosign** | 0–5 T€ |
| 19 | Code-Signing | Integrität von Artefakten | 8.24, 8.32 | Sigstore, Azure Trusted Signing, Apple | **Sigstore + Azure Trusted Signing** | 0–10 T€ |
| 20 | Secrets-Management | Zugangsdaten | 5.15, 8.24 | 1Password, Bitwarden, Vault | **1Password** | 3–10 T€ |
| 21 | Backup | Wiederherstellung | 8.13 | restic, S3 Object Lock, Veeam | **restic + S3 Object Lock** | 2–10 T€ |
| 22 | MDM/Endpoint | Geräte-Compliance | 8.1 | Intune, Jamf | **vorhanden** | 0–10 T€ |
| 23 | SSO/MFA | Zugriff | 5.15, 8.5 | Entra ID, Okta | **Entra ID** | 3–15 T€ |
| 24 | EDR | Malware-Schutz | 8.7 | Defender, CrowdStrike | **Defender** | 0–15 T€ |
| 25 | Netzwerk/Cloud-Security | Firewalls, Segmente | 8.20–8.22 | Cloud-nativ | **Cloud-Baseline** | 0–10 T€ |

### 6.4 KI-Governance-Software

| # | Kategorie | Zweck | ISO-Bezug | Optionen | Empfehlung | Kosten/Jahr |
|---|---|---|---|---|---|---|
| 26 | AI-Governance-Plattform | AI-Inventar, Risiko, Impact, Controls | 42001 A.2–A.10 | OneTrust AI Governance, Credo AI, Holistic AI, IBM watsonx.governance | **Start: ISMS-Plattform + Git; ab Skalierung OneTrust/Credo** | 20–60 T€ |
| 27 | Model Registry | Versionen, Cards, Artefakte | 42001 A.6/A.7 | Hugging Face (privat), MLflow, DVC | **Hugging Face privat + DVC** | 0–20 T€ |
| 28 | Data Mapping/DPIA | Verarbeitungen, DSGVO | 42001 A.7 | OneTrust, DataGrail, Collibra | **OneTrust oder DMS-Template** | 10–40 T€ |
| 29 | Benchmark/Eval | Modellqualität, Drift | 42001 A.6 | Eigenbau, MLflow, WhyLabs | **Eigenbau + MLflow** | 0–15 T€ |

### 6.5 Empfohlene Stack-Varianten

#### Minimal (Start, 10–50 Mitarbeitende)

| Baustein | Tool | Kosten/Jahr |
|---|---|---|
| ISMS-Plattform | Vanta oder Drata | 15–25 T€ |
| DMS | Confluence/Notion | 5–10 T€ |
| Tickets | Jira/GitHub Projects | 5–10 T€ |
| Secrets | 1Password | 3–5 T€ |
| Vuln/SBOM | Dependabot, Snyk, Trivy, Syft | 10–20 T€ |
| Logging | Wazuh (self-hosted) | 3–8 T€ |
| Schulung | KnowBe4/Curricula | 3–6 T€ |
| E-Signatur | DocuSign | 1–2 T€ |
| **Summe** | | **45–86 T€** |

#### Growth (50–150 Mitarbeitende, Enterprise-Vertrieb)

| Baustein | Tool | Kosten/Jahr |
|---|---|---|
| ISMS-Plattform | Vanta/Drata + Eramba | 25–45 T€ |
| DMS | Confluence + Docusaurus | 10–20 T€ |
| Incident | Jira SM + PagerDuty | 10–25 T€ |
| SIEM | Elastic/Wazuh | 10–40 T€ |
| Vuln | Snyk + Trivy + Renovate | 20–40 T€ |
| AI-Governance | OneTrust AI Governance | 30–60 T€ |
| Model Registry | Hugging Face + MLflow | 10–25 T€ |
| **Summe** | | **105–255 T€** |

#### Privacy-Max (Self-Hosted, regulierte Kunden)

| Baustein | Tool | Kosten/Jahr |
|---|---|---|
| GRC | Eramba (self-hosted) | 5–15 T€ |
| DMS | Outline (self-hosted) | 3–10 T€ |
| Tickets | GitHub Enterprise/Jira DC | 15–40 T€ |
| Logging | Wazuh/Elastic self-hosted | 10–30 T€ |
| Secrets | Vault | 5–20 T€ |
| AI-Governance | OneTrust (EU) oder Eigenbau | 20–60 T€ |
| Betriebsaufwand | 0,5–1,0 FTE | 60–120 T€ |
| **Summe** | | **118–295 T€** |

### 6.6 Dokumentenlenkung (ISO 27001, 7.5)

**Repository-Struktur:**

```text
docs/isms/
  00-scope/            Scope, Kontext, Interested Parties
  01-policies/         Policy-Set
  02-risk/             Methodik, Register, Treatment
  03-soa/              Statement of Applicability
  04-assets/           Asset-Inventar
  05-suppliers/        Lieferanten, DPAs
  06-incidents/        Prozess, Runbooks, Postmortems
  07-audits/           Auditprogramm, Berichte
  08-training/         Schulungsnachweise
  09-management-review/
docs/aIMS/
  00-ai-policy/
  01-ai-inventory/
  02-risk-impact/
  03-model-cards/
  04-data-governance/
  05-third-party/
  06-transparency/
  07-ai-incidents/
```

**Front-Matter pro Dokument:**

```yaml
id: ISMS-POL-004
title: Zugriffskontroll-Politik
owner: CISO
version: 1.2.0
status: approved
classification: internal
iso_refs: [A.5.15, A.5.16, A.5.18, A.8.2]
review_cycle: annual
next_review: 2027-11-26
approved_by: [CEO, CISO]
approved_at: 2026-11-26
```

**Prozess:**

1. Änderung per Pull Request mit CODEOWNERS-Review.
2. Policy-Freigabe zusätzlich per E-Signatur.
3. Quartals-Tag `compliance-2026-Q4` erzeugt einen unveränderlichen Stand.
4. CI-Job `compliance-bundle` erzeugt PDF/ZIP mit Hashes und Metadaten.
5. Auditor erhält Read-only-Zugriff auf das Bundle, nicht auf das Repo.
6. Aufbewahrung: 3 Jahre (Zertifizierungszyklus) plus laufendes Jahr.

### 6.7 Evidenz-Automatisierung (Beispiele)

| Control | Automatisierung |
|---|---|
| A.8.8 Schwachstellen | Dependabot/Snyk-Report in ISMS-Plattform |
| A.8.15 Logging | Wazuh-Status, Log-Retention |
| A.8.13 Backup | Restore-Test-Protokoll |
| A.5.15 Zugriff | IdP-Access-Review-Export |
| A.8.1 Endgeräte | Intune-Compliance-Report |
| A.8.32 Change Management | GitHub-PR-Metadaten |
| A.8.28 Secure Coding | SAST-Report |
| A.5.9 Assets | GitHub/Cloud-Inventar |
| 42001 A.6 Lifecycle | Model-Registry + CI-Metadaten |
| 42001 A.7 Daten | Dataset-Cards + Hashes |

### 6.8 Datenschutz-Bewertung der Tools

Jedes Dokumentations- und Governance-Tool verarbeitet Metadaten über das Unternehmen. Vor Einsatz:

- DPA abschließen, Subprozessoren prüfen.
- EU-Region wählen, wo möglich.
- Datenminimierung: keine Kundendaten in Tickets oder ISMS.
- Zugriffsrollen und MFA.
- Exit-Strategie und Exportformat.
- Für Self-Hosted: Patch- und Backup-Prozess.

---

## 7. Dokumentenregister

| # | Dokument | ISO-Bezug | Owner | Tool | Review |
|---|---|---|---|---|---|
| 1 | ISMS-Scope | 4.3 | ISMS-Lead | DMS | jährlich |
| 2 | Kontext und Interested Parties | 4.1/4.2 | ISMS-Lead | DMS | jährlich |
| 3 | Informationssicherheitspolitik | 5.2 | CEO | DMS/E-Sign | jährlich |
| 4 | Risikomethodik | 6.1.2 | ISMS-Lead | ISMS | jährlich |
| 5 | Risikoregister | 6.1.2 | Risk Owner | ISMS | quartalsweise |
| 6 | Risk Treatment Plan | 6.1.3 | ISMS-Lead | ISMS | quartalsweise |
| 7 | Statement of Applicability | 6.1.3d | ISMS-Lead | ISMS | jährlich |
| 8 | Informationssicherheitsziele | 6.2 | CEO | DMS | jährlich |
| 9 | Asset-Inventar | A.5.9 | IT | ISMS | quartalsweise |
| 10 | Klassifikationsschema | A.5.12/5.13 | CISO | DMS | jährlich |
| 11 | Acceptable Use Policy | A.5.10 | HR/IT | DMS | jährlich |
| 12 | Zugriffskontroll-Politik | A.5.15–5.18 | IT | DMS | jährlich |
| 13 | Kryptographie-Politik | A.8.24 | CISO | DMS | jährlich |
| 14 | Backup-Politik | A.8.13 | IT | DMS | jährlich |
| 15 | Incident-Response-Politik | A.5.24–5.28 | CISO | DMS | jährlich |
| 16 | Business-Continuity-Politik | A.5.29/5.30 | COO | DMS | jährlich |
| 17 | Lieferanten-Politik | A.5.19–5.22 | Procurement | ISMS | jährlich |
| 18 | Cloud-Politik | A.5.23 | IT | DMS | jährlich |
| 19 | Secure-SDLC-Politik | A.8.25–8.29 | Engineering | Git/DMS | jährlich |
| 20 | Change-Management-Politik | A.8.32 | Engineering | Git/DMS | jährlich |
| 21 | Vulnerability-Politik | A.8.8 | Security | DMS | jährlich |
| 22 | Logging-/Monitoring-Politik | A.8.15/8.16 | Security | DMS | jährlich |
| 23 | Datenschutz-Politik | A.5.34 | DPO | DMS | jährlich |
| 24 | Remote-Work-Politik | A.6.7 | HR | DMS | jährlich |
| 25 | Clean-Desk-Politik | A.7.7 | HR | DMS | jährlich |
| 26 | Offboarding-Politik | A.5.11/A.6.5 | HR | DMS | jährlich |
| 27 | Schulungs-Politik | A.6.3/7.2 | HR | LMS | jährlich |
| 28 | Internes-Audit-Politik | 9.2 | ISMS-Lead | DMS | jährlich |
| 29 | Management-Review-Protokoll | 9.3 | CEO | DMS | jährlich |
| 30 | Dokumentenlenkungs-Politik | 7.5 | ISMS-Lead | DMS | jährlich |
| 31 | AI-Policy | 42001 5.2 | CEO | DMS/E-Sign | jährlich |
| 32 | AI-System-Inventar | 42001 A.4 | AI-Lead | ISMS | quartalsweise |
| 33 | AI-Risikoassessment | 42001 A.5 | AI-Lead | ISMS | jährlich |
| 34 | AI-Impact-Assessment | 42001 A.5 | DPO/AI-Lead | DMS | jährlich |
| 35 | Daten-Governance | 42001 A.7 | Data Owner | DMS | jährlich |
| 36 | Model Cards | 42001 A.6/A.8 | ML-Engineering | Git/Registry | pro Release |
| 37 | Drittanbieter-KI-Register | 42001 A.10 | Procurement | ISMS | jährlich |
| 38 | Transparenz-/Nutzerinformation | 42001 A.8 | Product | DMS | pro Release |
| 39 | AI-Incident-Prozess | 42001 A.9 | CISO | DMS | jährlich |
| 40 | Kompetenzmatrix | 42001 7.2 | HR | LMS | jährlich |
| 41 | Pen-Test-Bericht | A.8.29 | Security | Restricted | jährlich |
| 42 | SBOM | A.8.28 | Release Eng | CI | pro Release |
| 43 | DPIA | DSGVO/42001 | DPO | DMS | jährlich |
| 44 | TOMs | DSGVO | DPO | DMS | jährlich |
| 45 | Lieferanten-DPAs | A.5.20 | Legal | DMS | jährlich |

---

## 8. Gesamtzeitplan (24 Monate)

| Monat | Produkt | Integration | ISO 27001 | ISO 42001 | Dokumentation |
|---|---|---|---|---|---|
| 1 | P0-Blocker | Architektur | Scope, Rollen | — | Tool-Auswahl, Repo |
| 2 | P0-Blocker | Gateway-Design | Risikomethodik | — | ISMS-Plattform |
| 3 | P0-Blocker | Gateway MVP | Risikoanalyse | — | Policy-Templates |
| 4 | P0 fertig | Event Exporter | SoA | — | Policy-Set |
| 5 | — | Policy Mapper | Controls | — | Evidenz-Automation |
| 6 | DLP-Start | Identity Adapter | Controls | — | Schulungen |
| 7 | Enforcement | MVP fertig | Controls | — | Internes Audit |
| 8 | Enforcement | Partner-Tests | Internes Audit | — | Review |
| 9 | EDM | — | Management Review | — | Stage-1-Vorbereitung |
| 10 | EDM | — | Stage 1 | — | — |
| 11 | Datei/OCR | — | Stage 2 | — | — |
| 12 | Incident | — | **Zertifikat** | — | — |
| 13 | Incident | — | Surveillance | Gap, Scope | AI-Governance-Tool |
| 14 | Konsole | — | — | AI-Policy | AI-Inventar |
| 15 | Konsole | — | — | Risiko/Impact | Model Cards |
| 16 | Reporting | — | — | Lifecycle | Daten-Governance |
| 17 | Reporting | — | — | Drittanbieter | Transparenz |
| 18 | — | — | — | Internes Audit | AI-Audit |
| 19 | — | — | — | Stage 1 | — |
| 20 | — | — | — | Stage 2 | — |
| 21 | — | — | — | **Zertifikat** | — |
| 22 | — | — | — | — | — |
| 23 | — | — | — | — | — |
| 24 | — | — | Surveillance | Surveillance | — |

---

## 9. Aufwand und Kosten

### 9.1 Aufwand nach Workstream

| Workstream | PM | Dauer |
|---|---|---|
| P0-Blocker | 18–28 | 4 Monate |
| Integration | 10–15 | 4 Monate |
| AI Chat DLP | 65–100 | 12–18 Monate |
| Enterprise-Betrieb | 12–20 | 6–9 Monate |
| ISO 27001 | 53–90 | 12 Monate |
| ISO 42001 | 38–62 | 9 Monate |
| Dokumentations-Stack | 10–15 | laufend |
| **Summe** | **206–330 PM** | **24 Monate** |

Bei 24 Monaten entspricht das rechnerisch **8,6–13,8 FTE** über alle Rollen. Realistisch: 5–8 FTE Engineering, 2–4 FTE GRC/Compliance (teilweise aus bestehenden Rollen), 1–2 FTE Product/Programm.

### 9.2 Externe Kosten

| Position | Erstjahr | Laufend/Jahr |
|---|---|---|
| ISMS-Plattform | 15–40 T€ | 15–40 T€ |
| DMS/Ticketing/Schulung | 15–35 T€ | 15–35 T€ |
| Security-Tooling | 20–60 T€ | 20–60 T€ |
| AI-Governance | 0–30 T€ | 20–60 T€ |
| Zertifizierung ISO 27001 | 15–35 T€ | 10–20 T€ |
| Zertifizierung ISO 42001 | 15–30 T€ | 10–20 T€ |
| Beratung | 30–70 T€ | 10–30 T€ |
| Pen-Test | 20–50 T€ | 20–50 T€ |
| **Summe** | **130–350 T€** | **120–315 T€** |

Über 24 Monate: **250–665 T€** externe Kosten, ohne Personalkosten.

### 9.3 Personalkosten (Orientierung)

| Rolle | FTE | 24 Monate |
|---|---|---|
| Engineering (inkl. technischer Controls) | 5–8 | 120–192 PM |
| GRC/Compliance (teilweise bestehende Rollen) | 2–4 | 48–96 PM |
| Product/Programm | 1–2 | 24–48 PM |
| **Summe** | **8–14** | **192–336 PM** |

Die Spannweite ist bewusst breit: Sie hängt davon ab, wie viel Dokumentation und Auditvorbereitung extern eingekauft wird und wie viele technische Controls das Produktteam liefert.

---

## 10. KPIs und Gates

### 10.1 Gates

| Gate | Kriterium | Termin |
|---|---|---|
| G0 | P0-Blocker geschlossen, CI grün | Monat 4 |
| G1 | Integrations-MVP bei Referenzkunde live | Monat 7 |
| G2 | ISO-27001-Stage-1-fähig (Doku, Evidenz) | Monat 9 |
| G3 | ISO 27001 zertifiziert | Monat 12 |
| G4 | AI-Chat-DLP-Funktionsumfang komplett | Monat 18 |
| G5 | ISO 42001 zertifiziert | Monat 21 |
| G6 | GA-Release mit Zertifikaten und Pen-Test | Monat 24 |

### 10.2 KPIs

| KPI | Ziel |
|---|---|
| Control-Abdeckung im SoA | 100 % bewertet, ≥ 80 % implementiert |
| Evidenz-Frische | ≤ 30 Tage für automatisierte Controls |
| Offene High-Findings | 0 |
| MTTR kritische Incidents | < 24 h |
| Policy-Attestierungsrate | ≥ 95 % |
| Internes Audit Findings | alle mit Owner und Termin |
| Detection-Precision/Recall | Benchmarks ≥ Schwellenwert |
| Kunden-Onboarding | < 5 Tage |
| Support-SLA | ≥ 99 % innerhalb Ziel |

---

## 11. Risiken und Gegenmaßnahmen

| Risiko | Auswirkung | Gegenmaßnahme |
|---|---|---|
| Zertifizierungsaufwand unterschätzt | Verzögerung, Kosten | Erfahrene Beratung, klarer Scope |
| Produktfeatures fehlen für Controls | Audit-Findings | P0-Blocker zuerst, Audit-Log/Vault priorisieren |
| Tool-SaaS verletzt Privacy-Versprechen | Glaubwürdigkeit | EU-Hosting/Self-Hosted, DPAs |
| Auditor akzeptiert Git-Doku nicht | Nacharbeit | PDF-Bundles, E-Signatur, klare Lenkung |
| ISO 42001 zu früh | Reife fehlt | Erst nach 27001 und AI-Inventar |
| Pen-Test findet kritische Lücke | Release-Verzug | Früh testen, Remediation-Puffer |
| Personalmangel | Stillstand | Externe Beratung, Priorisierung |
| Kunde verlangt Full-DLP | Vertriebsverlust | Klare Abgrenzung, Partner-Ökosystem |

---

## 12. Entscheidungen

| # | Entscheidung | Optionen | Empfehlung |
|---|---|---|---|
| 1 | ISMS-Plattform | Vanta, Drata, Secureframe, Eramba | Vanta/Drata mit EU-Region; Eramba prüfen |
| 2 | Hosting der Governance-Tools | SaaS EU, SaaS US, self-hosted | EU oder self-hosted |
| 3 | DMS | Confluence, Notion, Outline, Git | Confluence/Notion + Git für Technik |
| 4 | AI-Governance-Tool | OneTrust, Credo, Eigenbau | Start Eigenbau, später OneTrust |
| 5 | Zertifizierungsstelle | DAkkS, international | DAkkS-akkreditiert |
| 6 | Audit-Scope | Organisation, Organisation + Produkt | Organisation + Produkt-Funktionen |
| 7 | Reihenfolge | 27001 → 42001, parallel | 27001 → 42001 |
| 8 | Partner-Strategie | Microsoft, Google, beide | Microsoft zuerst (Purview/Sentinel) |

---

## 13. Nächste 10 Schritte

1. **Variante freigeben:** Positionierung „AI Chat DLP“ und Integrationsstrategie bestätigen.
2. **P0-Blocker starten:** Manifest (#14), Managed Policy (#15/#16), Offscreen (#17), NMH (#18).
3. **ISMS-Projekt aufsetzen:** Scope, Rollen, Budget, Tool-Auswahl.
4. **Tool-Entscheidung:** ISMS-Plattform, DMS, Ticketing, E-Signatur.
5. **Dokumenten-Repository:** `docs/isms/` und `docs/aIMS/` mit Front-Matter anlegen.
6. **Risikomethodik und Asset-Inventar:** erste Version in der ISMS-Plattform.
7. **Integrationsarchitektur:** Gateway-Design, Ereignis-Schema, Privacy Boundary.
8. **Referenzkunde:** einen Design-Partner für SIEM-/DLP-Integration gewinnen.
9. **AI-Inventar:** Modelle, Daten, Lieferanten, Lizenzen erfassen.
10. **Audit-Vorbereitung:** internes Audit und Management Review terminieren.

---

## Anhang A: Issue-Backlog (Vorschlag)

| ID | Titel | Prio | Phase | Aufwand |
|---|---|---|---|---|
| INT-1 | Integration Gateway (Docker, Auth, Health) | P1 | B | 3–4 PM |
| INT-2 | Event Exporter CEF/OCSF/Webhook | P1 | B | 2–3 PM |
| INT-3 | Policy Mapper Purview/Google | P1 | B | 2–3 PM |
| INT-4 | Identity Adapter Entra/Okta/Intune/Jamf | P1 | B | 2–3 PM |
| INT-5 | Connector SDK und Beispiel | P1 | B | 1–2 PM |
| INT-6 | SIEM-Konnektoren Sentinel/Splunk/QRadar | P1 | D | 2–4 PM |
| INT-7 | Partnerzertifizierung MISA | P2 | D | 1–2 PM |
| DLP-1 | Enforcement-Modi | P1 | C | 8–12 PM |
| DLP-2 | Bypass-Resistenz | P1 | C | 6–10 PM |
| DLP-3 | Status und Fail-closed | P0 | C | 3–5 PM |
| DLP-4 | EDM-Sets | P1 | C | 8–12 PM |
| DLP-5 | Datei-/OCR-Prüfung | P1 | C | 10–15 PM |
| DLP-6 | Incident-Workflow | P1 | C | 12–18 PM |
| DLP-7 | Admin-Konsole | P1 | C | 12–18 PM |
| DLP-8 | Reporting/Dashboards | P1 | C | 6–10 PM |
| ISO27-1 | Scope und Governance | P0 | 1 | 2–3 PM |
| ISO27-2 | Risikomethodik und Register | P0 | 1 | 2–3 PM |
| ISO27-3 | Risikoanalyse | P0 | 1 | 5–8 PM |
| ISO27-4 | Statement of Applicability | P0 | 1 | 4–6 PM |
| ISO27-5 | Policy-Set | P0 | 1 | 8–12 PM |
| ISO27-6 | Technische Controls | P0 | 1 | 15–30 PM |
| ISO27-7 | Lieferantenmanagement | P1 | 2 | 3–5 PM |
| ISO27-8 | Incident und BCP | P1 | 2 | 5–8 PM |
| ISO27-9 | Awareness | P1 | 2 | 2–3 PM |
| ISO27-10 | Internes Audit | P0 | 3 | 3–5 PM |
| ISO27-11 | Management Review | P0 | 3 | 1–2 PM |
| ISO27-12 | Zertifizierungsaudit | P0 | 4 | 3–5 PM |
| ISO42-1 | Gap und Scope | P1 | 5 | 3–5 PM |
| ISO42-2 | AI-Policy | P1 | 5 | 4–6 PM |
| ISO42-3 | AI-Inventar | P1 | 5 | 3–5 PM |
| ISO42-4 | AI-Risikoassessment | P1 | 6 | 4–6 PM |
| ISO42-5 | AI-Impact-Assessment | P1 | 6 | 3–5 PM |
| ISO42-6 | Lifecycle und Daten-Governance | P1 | 6 | 6–10 PM |
| ISO42-7 | Drittanbieter-KI | P1 | 7 | 3–5 PM |
| ISO42-8 | Transparenz und Model Cards | P1 | 7 | 3–5 PM |
| ISO42-9 | AI-Incident-Prozess | P1 | 7 | 3–5 PM |
| ISO42-10 | Internes Audit | P1 | 8 | 3–5 PM |
| ISO42-11 | Zertifizierungsaudit | P1 | 8 | 3–5 PM |
| DOC-1 | Tool-Auswahl und DPIA | P0 | 1 | 2–3 PM |
| DOC-2 | ISMS-Plattform-Rollout | P0 | 1 | 3–5 PM |
| DOC-3 | Dokumenten-Repository und Templates | P0 | 1 | 2–3 PM |
| DOC-4 | Policy-Freigabe-Workflow | P0 | 1 | 1–2 PM |
| DOC-5 | Evidenz-Automatisierung | P1 | 2 | 2–4 PM |
| DOC-6 | Schulungsnachweise | P1 | 2 | 1–2 PM |
| DOC-7 | Audit-Bundle-Generator | P1 | 3 | 2–3 PM |
| DOC-8 | AI-Governance-Tooling | P2 | 6 | 3–5 PM |

### A.1 Angelegte Issues

Alle 46 Arbeitspakete sind im privaten Repo `andreasnahrgang/ai-browser-protect` angelegt (Stand 2026-11-26). Maschinenlesbare Zuordnung: `~/.opencode/plan/workpackage-map.json`.

| Track | Issues | Anzahl |
|---|---|---|
| Integration | #128–#134 | 7 |
| AI Chat DLP | #135–#142 | 8 |
| ISO 27001 | #143–#154 | 12 |
| ISO 42001 | #155–#165 | 11 |
| Dokumentation/Governance | #166–#173 | 8 |

**Label-Konvention:** `type:workpackage`, `P0`/`P1`/`P2`, `phase:<n>`, `area:<bereich>`, `track:<workstream>`.

Die `phase:<n>`-Labels folgen der Phasenlogik des Enterprise-Plans, nicht den Roadmap-Buchstaben dieses Dokuments:

| Roadmap hier | Label | Bedeutung |
|---|---|---|
| Phase B (Integration) | `phase:2` | Policy- und Rule-Plattform, Integrationsgrundlage |
| Phase C (AI Chat DLP) | `phase:4` | Enforcement und Coverage |
| ISO 27001 / ISO 42001 | `phase:8` | Compliance und Legal |
| Dokumentation/Governance | `phase:9` | Dokumentation und Support |

| ID | Issue | ID | Issue | ID | Issue |
|---|---|---|---|---|---|
| INT-1 | #128 | DLP-1 | #135 | ISO27-1 | #143 |
| INT-2 | #129 | DLP-2 | #136 | ISO27-2 | #144 |
| INT-3 | #130 | DLP-3 | #137 | ISO27-3 | #145 |
| INT-4 | #131 | DLP-4 | #138 | ISO27-4 | #146 |
| INT-5 | #132 | DLP-5 | #139 | ISO27-5 | #147 |
| INT-6 | #133 | DLP-6 | #140 | ISO27-6 | #148 |
| INT-7 | #134 | DLP-7 | #141 | ISO27-7 | #149 |
| ISO42-1 | #155 | DLP-8 | #142 | ISO27-8 | #150 |
| ISO42-2 | #156 | DOC-1 | #166 | ISO27-9 | #151 |
| ISO42-3 | #157 | DOC-2 | #167 | ISO27-10 | #152 |
| ISO42-4 | #158 | DOC-3 | #168 | ISO27-11 | #153 |
| ISO42-5 | #159 | DOC-4 | #169 | ISO27-12 | #154 |
| ISO42-6 | #160 | DOC-5 | #170 | | |
| ISO42-7 | #161 | DOC-6 | #171 | | |
| ISO42-8 | #162 | DOC-7 | #172 | | |
| ISO42-9 | #163 | DOC-8 | #173 | | |
| ISO42-10 | #164 | | | | |
| ISO42-11 | #165 | | | | |

**Hinweis:** `DLP-3` (Status und Fail-closed) ist das einzige P0-Arbeitspaket dieses Backlogs und sollte zusammen mit den P0-Blockern #14–#25 der ersten Welle laufen.

### A.2 Projekt-Board

| Feld | Wert |
|---|---|
| Projekt | **Privacy Guardrail — Enterprise & Compliance** |
| URL | https://github.com/users/andreasnahrgang/projects/3 |
| Umfang | alle 171 Issues des Repos |
| Spalten | Backlog, Ready, In Progress, Review, Done |
| Gruppierung | Feld `Track`: Integration, AI Chat DLP, ISO 27001, ISO 42001, Dokumentation, Kommerzialisierung |

**Views:**

| View | Layout | Zweck |
|---|---|---|
| `Board` | Board | Status-Spalten, Standardansicht beim Öffnen |
| `Nach Track` | Tabelle | Gruppierung nach `Track` (im UI: Group by → Track) |
| `Alle Issues` | Tabelle | Vollständige Liste ohne Gruppierung |

**Warum ein Feld statt Labels:** GitHub Projects gruppiert nur nach Feldern, nicht nach Labels. Das Single-Select-Feld `Track` wird deshalb zusätzlich zu den `track:*`-Labels gepflegt; die Labels bleiben die Filter- und Automatisierungsgrundlage in Issues und CI.

**Startzustand bei Anlage:** Alle Issues mit Label `P0` standen auf `Ready` (50 Issues), alle übrigen auf `Backlog` (121 Issues). #14 ist inzwischen auf `In Progress`.

**Track Kommerzialisierung:** #123–#127 (Lizenzmodell, SLA, Partnerprogramm, Referenzkunden, Professional Services) tragen `track:commercial` und erscheinen unter „Kommerzialisierung“. Kommerzialisierung ist ein Fallback: Issues mit einem anderen Bereichslabel bleiben in ihrem Delivery-Track. Deshalb bleiben die Epics #11 und #13 bei ISO 27001, obwohl sie `area:commercial` mitführen.

**API-Grenze:** Die GraphQL-API kann die Gruppierung einer View nicht setzen (`updateProjectV2View` akzeptiert nur Sichtbarkeit der Felder). Die Gruppierung im View `Nach Track` ist daher ein einmaliger Klick im UI. Für das `Board` ist Status die Standardgruppierung.

### A.3 Backlog-Pflege und Abgleich

Der Backlog ist nur dann belastbar, wenn Issues und Plan nicht auseinanderlaufen. Deshalb gibt es einen automatisierten Abgleich.

**Quellen:**

| Quelle | Rolle |
|---|---|
| `AI-Chat-DLP-Integrations-und-ISO-Zertifizierungsplan.md`, Anhang A | Soll-Zustand der 46 Arbeitspakete |
| `privacy-guardrail-enterprise-plan.md`, Abschnitt 6.7 | Soll-Zustand der 125 Enterprise-Issues |
| `issue-map.json` | maschinenlesbare Zuordnung der 125 |
| GitHub-Issues und Board #3 | Ist-Zustand |

**Werkzeug:** `~/.opencode/plan/plan-sync.mjs`

| Aufruf | Wirkung |
|---|---|
| `node plan-sync.mjs` | Prüft, schreibt `backlog-sync-report.md`, Exitcode 1 bei Fehlern |
| `node plan-sync.mjs --github` | zusätzlich: öffnet/aktualisiert `[OPS] Backlog-Sync-Status` bei Drift, schließt es bei Sauberkeit |

**Geprüft wird:**

1. Jedes der 46 Arbeitspakete existiert als Issue, mit passendem Titel, Priorität, Phase und Aufwand.
2. Jedes Issue mit Arbeitspaket-ID steht im Plan (keine Waisen).
3. Keine doppelten IDs.
4. Pflicht-Labels: `type:workpackage`, `P0–P2`, `phase:*`, `area:*`, `track:*`; Phase passt zum Track.
5. Pflichtabschnitte im Body (Ziel, Scope, Akzeptanzkriterien, Abhängigkeiten).
6. Abhängigkeiten verweisen auf existierende IDs.
7. Alle 125 Enterprise-Issues existieren mit den Labels aus `issue-map.json`.
8. Board: alle Issues enthalten, Status gesetzt, Track-Wert passt zum `track:*`-Label.

**Zeitplan:** Der Lauf startet wöchentlich montags 08:00 (Europe/Berlin) als Automation `Backlog-Sync Woche` (`aut_2182e8e2a001hcX3BLlAotvOMH`). Bei Abweichungen entsteht automatisch ein Issue mit dem Report; nach Behebung schließt der nächste Lauf es.

**Prozessregel:** Wer ein Arbeitspaket, eine Priorität, eine Phase oder eine Abhängigkeit ändert, ändert zuerst den Plan und dann das Issue. Der Wochenlauf findet die Differenz, wenn es umgekehrt passiert.

**Statusregeln:**

| Status | Bedeutung |
|---|---|
| Backlog | erfasst, nicht verfeinert |
| Ready | verfeinert, startbar, Abhängigkeiten geklärt |
| In Progress | in Umsetzung, ein Owner |
| Review | Umsetzung fertig, Abnahme läuft |
| Done | Akzeptanzkriterien erfüllt, Nachweis verlinkt |

**Grenze:** Die Automation läuft auf diesem Rechner. Ist er zum Zeitpunkt nicht verfügbar, erfolgt der Lauf beim nächsten Start. Für einen unabhängigen Betrieb kann derselbe Check als GitHub-Actions-Workflow in das private Repo wandern.

---

## Anhang B: Quellen und Normbezug

- ISO/IEC 27001:2022 — Informationssicherheits-Managementsystem, Anhang A mit 93 Controls.
- ISO/IEC 27002:2022 — Umsetzungshinweise zu den Controls.
- ISO/IEC 42001:2023 — AI-Managementsystem.
- ISO/IEC 23894:2023 — AI-Risikomanagement.
- ISO/IEC 27017/27018 — Cloud-spezifische Controls (optional).
- EU AI Act (VO 2024/1689) — Risikoklassifikation und Transparenzpflichten.
- DSGVO — DPIA, TOMs, AVV.
- NIS2 — Risikomanagement- und Meldepflichten.

**Hinweis:** Normtexte sind kostenpflichtig und nicht im Repository enthalten. Die Zertifizierungsstelle prüft die tatsächliche Umsetzung, nicht die Existenz dieses Plans.

---

> **Naming note (2026-12-30):** Repository renamed to `andreasnahrgang/ai-browser-protect`; product
> formerly Privacy Guardrail Enterprise is now ai browser protect. Historical plan text is kept
> unchanged.
