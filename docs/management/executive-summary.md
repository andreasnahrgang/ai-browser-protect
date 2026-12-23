<!-- doc-face: internal -->
<!-- Intern: nicht Teil der kuratierten öffentlichen Repo-Veröffentlichung. -->
# Privacy Guardrail: Executive Summary für die Geschäftsführung

| Feld | Wert |
|---|---|
| Stand | 17. Dezember 2026 (Management-Reporting ergänzt; übrige Angaben: Release-Stand 13.12.2026) |
| Produktversion | 0.6.0 (Public Beta) |
| Grundlage | Release-Stand v0.6.0; Produktfamilie mit gemeinsamem Erkennungskern per ADR 0017 (10.12.2026); Gateway-Variante V4 als Spike umgesetzt, G0/G1 per Eigentümerdeklaration erfüllt (ADR 0019; Evidenz: `docs/status/gateway-evidence-ledger.md`); Projekt-Board mit 187 Arbeitspaketen, 78 erledigt, 12 bereit |
| Verfasser | Principal Reviewer (Entwicklungsbegleitung) |
| Zielgruppe | Geschäftsführung; nicht-technisch |

## Kurzfassung

Privacy Guardrail ist eine Produktfamilie mit gemeinsamem Erkennungskern; die Leitvariante
ist die Browser-Erweiterung (V1, Public Beta). Sie verhindert, dass Beschäftigte
unbeabsichtigt personenbezogene Daten und Betriebsgeheimnisse in KI-Chats einfügen: Die
Software prüft den Text lokal im Browser, bevor er bei ChatGPT, Claude oder Gemini landet,
schlägt geschützte Ersatzschreibweisen vor und protokolliert Vorfälle nachvollziehbar. Der Grundmechanismus funktioniert und ist mit
1.648 automatisierten Tests abgesichert. Der Enterprise-Ausbau hat in diesem Jahr die
Firmensteuerung über Richtlinien, signierte Firmenregeln, den Rollout über Microsoft Intune
und die Weiterleitung von Prüfprotokollen an Security-Systeme erreicht; die
Windows-Verteilung ist seit dem 4. Dezember vollständig und maschinell bewiesen (still
installierbares MSI-Paket für SCCM- und GPO-Umgebungen, Offline-Bündel für luftgetrennte
Netze, Rückroll-Runbook mit getesteter Ein-Stunden-Vorgabe). Bis zum Markseintritt fehlen
fünf geordnete Schritte: das Rechtspaket, der externe Sicherheitstest, die
ISO-27001-Vorbereitung, das Lizenzmodell und ein Pilotkunde. Die ersten Käufer sind
Organisationen, deren KI-Nutzung ein hohes Datenschutz-Risiko trägt: regulierte Branchen,
Beratungen mit Mandanten- und Kundendaten, Forschungseinrichtungen. Die Installation startet
unter Windows; macOS- und Linux-Installation sind bewusst zurückgestellt, mit dokumentierten
Gefahren und Reaktivierungs-Triggern.

Als vierte Variante (V4) ist das AI-Gateway-Plugin als Spike umgesetzt, ohne
Release-Zusage. Ein selbst betriebener Detektionsdienst im Tenant-Netz läuft mit
echter NER-Erkennung, hält das 300-ms-Latenzziel (p95 ≈ 148 ms) und ist mit LiteLLM in drei
getesteten Versionen gegen ein Mock-Upstream verifiziert; das Bifrost-Go-Plugin ist als
dünner Shim umgesetzt. G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019),
die Nachweise sind vertraulich und liegen beim Eigentümer; die NER-Qualität ist noch begrenzt.

## 1. Entwicklung von der Erweiterung bis heute

Die Entwicklung begann als offene Browser-Erweiterung für den privaten Schutz: Wer einen
Text in einen KI-Chat einfügen wollte, bekam vor dem Senden eine lokale Prüfung auf
personenbezogene Daten, einen Überarbeitungsbildschirm mit Vorschlägen und typisierte
Platzhalter wie `[PERSON_1]` anstelle der echten Namen. Ein optionaler Tresor sorgte dafür,
dass derselbe Name in jeder Sitzung durch denselben Platzhalter ersetzt wird.

Der Enterprise-Ausbau in diesem Jahr hat daraus ein steuerbares Firmenwerkzeug gemacht.
Die wichtigsten Etappen in ihrer Reihenfolge:

- Wahrheitsbereinigung als Fundament. Überzogene frühere Marketingaussagen wurden entfernt
  und durch eine belegte Aussagenmatrix ersetzt, die der Build automatisch erzwingt: Jede
  öffentliche Behauptung muss auf Code, einen Test oder ein verfolgtes Arbeitspaket zeigen,
  sonst scheitert der Build. Diese Disziplin gilt bis heute.
- Zentrale Steuerung. Firmenrichtlinien, die das Browser-Management vorgibt, überschreiben
  lokale Einstellungen, sperren kritische Felder und erlauben drei Betriebsarten vom
  reinen Beraten bis zum harten Blockieren.
- Eigene Erkennungsregeln. Unternehmen definieren eigene Muster wie Kunden- oder
  Projektnummern. Diese Regeln werden kryptografisch signiert, über Microsoft Intune
  ausgerollt und vom System vor Anwendung geprüft; ein fehlgeschlagener Rollout lässt sich
  auf den vorherigen Stand zurückdrehen. Ein Vier-Augen-Prozess trennt Verfassen, Prüfen
  und Freigeben.
- Nachvollziehbarkeit. Jede Schutzhandlung landet in einem lokalen Prüfprotokoll als
  prüfsummenverkettete Aufzeichnung, ohne dass je ein Chat-Inhalt oder echter Datensatz
  mitgeschrieben wird. Solche Protokolle lassen sich automatisiert auf Manipulation prüfen
  und seit Kurzem auf Wunsch an Security-Systeme (SIEM) des Unternehmens weiterleiten.
- Schutz des Speichers. Der Tresor ist mit AES-256-GCM verschlüsselt, sein Schlüssel
  optional im Betriebssystem-Schlüsselbund verwahrt. Ein Nothebel kann den Schutz im
  Fehlerfall abschalten, ohne Daten zu gefährden.
- Verteilung und Qualität (Anfang Dezember). Neben dem Intune-Weg gibt es ein still
  installierbares MSI-Paket für SCCM- und GPO-Umgebungen, ein Offline-Bündel für
  luftgetrennte Netze, eine Vorab-Prüfung des Regelwerks durch den Host selbst, ein
  gestufter Rollout-Plan mit Rückroll-Runbook, dessen Ein-Stunden-Vorgabe maschinell
  getestet wird, sowie ein Betriebsrat-Briefing für die Einführung. Die Freigabekette
  prüft automatisiert Code-Qualität und die Komponentenliste jedes Releases.

Seit dem 10. Dezember 2026 ist die Produktfamilie ausdrücklich festgelegt (ADR 0017): Die
Browser-Erweiterung bleibt Leitvariante (V1); MCP-Server mit Claude-Hook (V2),
VS-Code-Erweiterung (V3) und AI-Gateway-Plugin (V4) sind Varianten mit eigenem Adapter,
eigener Zielgruppe und eigenen Claims. Keine Variante definiert die Architektur;
familienweite Fähigkeiten werden zuerst im gemeinsamen Kern aus Erkennungs-Engine,
Engine-Vertrag, Guard-Kette und Policy-Schema entschieden. Für V4 gilt der Claim
„self-hosted/tenant-local“; „device-local“ bleibt der Leitvariante V1 vorbehalten.

Der Qualitätsstand ist messbar (Stand 2026-12-12; Autoritätsquelle docs/status/metrics.json): 1.539 Anwendungs- und Oberflächentests plus 167 Tests des
signierten Unternehmens-Bausteins laufen ohne Fehler, ergänzt durch Rust-Tests in der
Cloud-Pipeline. Der Testbericht wird maschinell erzeugt und darf nicht von Hand
geschrieben werden. Release-Pakete sind kryptografisch signiert und mit einer
Komponentenliste (SBOM, siehe Abschnitt 7) versehen.

Ehrliche Grenzen, die wir aktiv kommunizieren: Das Produkt ist eine Beta, kein
Zertifizierungsprodukt, und hält heute keine Zertifizierung. Vollständig geprüft und aktiv
sind das Einfügen (Paste, text/plain) und Text-Drag&Drop; strukturierte Tabellen im
Paste-Pfad sind aktiv, kein Feature-Flag (auditiert 2026-12-22: `paste-interceptor.ts:238-253`;
7 Suiten/95 Tests grün; `check-structured-tables` exit 0; siehe `docs/status/capability-matrix.md`).
Nicht abgedeckt sind Datei-/Bild-Drag&Drop sowie strukturierte Tabellen im Drag&Drop-Pfad;
das Eintippen von Text wird nur über die optionale Typing-Review abgedeckt (standardmäßig
aus; ADR 0020).
Die Enterprise-Installation läuft heute nur unter Windows (Stufe 1); die Browser-Erweiterung
selbst ist plattformneutral.

## 2. Offene Schritte bis zum Markteintritt

Das Projekt-Board führt 187 Arbeitspakete; 78 sind erledigt, 109 offen, davon 12 in
unmittelbarer Angriffsreife. Die Reihenfolge für den Markteintritt ist entschieden:

| Nr. | Schritt | Warum er vorn steht | Status |
|---|---|---|---|
| 1 | Verteilung abschließen: Release-Artefakte signieren (Schlüsselinrichtung), manueller Rauchtest der markengeführten Browserpakete | Die Verteilungswege selbst sind fertig: Intune, MSI für SCCM/GPO, Offline-Bündel, Rollout-Ringe mit getestetem Rückweg | Wege am 4.12. maschinell bewiesen; Rest ist Schlüsselinrichtung und ein manueller Test |
| 2 | Rechtspaket: Auftragsverarbeitungsvertrag, Datenschutzmaßnahmen, Einstufung nach dem EU AI Act, Nutzungsbedingungen und Exportprüfung | Ohne Auftragsverarbeitungsvertrag ist kein Enterprise-Abschluss rechtlich möglich. Der Datenenschutz-Folgenabschätzungsentwurf liegt bereit und wartet auf die Behörden- bzw. Datenschutzbeauftragten-Freigabe | Entwürfe vorhanden, Freigabe offen |
| 3 | Externer Penetrationstest und Sicherheits-Whitepaper | Standard-Eintrittskarte jedes Sicherheitsreviews bei Enterprise-Kunden | zu beauftragen |
| 4 | ISO 27001 Vorbereitung (Stufe 1): Geltungsbereich, Risikoregister, Erklärung zur Anwendbarkeit, Richtlinienset | In rund der Hälfte der Ausschreibungen ist ein undokumentiertes Informationssecurity-Managementsystem ein Ausschlusskriterium | Arbeitspakete liegen bereit |
| 5 | Lizenz- und Preismodell, Supportstufen | Ohne Preismodell gibt es kein Angebot | offen |
| 6 | Pilotkunde aus der Zielgruppe | Erst der Pilot validiert, welche Ausbaustufen Kunden wirklich bezahlen | nach Schritt 2 bis 3 |

Zeitskizze: Die Entwicklung ist bis auf die Schlüsselinrichtung fertig; bis zur Pilotreife
bestimmen jetzt externe Vorlaufzeiten den Takt — Rechtspaket, Penetrationstest-Beauftragung
und ISO-Vorbereitung lassen sich parallel in etwa sechs bis acht Wochen bis zur
Pilotreife bringen; die ISO-Zertifizierung selbst dauert danach mit externem Auditor
üblicherweise mehrere Monate. Die Produktdokumentation für Administratoren und Betrieb
wird parallel ausgebaut, damit sie zum Pilotstart steht.

Für die Gateway-Variante (V4) gelten G0 und G1 per Eigentümerdeklaration als erfüllt
(ADR 0019); die Nachweise sind vertraulich und liegen beim Eigentümer. Für den
ersten Pilot sind vier Entscheidungen getroffen (D1–D4): LiteLLM zuerst, De-Anonymisierung
freigegeben (D2 von „Nein" auf „Ja" geändert, ADR 0019), kundengebetriebener Dienst (PGE
liefert Helm und Support), Deutsch und Englisch mit IBAN, Personalausweis und Steuer-ID; NER
wird gemessen, ist aber kein Gate. Der Server-Vault mit Round-Trip und SSE-Restore ist
in-memory umgesetzt (AES-256-GCM, per-Tenant-HKDF, TTL); externes KMS und die
Adapter-Verdrahtung sind offen. G3 (Recht: DPIA, AVV, Betriebsrat) bleibt Release-Kriterium.
Der Gateway-Markteintritt ist damit nicht Teil der sechs Schritte oben und hat keine
Release-Zusage.

## 3. Wie das fertige Produkt funktionieren wird

Aus Sicht einer Beschäftigten in der Leitvariante V1: Sie fügt einen Text in den Chat ein. Die Software prüft ihn
lokal im Browser auf personenbezogene Daten und Firmenmuster, zeigt eine Übersicht der
Funde mit Vorschlägen, ersetzt auf Bestätigung die echten Werte durch Platzhalter und fügt
die bereinigte Fassung ein. Die KI-Antwort wird im Browser umgekehrt und die Platzhalter
wieder mit echten Werten versehen, wenn die Beschäftigte das wünscht. Bei
hochkritischen Funden verlangt der Modus das bewusste Bestätigen; im härtesten Modus wird
das Einfügen des unveränderten Originals gemäß Firmenrichtlinie verweigert. Es verlässt
zu keinem Zeitpunkt ein Chat-Inhalt oder ein erkannter Datensatz das Gerät. Für die
Gateway-Variante (V4) gilt stattdessen: Der Dienst läuft im Tenant-Netz; der Claim ist
tenant-lokal/self-hosted, nicht geräte-lokal.

Aus Sicht der Verwaltung: Die Firma definiert ihre Schutzziele als Richtlinie und ihre
eigenen Muster als signiertes Regelwerk. Ein Administrator prüft und veröffentlicht es,
eine zweite Person gibt frei. Der Rollout läuft über Microsoft Intune an alle Rechner;
ein nicht erreichbarer Rechner behält seine letzte gültige Regel sieben Tage (168 Stunden) offline.
Die Verwaltung sieht pro Gerät einen gekürzten Gerätestatus (Version, letzter Abgleich,
Fehlerzähler) und kann die Prüfprotokolle an das zentrale Sicherheitssystem weiterleiten
lassen. Im späteren Ausbau kommen ein grafisches Verwaltungsbrett und ein
Vorfallmeldeprozess hinzu (Abschnitt 5).

## 4. Für welche Kunden das Produkt geeignet ist

Das Kaufkriterium ist das Datenschutz-Risiko, nicht das Betriebssystem. Wer Beschäftigte
hat, die KI-Chats nutzen, und dabei personenbezogene Daten, Betriebsgeheimnisse oder
Fremddaten bewegt, braucht diese Kontrolle — unabhängig von der IT-Landschaft:

- Regulierte Branchen mit besonderem Datenschutzdruck: Banken und Versicherungen,
  Gesundheitswesen, öffentliche Verwaltung. Sie brauchen das prüfsummenverkettete
  Protokoll, die Offline-Installation und den Nachweis der Verarbeitungskontrolle.
- Beratungen, Kanzleien und Agenturen, die mit Mandanten- und Kundendaten arbeiten und
  haftungsseitig kein Datenabflussrisiko eingehen dürfen.
- Forschungseinrichtungen, die personenbezogene Studiendaten und schutzbedürftige
  Projektdaten von KI-Diensten fernhalten müssen.
- Mittelständische und große Organisationen ab rund 200 Beschäftigten, deren Belegschaft
  KI-Chats im Arbeitsalltag nutzt.

Zur Installation: Die erste Ausbaustufe installiert unter Windows — Intune für
Microsoft-geführte Umgebungen, ein MSI-Paket für SCCM- und GPO-Verteilung, ein
Offline-Bündel für luftgetrennte Netze. Die Browser-Erweiterung selbst ist
plattformneutral. Organisationen mit gemischten Flotten (Entwicklung, Produkt,
Führungsebene auf macOS, Linux-Arbeitsplätze in Forschung, Trading und
Automobil-Ingenieurwesen) schließen mit der zweiten Installationsstufe an; sie ist
dokumentiert zurückgestellt, mit benannten Reaktivierungs-Triggern.

Für die Gateway-Variante (V4) sind die Käufer Gateway- und Plattform-Operatoren in
Unternehmen, die LLM-Traffic zentral über ein selbst betriebenes Gateway routen. Sie
brauchen die Prüfung im eigenen Tenant-Netz, nicht auf dem Endgerät; die Koexistenz von V1
und V4 bleibt die Standard-Empfehlung, weil kein Kanal alle Leak-Pfade abdeckt.

## 5. Geplante Weiterentwicklungen, ihre Begründung und Zielkunden

| Ausbaustufe | Was sie bringt | Warum sie geplant ist | Adressierte Kunden |
|---|---|---|---|
| Strukturierte Inhalte: zuerst Excel-Zellen, dann Word-Absätze | Zellgenaue Prüfung von Tabellen statt Fließtext-Analyse | Enterprise-Beschäftigte fügen häufig Tabellen in Chats ein; Zellgrenzen machen die Erkennung präziser und reduzieren Fehlalarme. Der Stufenplan mit prüfbaren Exit-Kriterien je Schritt liegt vor; der Datei-Interceptor (Stufe C-2) ist als bewusster Produkt-Pivot außen vor | praktisch alle Enterprise-Nutzer; besonders Daten- und Controlling-Teams |
| Berichtswesen und Flotten-Blick | Grafische Auswertung der Prüfprotokolle und ein Dashboard für den Gerätestatus | Sicherheits- und Datenschutzteams wollen Muster erkennen, nicht Rohprotokolle lesen | Security Operations, Datenschutzbeauftragte |
| Vorfall-Meldeprozess | Vom Protokolleintrag zum gemeldeten und bearbeiteten Vorfall | Der ISO-Betrieb verlangt einen erprobten Vorfallprozess | regulierte Kunden, Behörden, Banken |
| Anbindung an zentrale Sicherheitssysteme (Sentinel, Splunk, QRadar) und Identitätsverzeichnisse (Entra ID, Okta) | Vordefinierte Einspeisung statt individueller Webhook-Konfiguration | Konzerne kaufen Anschlüsse, keine Bausätze | Konzerne mit Security-Center |
| macOS- und Linux-Installation | Gleiche Firmensteuerung auf allen Plattformen | Zurückgestellt am 3.12.2026, damit der Windows-Einstieg nicht gebremst wird; Reaktivierung bei erstem Kundengespräch mit mehr als rund 20 Apple-Geräten, bei Audit-Anforderungen oder beim ersten Linux-Kunden. Der zugrunde liegende Baustein ist plattformneutral und bleibt gepflegt | gemischte Flotten, Linux-Arbeitsplätze |
| ISO 42001 (Managementsystem für KI) | Zertifizierbarer KI-Governance-Rahmen | Kombiniert mit ISO 27001 zur Glaubwürdigkeitsfrage in öffentlichen Ausschreibungen | öffentliche Hand, AI-governance-getriebene Kunden |
| Mehrsprachige Oberfläche und Barrierefreiheit (WCAG 2.2 AA) | Deutsch und Englisch, geprüfte Bedienbarkeit | Voraussetzung für internationale Kunden und öffentliche Ausschreibungen | internationale Kunden, öffentliche Hand |
| AI-Gateway-Plugin (V4): Detektionsdienst und Gateway-Adapter | PII-Prüfung zentral vor dem LLM-Gateway; metadatenbasierte Antworten, Logging ohne Textinhalte | Viele Kunden routen LLM-Traffic bereits über ein Gateway; ein zentraler Dienst erreicht Pfade, die der Browser nicht sieht. Als Spike umgesetzt, keine Release-Zusage; G0/G1 per Eigentümerdeklaration erfüllt (ADR 0019) | Gateway-/Plattform-Operatoren, regulierte Unternehmen mit eigenem Gateway |

Die Produktfamilie umfasst heute vier Varianten (Stand 2026-12-13): V1 Browser-Erweiterung (Public Beta, Leitvariante, assistiv, geräte-lokal, Paste-only), V2 MCP-Server mit Claude-Hook, V3 VS-Code-Erweiterung und V4 AI-Gateway-Plugin. V2 und V3 sind weitere Auslieferungsformen auf derselben Engine; für beide liegen Pilot-Zusagen vor (Belege vertraulich beim Eigentümer), die Kill-Kalender sind per ADR 0016 aufgehoben, die Editor-E2E-Prüfung steht noch aus. V4 ist als Spike umgesetzt, ohne Release-Zusage: Der Node-Detektionsdienst in `gateway-service/` nutzt dieselbe WASM-Engine, liefert nur Metadaten und loggt keine Textinhalte; echte NER läuft über Transformers.js mit dem BardsAI-Modell auf CPU. Gemessene Latenz: p95 ≈ 148 ms, 1 KiB max 156 ms (300-ms-Ziel). Die NER-Qualität auf OpenPII liegt bei F1 49,9 %; der Korpus labelt PERSON, PHONE und ORGANIZATION nicht, daher sind deren 0-%-Zeilen ein Typraum-Mismatch, keine gemessenen Fehlschläge. Ein LiteLLM-Adapter-Spike ist gegen ein Mock-Upstream für die Versionen 1.112.4, 1.113.0 und 1.113.2 verifiziert; darüber hinaus gibt es keine Kompatibilitätsaussage. Die Presidio-Fassade ist nur für die dokumentierte Oberfläche zugesagt; ein Live-Abgleich auf drei Texten zeigte identische Offsets und Antwortform, Presidio liefert zusätzlich überlappende Funde. G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019), die Nachweise sind vertraulich beim Eigentümer; die nächtliche Gateway-Messung ist konfiguriert, aber noch nicht auf GitHub gelaufen.

Ergänzend zu den Auslieferungsvarianten V2 und V3 (aus dem englischen Spiegel): Der MCP-Server (Stufe A1, laufend) registriert die vier Tools `scan_text`, `scan_files`, `redact` und `policy_check` per Konfiguration für CLI-Coding-Agenten wie Claude Code, Codex und Cursor; die Policy wird fail-closed aus einer Umgebungsvariable gelesen, 13 von 13 automatisierten Tests bestehen. Die VS-Code-Erweiterung v0.1.0 (Stufen B0–B2 umgesetzt) prüft Dateien lokal beim Öffnen und Speichern, zeigt Funde im Problems-Panel mit Ein-Klick-Quickfix auf typisierte Platzhalter, registriert dieselben Tools für GitHub Copilot und ergänzt optionale, zustimmungsbasierte Gates (ein Copilot-Hook, der das Weitergeben hochschwerer Funde an ein Tool verweigert, ein Pre-Commit-Installer, CI-Templates); 39 von 39 automatisierten Tests bestehen und das VSIX-Paket ist gebaut, während die Feldvalidierung in echten Editoren und Agenten offen bleibt und die Marketplace-Veröffentlichung auf Eigentümer-Schritte zu Konto und Namensgebung wartet.

### KI Blocker (intern: AI Site Shield) – neues Produkt (Stand 16.12.2026)

KI Blocker ist kein ADR-0017-Variant, sondern ein eigenes Produkt. Der KI Blocker ist eine signierte Sperrliste für KI-Sammelverzeichnisse und KI-Wrapper, die per Browser-Erweiterung (und optional über das Gateway) blockieren oder warnen kann. Gesperrt wird nach Fähigkeit (Chat, Upload, Generieren, Wrapper), nicht pauschal nach dem Etikett „KI-Tool“; reine Verzeichnis-Listen bleiben nutzbar. Risikostufen 0–2 steuern die Durchsetzung; Kunden können über die Managed Policy Ausnahmen mit Ablaufzeit setzen. Das Konzept rechnet mit mehr als 10.000 gelisteten KI-Seiten und Wrappern hinter 25 Sammelverzeichnissen – eine Annahme der Erhebung, keine geprüfte Zahl. Die Startliste ist im Seed-Katalog mit 35 Einträgen angelegt (20 aktive Verzeichnisse/Aggregatoren, 15 Kandidaten).

**Status:** P0/P1-Fundament → Pilot → kein GA. Umgesetzt sind Registrierungs-/Manifest-Validierung, Fähigkeits-Fingerprint und Risikostufen, Policy-Normalisierung, die reine Regel-Generierung, Canary-/Rollout-Logik, Seed-Katalog, JSON-Schema und der Managed-Policy-Namespace `aiSiteShield`. Nicht umgesetzt sind die Durchsetzung im Browser (Permission, Interstitial), der Sync-Zeitplan, der Crawler-/Registry-Dienst und der Manifest-Transport. Nächste Schritte: Extension-Verdrahtung in vier kleinen PRs, Registry-Dienst mit Postgres, signierter Manifest-Transport, Canary 1/10/100, Rollback mit 30-Minuten-Ziel und Vier-Augen-Prinzip. Das produktseitige P0-Design (ADR 0025) ist offen, geführt in `docs/management/development-plans-open-limits.md` §6.

### Anonymisiertes Management-Reporting (Stand 17.12.2026)

Das „Anonymisierte Management-Reporting“ liefert Management-Kennzahlen der Produktfamilie – ausschließlich als Aggregate: verrauscht (Laplace), in Stufen gebündelt (Bucketing) und mit Unterdrückung kleiner Gruppen (k-Suppression), ohne Inhalte, ohne Geräte-IDs. Die k-Schwelle liegt standardmäßig bei 20 (harte Untergrenze 5); ε beträgt 0,1 je Metrik, das Budget wird je Metrik einmal pro Bericht berechnet. Aggregate werden 13 Monate aufbewahrt, Rohbeiträge gar nicht. Umgesetzt in `src/shared/reporting/`: Metrik-Katalog mit 10 Metriken (`installations_active`, `activation_rate`, `protected_values`, `company_rule_effectiveness`, `false_positive_rate`, `policy_enforcement`, `ai_blocker_effect`, `latency_reliability`, `retention`, `audit_integrity` über die Varianten browser, mcp, vscode, gateway, ai-blocker), Datenschutzmechanik (Laplace, Bucketing, k-Suppression, ε-Komposition), Unterdrückung mit Carry-Forward über Berichtsperioden, sichere Aggregation über additive Secret Shares sowie Berichtsaufbau und -darstellung (`buildManagementReport`, `renderManagementReport`); Schema `schemas/management-report.schema.json`.

**Ehrlicher Status:** Die Engine ist fertig und testbar – 23 Tests in 4 Suiten (privacy 6, management-report 8, suppression 4, secure-aggregation 5), Gesamtsuite 2283 Tests grün, Typprüfung sauber. Das Dashboard (`docs/management/management-reporting-dashboard.html`) ist bisher ein Mockup mit festen Karten je Metrik, Filtern erst oberhalb der k-Schwelle, „<k“ für unterdrückte Zellen, keinem Drill-down und keinem Export kleiner Zellen sowie sichtbarem ε-Budget und Stand-Datum. Noch offen: die echte Telemetrie-Erfassung in den Produkten, der Aggregations-Server, die Verwaltungs-UI in der Konsole und die DPIA/Betriebsvereinbarung. Ein Markttermin besteht nicht; die Metrik-Spezifikation liegt in `docs/management/management-reporting-katalog.md`, die Partner-Testanleitung in `docs/release/management-reporting-partner-test-guide.md`.

## 6. Dokumentation und Sicherheitsmaßnahmen für ISO-Zertifizierungen, EU AI Act und kommende Pflichten

Diese Sektion beschreibt, welche Beleg- und Schutzstruktur bereits verankert ist und
welche auf dem Weg ist. Sie ist bewusst strenger gefasst als übliches Marketing: Genau
diese Nachvollziehbarkeit ist das Verkaufsargument gegenüber Auditoren und
Datenschutzbeauftragten.

Bereits verankert:

- Belegte Aussagen. Eine zentrale Aussagenmatrix verknüpft jede öffentliche Behauptung mit
  Code, Test oder Arbeitspaket; der Build scheitert, wenn eine Aussage ohne Beleg dasteht
  oder eine tote Verweisung existiert. Übertreibende Formulierungen sind gesperrt. Eine
  zweite Matrix übersetzt die belegten Aussagen in marktfähige Formulierungen für den
  DACH-B2B-Bereich; unveröffentlichte Fähigkeiten sind dort ausdrücklich als unveröffentlicht
  markiert.
- Dokumentenordnung. Jedes Dokument deklariert in seiner ersten Zeile seinen
  Verwendungszweck (intern, belegend oder öffentlich); ein automatischer Prüfschritt
  verhindert, dass interne Arbeitspapiere in öffentliche Kommunikationspfade geraten.
- Betriebsrat-Briefing. Die mitbestimmungsrelevanten Punkte (lokales Prüfprotokoll,
  Rückhaltedauern, optionale zentrale Weiterleitung, Sperrmodi) sind offen benannt und mit
  Empfehlungen für eine Betriebsvereinbarung dokumentiert.
- Bedrohungsmodell und Datenschutz-Folgenabschätzung. Ein aktuelles Bedrohungsmodell und
  ein Folgeabschätzungsentwurf existieren; das Prüfpaket für den
  Datenschutzbeauftragten liegt bereit, dessen rechtliche Freigabe ist offen und als
  vorrangiger äußerer Schritt eingetragen.
- Prüfprotokoll mit Manipulationsschutz. Aufzeichnungen enthalten nur Metadaten (Zeit,
  Aktion, Ergebnis), werden als Prüfsummenkette geführt und lassen sich automatisch
  verifizieren.
- Automatisierte Datenschutzgrenze. Ein Prüfschritt erzwingt, dass keine Erkennungs-,
  Protokoll- oder Telemetriefunktion Inhalte nach außen sendet. Ein Verstoß scheitert
  den Build.
- Signierte Freigaben. Jedes Release-Paket trägt eine Herkunftsunterschrift und eine
  Komponentenliste; die Rechtsdateien (Lizenz, Hinweise, Nutzungsbedingungen,
  Drittanbieter-Vermerke) werden vom Paketierungsschritt erzwungen.
- Nachvollziehbare Testberichte. Der Testbericht wird maschinell erzeugt; ein von Hand
  beautenchneter Bericht ist ausgeschlossen und wäre vom Build erkannt worden.

Auf dem Weg:

- ISO 27001 in Stufe 1 (Geltungsbereich, Risikomethodik und -register, Erklärung zur
  Anwendbarkeit, Richtlinienset, technische Maßnahmen) mit anschließendem internem Audit,
  Management-Review und Zertifizierungsaudit. Das Produkt hält heute keine
  Zertifizierung; die Vorbereitungsdokumente sind als Ready-Arbeitspakete hinterlegt.
- EU AI Act: schriftliche Einstufung des Produkts und der Kundeneinsätze mit den
  Transparenzpflichten; das Produkt unterstützt Kunden zudem bei der beherrschbaren
  Nutzung fremder KI-Dienste und wird so Teil deren KI-Governance.
- Gateway-Variante (V4): Evidenz-Ledger, NER-Qualitätsbericht und Design-Partner-Kit
  liegen vor; Kompatibilitätsaussagen gelten nur für die dokumentierte
  Presidio-Oberfläche bzw. die getesteten LiteLLM-Versionen. G0 und G1 sind per
  Eigentümerdeklaration erfüllt (ADR 0019), G3 (Recht) bleibt Release-Kriterium; eine
  Release-Zusage besteht nicht.
- NIS2 und BSI-Grundschutz: Zuordnung der bestehenden Maßnahmen zu den
  Lieferketten- und Risikodokumentationspflichten, die unsere Kunden dort nachweisen müssen.
- DSGVO: Fertigstellung der Folgenabschätzung, der technischen und organisatorischen
  Maßnahmen und des Auftragsverarbeitungsvertrags; Löschfristen und
  Betroffenenauskunft sind als Arbeitspakete in der Krypto- und Datenschutz-Etappe
  hinterlegt.
- EU Cyber Resilience Act: Er ist der Grund, warum wir die Komponentenliste (SBOM) bereits
  heute freiwillig und signiert führen; er macht solche Listen für Softwareprodukte ab
  seiner Anwendungsphase zur Pflicht. Wir erfüllen die Kernanforderung vorab.

## 7. Was ein SBOM ist und warum wir ihn führen

SBOM steht für Software Bill of Materials, auf Deutsch Komponentenliste des Produkts. Sie
enumeriert jede in der Software enthaltene Baugruppe mit Name, Version und Lizenz, so
wie eine Zutatenliste jedes enthaltene Element eines Lebensmittels nennt. Moderne Software
besteht zu einem großen Teil aus zugekauften Bausteinen; die Liste macht diese sichtbar.

Drei Gründe, warum sie für ein Enterprise-Produkt unerlässlich ist:

1. Reaktion auf Schwachstellen. Wird in einer weitverbreiteten Baugruppe eine
   Sicherheitslücke gemeldet, beantwortet die Komponentenliste die Frage "sind wir
   betroffen, und wo?" in Minuten statt in Tagen einer manuellen Suche. Für Kunden mit
   Meldungsfristen ist das der Unterschied zwischen rechtzeitig und zu spät.
2. Beschaffung und Ausschreibungen. Sicherheitsteams und Beschaffer von Unternehmen
   verlangen die Liste als Standardeinreichung; das Fehlen ist ein Ausschlusskriterium.
3. Gesetzliche Pflicht. Der EU Cyber Resilience Act verlangt für Produkte mit digitalen
   Elementen die Pflege und Bereitstellung einer Komponentenliste. Wer sie später
   rückwirkend rekonstruiert, zahlt doppelt.

Unsere Umsetzung: Die Liste wird bei jedem Release automatisch aus den tatsächlichen
Abhängigkeiten erzeugt (Format CycloneDX, anerkannter Industriestandard), deckt alle drei
Techniksäulen ab (Browser-Komponenten, die Erkennungs-Engine in Rust, der
Unternehmens-Baustein in Go), wird kryptografisch unterschrieben und mit dem Release
veröffentlicht. Kundenseitig ist dokumentiert, wie die Unterschrift geprüft wird. Ein
lokal erzeugter Auszug dient der schnellen internen Ansicht; verbindlich ist das
signierte Release-Artefakt.

## Annex A: Komponentenliste (SBOM), Auszug vom 3. Dezember 2026

Erzeugt gegen den Stand der Version 0.6.0. Der Auszug umfasst die Browser-Komponenten;
das verbindliche Release-Artefakt (`sbom.cyclonedx.json`, Format CycloneDX 1.5) deckt
zusätzlich die Rust- und Go-Baugruppen ab und ist signiert.

Zusammensetzung der Browser-Komponenten:

| Kennzahl | Wert |
|---|---|
| Baugruppen | 68 |
| Lizenzen | MIT 22 · Apache-2.0 16 · BSD-3-Clause 13 · LGPL-3.0-or-later 10 · ISC 2 · offen 5 |

Wichtige enthaltene Bausteine (Auszug): Laufzeitumgebung für die lokale
Erkennung (`@huggingface/transformers` 4.2.0, Apache-2.0), Ausführungs-Backend für das
Erkennungsmodell (`onnxruntime-web`, MIT), Tokenisierung (`@huggingface/tokenizers`,
Apache-2.0), Serialisierungshilfen (Apache-2.0, BSD-3-Clause, 0BSD).

Zwei Anmerkungen mit Handlungsbedarf:

- Die zehn LGPL-komponierten Baugruppen stammen aus der Bildverarbeitungsbibliothek der
  Build-Kette. Das geplante Rechtspaket (Abschnitt 2, Schritt 2) enthält den
  Lizenz-Review; bis dahin wird keine Lizenzaussage nach außen gemacht.
- Fünf Baugruppen tragen noch keine eindeutige Lizenzangabe und werden im gleichen
  Review geklärt.

Die vollständige rechtliche Aufstellung der Drittanbieter inklusive Modelle, Schriften
und Logos liegt als `THIRD_PARTY_NOTICES.md` in jedem Release-Paket; der
Paketierungsschritt bricht ab, wenn sie fehlt. Die Prüfungsanleitung für die
signierte Komponentenliste steht unter `docs/release/verifying-artifacts.md`.
