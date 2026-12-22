<!-- doc-face: external -->
<!-- Wird an Vertriebspartner (IT-Systemhäuser, MSP, ISP) weitergegeben; ohne Repository-Zugang lesbar. -->
# Privacy Guardrail Enterprise — Überblick für Vertriebspartner

## Company Secrets – zentrale Enterprise-Funktion

Company Secrets macht Privacy Guardrail zentral verwaltbar: signierte Firmenregeln (Ed25519), Ausrollung über Intune, MSI oder Offline-Bundle, Vier-Augen-Freigabe, Schlüsselrotation, Rollback, Kill-Switch und metadata-only Audit mit optionalem SIEM-Versand. Damit lassen sich Datenschutzregeln unternehmensweit einheitlich ausrollen und Änderungen nachvollziehen.

Die Company-Secrets-Baseline ist auswählbar: `none`, `core10` (Standard) oder
`extended20`. Sie filtert nur generische Konzeptregeln mit dem Präfix `cs-`;
Kunden- und Identifier-Regeln bleiben aktiv. Die 20 Konzeptregeln liegen als
Inline-Beispiele vor; ein signierter Konzept-Pack ist noch nicht verfügbar.

Stand: Dezember 2026 · Produktversion 0.6.0 (Public Beta) · Für IT-Systemhäuser, Managed Service Provider und ISPs, die Privacy Guardrail Enterprise an Unternehmenskunden weiterverkaufen.

## 1. Das Produkt in einem Absatz

Privacy Guardrail Enterprise ist eine Produktfamilie mit gemeinsamem Erkennungskern; die Leitvariante V1 ist die Browser-Erweiterung. Sie prüft Text, den Mitarbeitende in einen KI-Chat einfügen wollen, lokal im Browser auf personenbezogene Daten (z. B. E-Mail-Adressen, IBANs, Namen, Adressen) und auf firmenspezifische Kennungen (Kunden-, Personal-, Projektnummern). Gefundene Werte erscheinen in einem Review-Overlay; auf Bestätigung werden sie durch typisierte Platzhalter (`[PERSON_1]`) oder realistische synthetische Werte ersetzt. Platzhalter in der Antwort des KI-Dienstes können im Browser rückübersetzt werden, sodass die echten Werte nie beim KI-Anbieter landen müssen. Alles läuft lokal: Inhalte verlassen das Gerät nicht, es gibt kein Hersteller-Backend, und das lokale Prüfprotokoll speichert nur Metadaten. Die Enterprise-Fassung ergänzt verwaltete Richtlinien (Managed Policy), signierte Firmen-Regelwerke und ein lokales Audit-Protokoll mit Hash-Kette. Weitere Varianten sind der MCP-Server mit Claude-Hook (V2), die VS-Code-Extension (V3) und das AI-Gateway-Plugin (V4, Spike, keine Release-Zusage); für V4 gilt tenant-local/self-hosted. Das neueste Produkt der Familie ist der **KI Blocker** (intern: AI Site Shield): Er soll KI-Verzeichnisse und KI-Wrapper blockieren oder warnen, damit Firmengeheimnisse und PII nicht an diese Oberflächen abfließen. Stand: P0/P1-Fundament, noch kein Pilot, kein GA – noch nicht für Kunden verfügbar.

Ehrliche Einordnung: Es ist ein Hilfsmittel (assistive tool) in der Public Beta, kein zertifiziertes Compliancesystem. Die Erkennung kann Fehler machen — deshalb bleibt Mitarbeitenden mit dem Review-Overlay immer die Letztentscheidung.

## 2. Technologischer Hintergrund (für technische Verkaufsgespräche)

| Baustein | Fakten |
|---|---|
| Erkennung | Lokal und deterministisch: Muster-Erkennung (RE2-Regeln) plus lokales NER-Modell, direkt im Browser; Zeitbudget ~50 ms pro Prüfung; kein Cloud-Dienst, kein LLM im Erkennungspfad |
| Architektur | Browser-Erweiterung für Chrome und Edge (Manifest V3); optionaler Native-Messaging-Host für signierte, validierte Firmen-Regelwerke und OS-Keystore-Anbindung |
| Privacy-Modell | Keine Inhalts-Telemetrie; optionaler Identitäts-Vault, verschlüsselt mit AES-256-GCM; Audit-Protokoll nur Metadaten (Zeit, Art, Anzahl) mit Hash-Kette; Richtlinien-optionales fail-closed Paste-Gate für nicht verifizierbare Ziele |
| Deployment | Windows 10/11: MSI (SCCM/GPO), Microsoft Intune, Offline-Bündel für getrennte Netze, Rollout-Ringe mit getestetem Rückweg |

Grenzen, die Sie kennen sollten, bevor Sie verkaufen (Stand heute): Nicht abgedeckt sind Datei-/Bild-Drag&Drop sowie strukturierte Tabellen im Drag&Drop-Pfad; Eintippen wird nur über die optionale Typing-Review abgedeckt (Standard: aus; ADR 0020). Vollständig geprüft und aktiv sind Einfügen (Paste, text/plain) und Text-Drag&Drop. Strukturierte Tabellen im Paste-Pfad sind aktiv, kein Feature-Flag (auditiert 2026-12-22: `paste-interceptor.ts:238-253`; 7 Suiten/95 Tests grün; `check-structured-tables` exit 0; siehe `docs/status/capability-matrix.md`). Der SIEM-Export der Enterprise-Fassung unterstützt mTLS im Native Messaging Host (implementiert und getestet, ADR 0021; auditiert 2026-12-22); die Verwaltung erfolgt über CLI, Richtlinien-Dateien und eine rudimentäre grafische Konsole (Login/Status; Ausbau W3 offen); die Oberfläche ist heute englischsprachig.

## 3. Weitere Einsatzformen und Produkte (Pilotphase/Entwicklung, Stand Dezember 2026)

Neben der Browser-Erweiterung gibt es weitere Einsatzformen. MCP-Server und
VS-Code-Extension laufen auf derselben lokalen Erkennungs-Engine wie die Erweiterung:
Inhalte verlassen das Gerät nicht, es gibt kein Hersteller-Backend, und alle Ausgaben
enthalten nur Metadaten (Art, Anzahl, Position), nie die gefundenen Werte selbst. Diese
beiden Formen werden über das Pilot-Bündel ausgeliefert.

**MCP-Server für CLI-Coding-Agenten.** Ein lokaler Server (Standard-Ein-/Ausgabe), den
Coding-Agenten wie Claude Code, Codex oder Cursor per Konfiguration einbinden. Er meldet
vier Werkzeuge — `scan_text`, `scan_files`, `redact` und `policy_check`; die Richtlinie
wird per Umgebungsvariable gesetzt und fail-closed gelesen. Die Registrierungsanleitung
wird mit dem Pilot-Bündel ausgeliefert.

**VS-Code-Extension (Version 0.1.0).** Prüft Dateien lokal beim Öffnen und Speichern,
zeigt Funde im Problems-Panel und ersetzt sie per Klick durch typisierte Platzhalter
(`[TYP_N]`); ein Befehl „Scan workspace" prüft den ganzen Arbeitsbereich. Für GitHub
Copilot werden dieselben Werkzeuge (Scannen, Redigieren, Richtlinien-Prüfung) gemeldet.
Optional und nur nach ausdrücklicher Zustimmung aktivierbar: ein Copilot-Hook, der die
Übergabe von Funden der Stufe „hoch" an ein Werkzeug ablehnt (Begründung nur mit
Metadaten); ein Pre-Commit-Check, der Commits mit Funden der Stufe „hoch" verweigert;
und CI-Vorlagen für GitHub Actions und GitLab. Die Veröffentlichung im Marketplace ist
geplant; Herstellerentscheidungen zu Konto und Namensgebung stehen noch aus.

Einordnung für Verkaufsgespräche: Die Browser-Erweiterung bleibt der Kern und deckt den
KI-Chat-Kanal ab; die beiden Pilotformen ergänzen sie für CLI-Coding-Agenten und die
IDE. Die Gates (Pre-Commit-Check, CI, Copilot-Hook) greifen nur, wo sie konfiguriert
wurden — die Werkzeuge selbst bleiben Hilfsmittel. Ehrlicher Status: beide Formen sind
automatisiert getestet, die Feldvalidierung mit Pilotkunden läuft.

Das AI-Gateway-Plugin (V4) ist eine weitere Variante, derzeit ohne Release-Zusage:
Ein Detektionsdienst im Tenant-Netz ist als Spike mit echter NER umgesetzt, dazu ein
Bifrost-Go-Plugin als dünner Adapter. G0 und G1 gelten per Eigentümerdeklaration als
erfüllt (ADR 0019), die Nachweise sind vertraulich beim Eigentümer. Kommunizieren Sie es
weiterhin ausschließlich als „geplant“.

**KI Blocker (neuestes Produkt, in Entwicklung).** Der KI Blocker (intern: AI Site Shield)
soll den Zugriff auf KI-Verzeichnisse und KI-Wrapper steuern: Verzeichnisse und Aggregatoren
eher warnen, Wrapper mit Upload- oder Generierungsfunktion blockieren. Grundlage ist ein
signiertes Registry-Manifest mit Fähigkeiten und Risikostufen; Kunden sollen über die
Managed Policy (Namespace `aiSiteShield`) Ausnahmen und Modi steuern können. Heute ist das
P0/P1-Fundament umgesetzt (Registry-Validierung, Fähigkeits-/Risikoeinstufung,
Policy-Normalisierung, DNR-Regel-Generierung als reine Logik, Canary-/Rollout-Logik,
Seed-Katalog, JSON-Schema). Nicht umgesetzt sind die Durchsetzung im Browser
(DNR-Permission und Verdrahtung), eine Hinweisseite, der regelmäßige Abgleich mit dem
Verzeichnis, der Registry-Dienst und der signierte Transport der Manifeste. Status:
**P0/P1-Fundament, noch kein Pilot, kein GA.** Bitte noch nicht als verfügbare Funktion anbieten.

## 4. Kommende Produktfunktionalitäten — geplant, ohne verbindliche Termine

Alle folgenden Punkte sind geplant. Kommunizieren Sie sie ausschließlich als „geplant“; keine Termin- oder Umfangszusagen gegenüber Endkunden.

| Geplante Funktion | Nutzen für den Endkunden |
|---|---|
| Strukturierte Inhalte: Excel-Tabellen (zellweise), danach Word-Dokumente (blockweise) | Schutz für Tabellen- und Dokumenteninhalte; weniger Fehlalarme durch Zell- und Blockgrenzen |
| Datei-Drag&Drop und Rich-Editor-Ausbau (Typing-Review im Code, Standard aus; Text-Drag&Drop aktiv) | Schutz über den Paste-Kanal hinaus; Datei-Drop-Prüfung geplant |
| SIEM-Export mit mTLS (Syslog-TLS) | Anbindung an Security Operations; Voraussetzung für streng regulierte Kunden |
| Grafische Verwaltungskonsole (vom Kunden gehostet) | Rollen und Freigabe-Workflow (Vier-Augen-Prinzip), Fleet-Übersicht, Audit-Ansicht |
| Dashboards und Reporting | Berichte für Sicherheitsverantwortliche und Datenschutzbeauftragte |
| Vorfall-Meldeprozess | Erprobter Prozess für den Ernstfall |
| Oberfläche DE/EN und Barrierefreiheit (WCAG 2.2 AA) | Internationale Nutzung, Ausschreibungsfähigkeit |
| macOS-/Linux-Installation | Aktivierung an konkreter Kundennachfrage gekoppelt |
| White-Label und Mandantenfähigkeit; Verteilung über Partnerportale | Grundlagen werden gelegt; Aktivierung bei verbindlicher Partnernachfrage |
| AI-Gateway-Plugin (V4) | Zentrale PII-Prüfung vor einem selbst betriebenen LLM-Gateway; der Dienst bleibt im Tenant-Netz (tenant-local/self-hosted). Als Spike umgesetzt, keine Release-Zusage; G0/G1 per Eigentümerdeklaration erfüllt (ADR 0019), Nachweise vertraulich beim Eigentümer. Die Entwickler-Werkzeuge MCP-Server (V2) und VS-Code-Extension (V3) sind als Pilotformen umgesetzt — siehe Abschnitt 3 |
| KI Blocker (AI Site Shield) | Neuestes Produkt: KI-Verzeichnisse und KI-Wrapper anhand eines signierten Registry-Manifests blockieren oder warnen, steuerbar über Managed Policy (`aiSiteShield`). Status P0/P1-Fundament, noch kein Pilot, kein GA; Browser-Durchsetzung, Hinweisseite, Sync, Registry-Dienst und Paket-Transport noch nicht umgesetzt |

Zudem in Vorbereitung (beim Hersteller): externer Penetrationstest, Security-Whitepaper und die Vorbereitung von ISO-27001-/ISO-42001-Zertifizierungen der Herstellerorganisation. Bis Zertifikate vorliegen, ist das Produkt nicht als zertifiziert darzustellen.

## 5. Empfehlungen zum Weiterverkauf

**Positionierung**
- Ergänzung, kein Ersatz: Privacy Guardrail Enterprise deckt den KI-Chat-Kanal ab und ergänzt bestehende Netzwerk-DLP-, CASB- oder Proxy-Lösungen (z. B. Microsoft Purview, Netskope). Nie als vollständigen DLP-Ersatz positionieren.
- Kernsatz für Gespräche: „Die Schatten-Nutzung von KI-Chats wird kontrollierbar — ohne dass Inhalte das Gerät verlassen."

**Zielkunden (priorisiert)**
1. Regulierte Branchen: Banken, Versicherungen, Behörden, Gesundheitswesen, Kanzleien, KRITIS-Betreiber — höchster Druck durch Aufsicht und interne Richtlinien.
2. Mittelständische Unternehmen mit Datenschutz-Verantwortung und Richtlinien zur KI-Nutzung; Abteilungen mit sensiblen Daten (Controlling, HR, Recht, Vertrieb).
3. Konzerne mit Microsoft-Landschaft: bestehendes Intune-/Purview-Umfeld macht die Einführung besonders schnell.
4. Eigene Bestandskunden des Systemhauses: Mehrwert auf vorhandenen Microsoft-Deployment-Wegen.

**Verkaufsargumente**
- Inhalte verlassen das Gerät nicht; kein Hersteller-Backend; Prüfprotokoll nur mit Metadaten.
- Sofortiger Effekt: Einführung über Intune/MSI in Stunden bis Tagen, Rollout-Ringe mit getestetem Rückweg.
- Mitarbeitende behalten die Letztentscheidung (Review-Overlay) — hohe Akzeptanz, geringe Reibung in der Fläche.
- Rückübersetzung von Platzhaltern: Der Nutzen von KI-Chats bleibt erhalten, echte Werte bleiben draußen.

**Nicht versprechen (Glaubwürdigkeit schützen)**
- Keine Termine oder garantierten Umfänge für geplante Funktionen.
- Keinen Datei-Interceptor oder „Dokumenten-DLP“ (bewusst nicht geplant).
- Keine LLM-basierten Erkennungsfeatures.
- Keine Zertifikatszusagen; die Zertifizierungsvorbereitung der Herstellerorganisation läuft, Zertifikate liegen noch nicht vor.
- Keine Gateway-Kompatibilität ohne versionierte Test-Matrix: LiteLLM nur für 1.112.4/1.113.0/1.113.2; Presidio nur für die dokumentierte Oberfläche.
- Keine Verfügbarkeits-, Termin- oder Wirkungszusagen zum KI Blocker vor GA.
- Kein macOS/Linux und keine deutschsprachige Oberfläche vor offizieller Ankündigung.

**Pilot-Empfehlung**
- 2–4 Wochen, 5–20 Arbeitsplätze, eine sensible Abteilung (z. B. Controlling).
- Gemeinsam ein Firmen-Regelwerk definieren (Kunden-, Personal-, Projektkennungen); damit wird die Erkennung auf das Unternehmen zugeschnitten.
- Ergebnisse und Feature-Wünsche an den Hersteller zurückmelden: Pilotfeedback priorisiert direkt die nächsten Ausbaustufen (Excel-Schutz, SIEM-mTLS, Konsole).

**Partner-Trigger frühzeitig melden**
Konkrete Kundengespräche zu SIEM-mTLS-Anbindung, Mandantenfähigkeit/White-Label (für ISP-/MSP-Portale) oder macOS-/Linux-Volumen sind Reaktivierungs-Trigger beim Hersteller. Melden Sie solche Anfragen früh — sie beschleunigen die betreffenden Ausbaustufen.

## 6. Nächste Schritte

1. Ansprechpartner beim Hersteller benennen; Partnerkonditionen anfragen (Preis-/Lizenzmodell in Vorbereitung).
2. Pilot nach Abschnitt 5 mit einer Zielabteilung vereinbaren.
3. Nach erfolgreichem Pilot: Rollout über Intune/MSI mit Rollout-Ringen.
4. Erweiterungswünsche sammeln und an den Hersteller zurückmelden.

*Dieses Dokument beschreibt den Stand Dezember 2026 (v0.6.0 Public Beta). Geplante Funktionen können sich ändern oder entfallen.*
