<!-- doc-face: internal -->
<!-- Intern: Planungsdokument, nicht Teil der kuratierten öffentlichen Repo-Veröffentlichung. -->
# Entwicklungspläne: Eintippen/Drag&Drop, SIEM-mTLS, grafische Verwaltungskonsole

| Feld | Wert |
|---|---|
| Stand | 17. Dezember 2026 (Abschnitt 9 ergänzt; Abschnitte 0–8: 4. Dezember 2026) |
| Grundlage | `docs/management/cto-technical-roadmap.md`, ADR 0003/0007, `docs/status/claim-matrix.md`, Code-Stand `0.7.0` (`package.json`) |
| Zweck | Step-by-step-Pläne für die drei im CTO-Dokument bewusst benannten Grenzen, jeweils mit Risiken und Chrome-Web-Store-Folgen |
| Charakter | Planung, keine Freigabe. Jeder Schritt endet mit einem prüfbaren Exit-Kriterium. |

## 0. Ausgangslage: zuerst Widersprüche auflösen

Die drei Punkte sind im CTO-Dokument als „bewusste Grenzen“ benannt. Der Code ist bei Punkt 1
allerdings weiter, als die Dokumente an mehreren Stellen behaupten:

| Fähigkeit | Dokumente sagen | Code sagt | Tatsächliche Lücke |
|---|---|---|---|
| Eintippen | nicht abgedeckt | Code vorhanden: `ComposerObserver`/`SendGate`/`TypingReview` (ADR 0020), standardmäßig aus (opt-in) | Autofill, Diktat, programmatische Insertion; Standard aus |
| Drag&Drop | nicht abgedeckt | `drop`-Capture-Handler für `text/plain` und `text/html`-Tabellen in `src/content/paste-interceptor.ts` (Tabellen-Parität auditiert 2026-12-28) | Datei-/Bild-Drops (sichtbare Warnung, kein Scan/Block), Rich-HTML, Editoren, die `drop` nicht als `text/plain`/`text/html` liefern |
| IME | nicht abgedeckt | `beforeinput`-Handler blockt/warnt bei `insertCompositionText`/`insertFromComposition` | Rich-Editoren, die `preventDefault()` ignorieren; keine vollständige IME-Prüfung |
| SIEM | Bearer, opt-in, ohne mTLS | mTLS-Config und TLS-Transport in `native-messaging-host/siem/` (ADR 0021), Go-Suite 216 PASS, siem 47 PASS (auditiert 2026-12-22) | Kundenpilot-Nachweis offen; CEF/OCSF offen |
| Verwaltung | nur CLI + Optionskarten | rudimentär vorhanden (console-api/core/web, UI Login/Status; ADR 0022) | RBAC, Publish-UI, Fleet-Ansicht, Audit-Ansicht, Mehrbenutzerbetrieb; Ausbau W3 offen |

**Konsequenz:** Schritt 0 jedes Strangs ist ein Truth-Pass. `README.md`, `docs/security/bypass-resistance.md`
und `docs/status/claim-matrix.md` widersprechen sich heute (Claim-Matrix: „MISSING“, Bypass-Doku:
„Covered“). Ein Kundenversprechen oder Store-Listing, das auf dem falschen Stand basiert, ist
teurer zu korrigieren als der Code.

**Guard-Abdeckung:** Docs-only-PRs via docs.yml (inkl. Capability-Checker), src-PRs via ci.yml+docs.yml, main-Pushes post-hoc via ci.yml push-Trigger (validate:ci-Kette inkl. check:docs); Nightlys bewusst ohne check:docs (Spezialumgebungen). Docs-only-PRs laufen dabei nur check-docs+Checker, nicht die volle ci-Kette.

### 0.1 Chrome-Web-Store-Baseline

Die CWS-Folgen sind nicht für alle drei Features gleich, weil die Builds getrennt sind:

| Build | Manifest | Verteilung | CWS-Relevanz |
|---|---|---|---|
| Public Store Build | `manifest.json`: `storage`, `offscreen`, `tabs`, `alarms`; vier feste Hosts; kein `nativeMessaging` | Chrome Web Store | jede Verhaltens-/Permission-Änderung wird geprüft |
| Enterprise Build | `manifest.enterprise.json` als Overlay: `nativeMessaging`, `scripting`, `optional_host_permissions: https://*/*` | MSI/Intune/Offline-Bundle, außerhalb CWS | keine CWS-Prüfung, solange nicht eingereicht; dafür eigene Enterprise-Sicherheitsprüfung |

Damit gilt:

- **Eintippen/Drag&Drop** ist eine Public-Build-Funktion und läuft durch die CWS-Prüfung.
- **SIEM-mTLS** bleibt Host-seitig und im Enterprise Build; CWS ist nur betroffen, wenn der
  Enterprise Build eingereicht wird. Empfehlung: nicht einreichen, weil `nativeMessaging` plus
  `https://*/*` die Prüfung und die Privacy-Erklärung deutlich erschweren.
- **Verwaltungskonsole** ist ein separates Produkt (lokal oder kundengehostet), keine
  Extension-Seite. Sie soll nicht in die Extension eingebettet werden; damit entfällt CWS
  vollständig. Nur wenn die Konsole als eigene Chrome-App/Extension käme, gäbe es ein eigenes
  CWS-Listing.

### 0.2 Was CWS-Prüfungen typischerweise auslöst

| Auslöser | Folge | Vermeidung |
|---|---|---|
| Neue oder breitere Permissions (`host_permissions`, `scripting`, `nativeMessaging`) | manuelle Prüfung, Begründung je Permission, ggf. Ablehnung | Permissions nicht erweitern; Enterprise-Overlay außerhalb CWS halten |
| Neue Datenkategorien oder neuer Datenfluss | Privacy-Tab, Datenschutzerklärung, Limited-Use-Erklärung | lokale Verarbeitung explizit nennen; keinen Inhalt übertragen |
| Remote Code, externe Skripte, dynamisches Nachladen | Richtlinienverstoß | alles bundeln; WASM lokal, `wasm-unsafe-eval` bleibt |
| Irreführende oder zu breite Aussagen | Deceptive-Behavior-Risiko | Claim-Matrix und Listing synchron halten; „assistiv, nicht vollständig“ |
| Änderung der Kernfunktion | erneute manuelle Prüfung, Review-Dauer | gestaffelte Veröffentlichung, klare Release Notes |
| Eingriffe in Tastatur-/Eingabeverhalten | erhöhte Aufmerksamkeit des Reviewers | nur auf vier Hosts, keine Keylogging-Semantik, keine Speicherung von Tastendrücken |

---

## 1. Eintippen und Drag&Drop

### 1.1 Zielbild

Nicht jeder Tastendruck wird geprüft — das wäre langsam, würde die Undo-Historie brechen und
den Reviewer eher beunruhigen. Ziel ist **Review vor dem Senden** plus eine **lokale,
entprellte Vorschau**:

1. Der Content-Script beobachtet den verifizierten Composer auf `input`, `beforeinput`,
   `compositionstart/end`, `paste` und `drop`.
2. Nach 400–600 ms Ruhe wird der aktuelle Composer-Text lokal geprüft; das Ergebnis steuert
   Status-Chip und Overlay.
3. Beim Senden (Enter, Klick, Form-Submit) läuft ein **Pre-Send-Gate**: Ist der Text seit der
   letzten Prüfung geändert oder liegt PII vor, wird die bestehende Review-/Enforcement-Logik
   ausgeführt. Erst danach geht die Nachricht raus.
4. Drag&Drop wird auf Text und textartige Dateien ausgeweitet; Bilder bleiben zunächst
   außerhalb (OCR ist ein eigenes Produktinkrement).

**Nicht-Ziele:** Keylogging, vollständige Erfassung aller Tastatureingaben, Schutz anderer
Apps/Browser, Verhinderung aller programmatischen DOM-Inserts. Diese Grenzen bleiben dokumentiert.

### 1.2 Schritte

| # | Schritt | Risiken und Herausforderungen | Chrome-Web-Store-Implikationen | Fertig wenn |
|---|---|---|---|---|
| 1.0 | **Truth-Pass und Claim-Abgleich.** `README.md`, `docs/security/bypass-resistance.md`, `docs/status/claim-matrix.md` und CTO-Dokument auf einen Stand bringen: Text-Drop und IME sind teilweise da, Tippen und Datei-Drop nicht. | Widersprüchliche Aussagen verunsichern Kunden und Reviewer; falsche „MISSING“-Angaben führen zu Doppelarbeit. | Listing und Privacy-Tab müssen den tatsächlichen Funktionsumfang zeigen; keine neue Permission. | Eine kanonische Fähigkeitsmatrix; `npm run check:docs` grün. |
| 1.1 | **ADR „Typing Review“.** Entscheidung: Review-vor-Senden statt Live-Keylogging; Latenzbudget; Verhalten bei deaktivierter Extension; Fail-open/Fail-closed; Datenretention (nur aktueller Composer-Text im Speicher). | Produktentscheidung mit Usability-Folgen; ohne klares Budget wird die Funktion träge; Fail-closed beim Tippen kann unbenutzbar sein. | Privacy-Erklärung und Limited-Use müssen „Website-Inhalt wird lokal verarbeitet“ abdecken; keine Übertragung. | ADR akzeptiert; Threat Model und Bypass-Doku aktualisiert. |
| 1.2 | **Composer-Beobachtung und Zustandsmodell.** Capture-Listener auf dem verifizierten Composer; `textarea`, `input` und `contenteditable`; Entprellung; Hash des Texts; „dirty“-Flag; keine Tastendruck-Historie. | Sehr lange Prompts, React-/ProseMirror-Interaktionen, IME-Kompositionen, doppelte Events, Seiten-Skripte, die den Composer ersetzen; Speicher darf nicht wachsen. | Keine neue Permission, da nur die vier bestehenden Hosts; Eingabe-Beobachtung muss im Privacy-Tab als lokale Verarbeitung erscheinen. | Unit-Tests für `textarea` und `contenteditable`; bei deaktivierter Extension keine Beobachtung; kein Text in `chrome.storage`. |
| 1.3 | **Entprellte lokale Erkennung.** Bestehenden `DETECT_PII`-Pfad nutzen; unveränderte Texte überspringen; Abbruch bei neuer Eingabe; Mindestlänge; Status-Chip „unreviewed changes“. | CPU-/Batterielast, WASM-Latenz, lange Texte über dem Erkennungslimit, Rennen zwischen Detection und Senden, Abbruch-Races. | Keine Permission; lokale Verarbeitung belegen; keine Performance-Versprechen ohne Messung. | p95 unter dem in 1.1 definierten Budget auf Referenzkorpus; Abbruch-Test; kein Netzwerk. |
| 1.4 | **Pre-Send-Gate.** Capture-Listener für Enter, Senden-Button und Form-Submit; Adapter erkennen den Sendeweg; bei „dirty“ oder PII Detection abwarten; assistiv/warn/block anwenden; Doppel-Send verhindern. | Jede Site hat andere Sendewege (Enter, Button, programmatischer Submit, Mehrzeilen-Enter); Race mit dem Seiten-Handler; doppelte Nachrichten; Nutzerfrustration bei False Positives. | Eingriff in das Seitenverhalten ist erlaubt, aber der Reviewer achtet auf „blockiert die Seite“; keine neuen Permissions; keine Aussage „verhindert jede Datenweitergabe“. | E2E auf allen vier Hosts; kein Doppel-Send; alle drei Modi getestet; Fail-closed nur wo politisch gewollt. |
| 1.5 | **Ersetzen von getipptem Text.** Spans im `textarea` per `setRangeText`, in `contenteditable` per `execCommand('insertText')` oder InputEvent; Caret und Undo erhalten; Framework-Event dispatchen. | Undo-Stack, React-State, Rich-Editor-Modelle, Cursor-Sprünge, Teil-Ersetzungen, Rennen mit weiterem Tippen; doppelte Ersetzung. | Keine Permission; Barrierefreiheit (Caret, Screenreader) prüfen; keine neuen Datenflüsse. | Ersetzungstests in beiden Editor-Typen; Undo funktioniert; keine Doppel-Ersetzung; Caret bleibt plausibel. |
| 1.6 | **Datei- und Text-DnD.** Bestehenden `text/plain`-Drop behalten; `text/html` nur nach Sanitizing; textartige Dateien über `FileReader` mit Größenlimit und Encoding-Fallback; Bilder zunächst warnen/blocken, OCR später. | Große Dateien, Binärformate, Encoding, Speicher, bösartiges HTML, Dateinamen als Metadaten; Nutzer erwarten, dass ein Bild „einfach durchgeht“. | Kein `file://`-Host-Permission; Lesen einer vom Nutzer gezogenen Datei ist lokal; im Privacy-Tab als lokale Dateiverarbeitung nennen. | Textdatei wird geprüft; Bild-Drop wird klar gewarnt/geblockt; Größenlimit greift; keine Datei wird gespeichert. |
| 1.7 | **Rich-Editor- und Framework-Adapter.** ProseMirror/Lexical/Quill/React-Pfade; `beforeinput`/`input`/MutationObserver; Adapter-Interface erweitern; Fallback auf generischen Selektor. | DOM-Änderungen der Anbieter, State-Desync, doppelte Einfügung, verlorene Selektion; Wartungskosten pro Site. | Weiterhin feste vier Hosts; Adapter-Health-Canary; keine neuen Permissions. | Pro Host ein E2E-Szenario; Fallback funktioniert; Adapter-Health meldet Ausfälle. |
| 1.8 | **Restrisiken: Autofill, Diktat, programmatische Inserts.** Über `input`/MutationObserver erkennen, wo möglich; Grenzen dokumentieren; optional warnen statt blocken. | Nicht vollständig abdeckbar; Gefahr einer falschen Sicherheitszusage; Performance durch MutationObserver. | Claim-Disziplin: keine Aussage „jede Eingabe wird geprüft“; Listing entsprechend formulieren. | Dokumentierte Restrisiko-Liste; Claim-Matrix aktualisiert; keine Überversprechen. |
| 1.9 | **Policy, Settings, Audit.** Modus für Typing-Review (off/assistiv/warn/block) oder Wiederverwendung der Enforcement-Modi; Policy-Lock; Audit-Reason-Codes; Status-Chip. | Schema-Migration, Rückwärtskompatibilität, Policy-Lock-Konflikte, Audit-Rauschen; Admins verstehen die Modi nicht. | Keine Permission; Privacy-Tab und Datenschutzerklärung aktualisieren, weil nun auch getippter Text lokal verarbeitet wird. | Schema-Tests; Policy-Locks; Audit enthält nur Metadaten und feste Codes. |
| 1.10 | **Test- und Performance-Matrix.** Unit, Integration, E2E auf vier Hosts, Latenz, Speicher, Barrierefreiheit, Bypass-Fälle. | Flaky Site-Tests, Anbieter-Redesigns, Coverage-Gates, CI-Minutenbudget. | Keine direkte CWS-Folge; Testevidenz für die Review-Antwort. | Gates grün; Latenz- und Speicherbudget belegt; Bypass-Tests dokumentiert. |
| 1.11 | **Rollout und CWS-Einreichung.** Feature-Flag, gestaffelte Veröffentlichung, Kill-Switch, Support-Doku, Listing-Screenshots, Privacy-Tab, Release Notes. | Manuelle CWS-Prüfung dauert; Nutzer beschweren sich über blockierte Sends; Regressionen auf einzelnen Sites. | Erneute manuelle Prüfung wahrscheinlich; gestaffelter Rollout; klare Beschreibung „assistiv“; keine neuen Permissions. | Store-Freigabe; Rollback-Plan; Support-Texte; Claim-Matrix grün. |

**Grobe Größe:** 10–14 Personenwochen, davon ca. 2 für Pre-Send-Gate und 2 für Rich-Editor-Adapter.
Die Schätzung ist unabhängig von Anbieter-Redesigns; Puffer für Site-Wartung einplanen.

**Empfohlene Reihenfolge:** 1.0 → 1.1 → 1.2 → 1.3 → 1.4 → 1.5 → 1.9 → 1.10 → 1.11, dann 1.6/1.7/1.8
als zweite Welle. Der Pre-Send-Gate ist der eigentliche Sicherheitsgewinn; Datei-DnD und
Rich-Editor-Abdeckung sind Ausbau, nicht Voraussetzung für den ersten Nutzen.

---

## 2. SIEM mit mTLS (Bearer bleibt opt-in)

### 2.1 Zielbild

Der Datenfluss bleibt, wie er heute ist: Die Extension sendet ausschließlich Metadaten-Batches
über Native Messaging an den Go-Host; der Host puffert und sendet an den kundeneigenen Endpunkt.
mTLS wird **im Host** implementiert, nicht in der Extension.

Wichtige Architekturentscheidung: **Private Schlüssel und Client-Zertifikate dürfen nicht durch
die Extension oder durch `chrome.storage` laufen.** Sie gehören in eine geschützte Host-Konfiguration
(ProgramData/Application Support, ACL) oder in den OS-Schlüsselspeicher. Die Extension sendet
weiterhin nur `enabled`, `endpoint` und ggf. den Auth-Modus; sie erhält niemals das Zertifikat.

Bearer bleibt als explizit gewählter Fallback für Kunden ohne PKI. Kein stilles Downgrade: Wenn
mTLS konfiguriert ist und die Handshake fehlschlägt, wird nicht automatisch Bearer versucht.

### 2.2 Schritte

| # | Schritt | Risiken und Herausforderungen | Chrome-Web-Store-Implikationen | Fertig wenn |
|---|---|---|---|---|
| 2.0 | **ADR und Threat Model.** Cert-Custody, Konfigurationshoheit, Fallback-Regeln, Rotation, Mandantenfähigkeit, Fehlerbilder. | Falsche Custody-Entscheidung ist später teuer; Kunden-PKI unterscheidet sich stark; Betriebsteam muss Zertifikate erneuern können. | Keine CWS-Folge, solange Host-seitig und Enterprise-Build außerhalb CWS. | ADR akzeptiert; Threat Model um Client-Zertifikat und Schlüsselpfad ergänzt. |
| 2.1 | **Konfigurationsschema erweitern.** `siem.Config` um `tls`-Block: `certFile`, `keyFile`, `caFile`, `serverName`, `minVersion`; Bearer und mTLS schließen sich aus oder haben klare Priorität; Validierung und Defaults. | Ungültige Kombinationen, fehlende Pfade, Rückwärtskompatibilität zu bestehenden Bearer-Konfigurationen, Schema-Migration im Managed-Policy-Objekt. | Keine neue Permission; Enterprise-Overlay bleibt außerhalb CWS. | Go-Tests für gültige/ungültige Kombinationen; bestehende Bearer-Konfiguration läuft unverändert. |
| 2.2 | **Geschützte Ablage und ACL.** Host-Konfiguration unter `ProgramData` bzw. Application Support; restriktive ACL; optional Passphrase im OS-Schlüsselspeicher; keine Secrets in Logs, Statusdatei oder Native-Messaging-Antworten. | Schlüsseldiebstahl, falsche ACL, Cross-Platform-Pfade, versehentliches Logging, Backup-Leaks. | Keine CWS-Folge; Enterprise-Installationsdokumentation und Least-Privilege-Doku aktualisieren. | ACL-Test unter Windows; Log-Redaction-Test; Statusantwort enthält nur Metadaten. |
| 2.3 | **TLS-Transport implementieren.** Eigenen `http.Transport` mit `tls.Config{Certificates, RootCAs, ServerName, MinVersion}`; Timeouts, Proxy-Verhalten, Keep-Alive, TLS 1.2/1.3. | Handshake-Fehler, fehlende Zwischenzertifikate, Hostname-Mismatch, Proxy-Interception, Clock-Skew, alte TLS-Versionen. | Keine CWS-Folge; keine Extension-Netzwerkprimitive. | Integrationstest gegen `httptest.NewTLSServer`; Negativtests für abgelaufen, falsche CA, falscher Hostname. |
| 2.4 | **Sender und Forwarder integrieren.** Auth-Modus auswählen; Fehlertaxonomie (Zertifikat, Handshake, 401/403, 5xx, Timeout); Retry/Backoff; Spool-Cap; kein Endlos-Retry bei Auth-Fehlern. | Spool wächst bei Dauerfehler; Datenverlust bei Cap; Retry-Stürme; 401-Schleifen; unklare Kundenfehler. | Keine CWS-Folge. | Tests für Cap, Backoff und Auth-Fehler; Spool bleibt begrenzt; Fehler sind klassifiziert. |
| 2.5 | **Extension-Settings und UI.** Opt-in, Endpoint, Auth-Modus, Statusanzeige; **keine** Eingabe von Private Keys; Policy-Lock; Validierung vor dem Speichern. | UI könnte suggerieren, die Extension besitze das Zertifikat; Fehlkonfiguration; Schema-/Policy-Konflikte. | Nur Enterprise-Build; falls doch CWS, keine neue Permission, aber Privacy-Tab und Erklärung „Host sendet Metadaten“ aktualisieren. | Settings-Tests; Policy-Lock; UI zeigt nur Host-Status, keine Secrets. |
| 2.6 | **Host-Status und Native-Protokoll.** `GET_SIEM_STATUS`/`VALIDATE_SIEM_CONFIG`: Cert-Subject, Ablaufdatum, letzter Fehler, Spoolstand — ohne Secrets. | Info-Leak über Zertifikatsdetails; Protokollversionen; alte Hosts verstehen neue Felder nicht. | Keine CWS-Folge. | Protokoll-Tests; Status enthält keine Schlüsselpfade oder Token; Abwärtskompatibilität. |
| 2.7 | **Rotation und Ablaufüberwachung.** Überlappende Zertifikate, rechtzeitige Warnung, Fleet-Status-Feld, Runbook für MDM-Rollout. | Abgelaufenes Zertifikat = Ausfall der Weiterleitung; Rotation ohne Überlappung; Clock-Skew; MDM-Verteilung dauert. | Keine CWS-Folge. | Rotationstest mit zwei Zertifikaten; Warnung bei < 30 Tagen; Runbook vorhanden. |
| 2.8 | **Testmatrix.** Generierte CA/Client-Zertifikate, TLS-Server, Negativfälle, Windows-ACL, End-to-End mit Spool und Retry. | Testzertifikate in CI, Flakiness, Windows-/Linux-Unterschiede. | Keine CWS-Folge. | CI grün; Windows-Integrationstest; keine Secrets im Testartefakt. |
| 2.9 | **Doku, DPO-Paket, Claim-Matrix.** Provisioning, Rotation, Troubleshooting, Datenschutzerklärung, Kunden-Runbook. | Supportlast, falsche Kundenannahmen, Datenschutztexte nicht aktualisiert. | Falls Enterprise-Build bei CWS: Privacy-Tab und Datenschutzerklärung aktualisieren; sonst nur Enterprise-Doku. | DPO-Paket aktualisiert; Claim-Matrix „mTLS OK“; Runbook getestet. |
| 2.10 | **Pilot und Rollout.** Bank-/Behörden-Pilot mit zentraler Einspeisung; gestaffelt; Bearer-Fallback klar kommuniziert. | Kunden-PKI variiert; SIEM-Hersteller haben eigene TLS-Anforderungen; Pilot blockiert breiteren Rollout. | Keine CWS-Folge bei Off-Store-Enterprise-Build. | Pilot erfolgreich; Rollback auf Bearer dokumentiert; Betriebsübergabe. |

**Grobe Größe:** 4–6 Personenwochen, plus Kunden-Pilot. Der größte Aufwand liegt nicht im
TLS-Code, sondern in Custody, Rotation und Support.

**Empfohlene Reihenfolge:** 2.0 → 2.1 → 2.2 → 2.3 → 2.4 → 2.6 → 2.7 → 2.8 → 2.9 → 2.10; 2.5 kann
parallel zur Host-Arbeit laufen, darf aber keine Secrets in die Extension ziehen.

---

## 3. Grafische Verwaltungskonsole

**Ist-Stand:** rudimentär vorhanden und getestet (console-api/core/web, UI Login/Status-only; 13 Suiten/210 Tests + 15 node-Tests grün; auditiert 2026-12-22; Ausbau W3 offen).

### 3.1 Zielbild

Die Konsole ist ein **separates Produkt**, nicht eine Seite der Extension. Sie soll die
vorhandene CLI-Logik wiederverwenden, nicht duplizieren:

- `src/shared/admin-policy.ts` — Validierung, Diff, Simulation
- `src/shared/rule-lifecycle.ts` — Draft/Review/Approve/Publish/Retire, Vier-Augen, Ledger
- `src/shared/signed-policy.ts` — Signatur, Envelope, Rollback-Zähler
- `scripts/admin-cli.ts` — heutige Referenzimplementierung

**Empfohlene Variante:** kundengehostete Web-Konsole (Svelte) mit kleinem Backend und OIDC-Anbindung
für Mehrbenutzer-RBAC. Für den ersten Piloten ist auch eine lokale Single-Admin-Variante möglich;
sie löst aber Vier-Augen und RBAC nur über OS-Benutzer, nicht über echte Rollen.

**Harte Grenze:** Die Konsole verarbeitet Policy, Regelwerke, Ledger, Fleet-Metadaten und
Audit-Metadaten — **keine Prompts, Antworten, PII, Vault-Inhalte oder Regel-Treffertexte**.
Die Signaturschlüssel liegen im HSM/OS-Keystore des Kunden, nicht im Browser.

### 3.2 Schritte

| # | Schritt | Risiken und Herausforderungen | Chrome-Web-Store-Implikationen | Fertig wenn |
|---|---|---|---|---|
| 3.0 | **ADR „Konsole“.** Deployment-Modell (lokal vs. kundengehostet), Auth (OIDC/OS), Mandantenfähigkeit, Datenklassifikation, Key-Custody, Nicht-Ziele. | Falsche Hosting-Entscheidung bestimmt RBAC und Betriebskosten; „kein Hersteller-Backend“ darf nicht durch eine DFKI-gehostete Konsole verwässert werden. | Keine CWS-Folge, solange die Konsole separat bleibt; ausdrücklich nicht in die Extension einbetten. | ADR akzeptiert; Datenflussdiagramm; DPO-Review. |
| 3.1 | **Admin-Core aus der CLI extrahieren.** Validierung, Diff, Simulation, Signatur, Lifecycle als bibliotheksfähige Schicht; CLI wird dünner Wrapper; Tests bleiben. | Refactor-Regressionen; doppelte Logik; CLI-Verhalten ändert sich; Coverage-Gates. | Keine CWS-Folge. | CLI-Smoke unverändert grün; Core-Tests; keine Duplikate. |
| 3.2 | **Backend/API-Grundgerüst.** AuthN/AuthZ, Sessions, CSRF, Rate-Limits, Audit der Admin-Aktionen, Struktur für Policy/Rules/Fleet/Audit. | Auth-Bypass, Session-Fixation, CSRF, offene APIs, zu breite Rechte; Betrieb ohne HA. | Keine CWS-Folge; Konsole ist keine Extension-Seite. | Auth-Tests; CSRF-Tests; Admin-Aktionen im Audit. |
| 3.3 | **RBAC und Vier-Augen serverseitig.** Rollen `viewer`, `author`, `reviewer`, `approver`, `publisher`, `admin`; Tenant-Scope; Vier-Augen nicht nur UI, sondern API-Enforcement. | Rollen-Eskalation, Identitäts-Spoofing, Kollusion, Tenant-Leak, OIDC-Fehlkonfiguration. | Keine CWS-Folge. | AuthZ-Matrix getestet; Vier-Augen-API-Test; Tenant-Isolationstest. |
| 3.4 | **Policy-Editor und Simulator.** Formular + Raw-JSON, Validierung, Diff, Simulation, Redaction; keine Secrets im Browser-Speicher. | XSS über Policy-Felder, versehentliches Publizieren, große Policies, Redaction-Lücken. | Keine CWS-Folge; eigene CSP und Security-Header. | XSS-Test; Diff bleibt redigiert; Simulator nutzt denselben Core. |
| 3.5 | **Regel-Lifecycle-UI.** Draft/Review/Approve/Publish/Retire, Ledger-Ansicht, Konflikte bei paralleler Bearbeitung, Kommentare ohne Inhalt. | Gleichzeitige Bearbeitung, verlorene Updates, Ledger-Manipulation, unklare Zustände. | Keine CWS-Folge. | Lifecycle-E2E; Ledger-Verify; Konflikttest. |
| 3.6 | **Signieren und Publizieren.** Key-Custody im HSM/OS-Keystore; Signaturdienst; Bundle-Ausgabe; Verteilung an NMH/MDM; Rollback-Zähler. | Schlüsseldiebstahl, Signing-Oracle, versehentliches Überschreiben, Rollback-Angriff, Verteilung ohne Signaturprüfung. | Keine CWS-Folge; Enterprise-Verteilung außerhalb CWS. | Signatur-Test; Rollback-Test; kein Key im Browser; Publish-Audit. |
| 3.7 | **Fleet-Ansicht.** Import der `status.json` aus MDM/Dateifreigabe/API; Aggregation; Stale-/Unsigned-Warnungen; keine PII. | Datenintegrität, Skalierung, gefälschte Statusdateien, Zugriffsrechte, Retention. | Keine CWS-Folge; die Extension bleibt bei der bestehenden Datei. | Import-Test; Stale-Erkennung; Rollenrechte; keine Inhaltsfelder. |
| 3.8 | **Audit-Ansicht.** Read-only-Export, Hash-Chain-/HMAC-Verifikation, Filter, Export; nur Metadaten. | Metadaten-Leak, HMAC-Schlüsselverwaltung, falsche „Manipulationsfrei“-Aussage, Retention. | Keine CWS-Folge. | Verify-Test; Rollenrechte; keine Freitextfelder. |
| 3.9 | **Mandanten/Partner (optional).** Tenant-Isolation, eigene Trust-Roots, Branding, Partnerrollen. | Tenant-Leak, Schlüsselverwahrung pro Partner, komplexe Rechte, Zertifizierungsaufwand. | Keine CWS-Folge, solange separat. | Tenant-Isolationstest; Partner-Runbook. |
| 3.10 | **Deployment und Betrieb.** Packaging, TLS, Backups, Upgrades, Monitoring, HA, Disaster Recovery. | Betriebskomplexität, Update-Disziplin, Backup-Leaks, Ausfall der Konsole blockiert Publishing. | Keine CWS-Folge. | Deployment-Runbook; Backup-Restore-Test; Monitoring. |
| 3.11 | **Sicherheitsprüfung.** AuthZ-Matrix, CSRF/XSS, Key-Handling, Penetrationstest, Log-Redaction. | Spät gefundene Schwachstellen; Pen-Test-Kapazität; Scope-Diskussion. | Keine CWS-Folge; separater Pen-Test-Bericht. | Pen-Test ohne kritische Findings; Findings behoben. |
| 3.12 | **Rollout, Doku, Claim-Matrix.** Admin-Handbuch, Rollenmatrix, Betriebshandbuch, Schulung, Claim-Matrix. | Kunden erwarten Self-Service; Supportlast; falsche Versprechen zu „vollständig grafisch“. | Keine CWS-Folge; CWS-Listing der Extension unverändert. | Doku; Schulung; Claim-Matrix; Pilot. |

**Grobe Größe:** 10–16 Personenwochen, stark abhängig von Hosting, OIDC und ob Mandantenfähigkeit
sofort gebaut wird. Eine lokale Single-Admin-Konsole ist deutlich kleiner (ca. 5–7 Wochen), erfüllt
aber RBAC/Vier-Augen nur eingeschränkt.

**Empfohlene Reihenfolge:** 3.0 → 3.1 → 3.2 → 3.3 → 3.4 → 3.5 → 3.6 → 3.7 → 3.8 → 3.10 → 3.11 → 3.12;
3.9 erst nach dem ersten Partnervertrag.

---

## 4. Reihenfolge und Abhängigkeiten

| Welle | Inhalt | Warum |
|---|---|---|
| 0 | Truth-Pass und Claim-Abgleich für alle drei Punkte | Verhindert falsche Zusagen und doppelte Arbeit; Voraussetzung für CWS-Listing und Kundenkommunikation. |
| 1 | Typing: ADR, Composer-Beobachtung, entprellte Erkennung, Pre-Send-Gate | Größter Sicherheitsgewinn im Public Build; CWS-Prüfung braucht Vorlauf. |
| 2 | SIEM-mTLS: ADR, Config, Custody, TLS-Transport, Status | Enterprise-Pilot-Voraussetzung; kann parallel zu Typing laufen, weil anderer Build und andere Dateien. |
| 3 | Konsole: Core-Extraktion, RBAC, Policy-Editor, Lifecycle, Publish | Baut auf CLI/Core auf; Fleet-/Audit-Ansicht kann warten. |
| 4 | Typing-Ausbau: Datei-DnD, Rich-Editor-Adapter, Restrisiken | Nach dem Pre-Send-Gate; weniger kritisch, mehr Wartung. |
| 5 | Konsole-Ausbau: Mandanten, Partner, HA | Erst nach Pilot/Partnervertrag. |

**Parallelisierung:** Typing (Public) und mTLS (Enterprise) berühren disjunkte Dateien und können
mit getrennten Write-Scopes parallel laufen. Die Konsole sollte erst starten, wenn 3.1 (Core-Extraktion)
geklärt ist, sonst entstehen zwei Wahrheiten.

KI Blocker (AI Site Shield) ist ein vierter, eigener Produktstrang außerhalb dieser drei Pläne;
Stand und Schritte stehen in §8.

---

## 5. Querschnittsrisiken

1. **Claim-Disziplin.** Jede neue Fähigkeit braucht einen Eintrag in `docs/status/claim-matrix.md`
   und einen belastbaren Test. Die heutigen Widersprüche sind ein Warnsignal: Dokumente und Code
   müssen im selben Schritt aktualisiert werden, sonst scheitert `check-docs` oder das CWS-Listing
   wird angreifbar.
2. **Privacy Boundary.** Kein Feature darf Prompts, Antworten, PII oder Vault-Inhalte an einen
   neuen Empfänger schicken. `npm run check:privacy-boundary` bleibt Pflicht-Gate. mTLS sendet
   weiterhin nur Metadaten; die Konsole sieht nur Policy/Fleet/Audit-Metadaten.
3. **Public vs. Enterprise Build.** Typing ist Public; mTLS und Konsole sind Enterprise/Off-Store.
   Diese Trennung muss im Code und in der Doku sichtbar bleiben, sonst wandern Enterprise-Permissions
   in den Store-Build.
4. **Single-Maintainer-Risiko.** Die Pläne sind sequenziell geschnitten, damit jeder Schritt
   einzeln reviewbar ist. ADRs und Tests sind die Übergabeartefakte, nicht mündliches Wissen.
5. **CI-Budget.** Jede Welle braucht eigene Testjobs; die Path-Filter und lokalen Checks aus
   `docs/status/ci-minutes-budget.md` weiter nutzen. Keine vollständigen Matrizen pro Zwischenschritt.
6. **Anbieter-Redesigns.** Typing- und DnD-Abdeckung hängt an DOM und Events der vier Hosts.
   Adapter-Health und E2E sind dauerhafte Betriebskosten, keine einmalige Entwicklung.

---

## 6. Offene Entscheidungen vor dem Start

| Entscheidung | Optionen | Empfehlung |
|---|---|---|
| Typing-Modell | Live-Scan bei jedem Tastendruck vs. entprellt + Pre-Send-Gate | Entprellt + Pre-Send-Gate; kein Keylogging. |
| Bild-DnD | warnen/blocken vs. lokale OCR | Zunächst warnen/blocken; OCR als eigenes Inkrement nach Bedarf. |
| mTLS-Custody | Datei mit ACL vs. OS-Keystore vs. HSM | Datei mit ACL für Pilot; HSM/Keystore für Banken/Behörden. |
| mTLS-Fallback | stiller Bearer-Fallback vs. explizit | Explizit; kein stilles Downgrade. |
| Konsole-Hosting | lokal (Single-Admin) vs. kundengehostet (RBAC) | Kundengehostet für Enterprise-RBAC; lokal nur als Pilot. |
| Konsole-Auth | OIDC vs. OS-Benutzer vs. lokale Rollen | OIDC für Mehrbenutzer; OS-Benutzer nur im lokalen Pilot. |
| CWS-Enterprise-Build | einreichen vs. off-store | Off-store (MSI/Intune); `nativeMessaging` + `https://*/*` nicht in die Store-Prüfung ziehen. |
| ADR 0025 (KI Blocker / AI Site Shield) | offen — Datei fehlt in diesem Checkout | Vor Code als eigene ADR nachziehen; bis dahin gilt der P0/P1-Code ohne ADR-Datei. |

---

## 7. Nicht geprüft

- Die Aufwände sind Erfahrungswerte aus der bestehenden Codebasis, keine begonnenen Umsetzungen.
- Die CWS-Review-Dauer ist nicht garantiert; sie hängt vom Reviewer und von der Qualität der
  Privacy-Erklärung ab.
- Die genaue Kunden-PKI (CA-Kette, Rotation, Proxy) ist erst im Pilot bekannt.
- Ob die Konsole kundengehostet oder lokal ausgeliefert wird, ist eine Produktentscheidung; dieser
  Plan empfiehlt, entscheidet aber nicht.

---

## 8. KI Blocker (intern: AI Site Shield) – P0/P1-Fundament (Stand 16.12.2026)

Eigenständiges Produkt, kein Teil der drei Stränge oben und keine ADR-0017-Variante. Produktname: KI Blocker; Codebasis/Namespace: AI Site Shield / `aiSiteShield`.

### 8.1 Zielbild

Kontinuierlich gepflegte, signierte Blockliste von KI-Sammelverzeichnissen und KI-Wrappern. Durchsetzung in der Extension (DNR: block/warn inkl. Interstitial) und optional über das Gateway. Gesperrt wird nach Fähigkeit (`chat`, `upload`, `generate`, `wrapper`, `aggregator`, `directory-readonly`), Risikostufen 0–2. Defaults: Wrapper mit Upload/Generate blockieren, Verzeichnisse/Aggregatoren warnen. Kunden-Overrides über Managed Policy (`aiSiteShield`); Tier 0 nie abschaltbar. Das Konzept nennt 25 Verzeichnis-Domains und mehr als 10.000 gelistete KI-Seiten/Wrapper – eine Scope-Annahme aus dem zugrunde liegenden DOCX, keine geprüfte Erhebung.

### 8.2 Status

**P0/P1-Fundament → Pilot → kein GA.**

Umgesetzt: Registry-Manifest-Validierung, Capability-Fingerprint/Risk-Tiers, Policy-Normalisierung, DNR-Regel-Generierung (reine Logik), Canary-/Rollout-Logik, Seed-Katalog (`packs/ai-site-shield/seed.json`, 35 Einträge: 20 aktive Verzeichnisse/Aggregatoren, 15 Kandidaten), JSON-Schema (`schemas/ai-site-shield-registry.schema.json`), Managed-Policy-Namespace `aiSiteShield`. Tests: `tests/shared/ai-site-shield/`.

Nicht umgesetzt: DNR-Permission und Verdrahtung in der Extension, Interstitial-Seite, Sync-Scheduler, Crawler-/Registry-Dienst, Paket-Transport. Der NMH-Pack-Envelope ist strikt `company-secrets`; der Manifest-Transport braucht ein eigenes Paket oder eine Host-Erweiterung.

### 8.3 Schritte bis Pilot

| # | Schritt | Exit-Kriterium |
|---|---|---|
| 8.1 | Extension-Verdrahtung in vier kleinen PRs | block/warn unterscheidbar, Tests grün, beide Manifeste geprüft |
| 8.2 | Registry-Dienst mit Postgres | Crawl/Import, Dedupe auf eTLD+1, versionierte Registry |
| 8.3 | Signierter Manifest-Transport | Manifest signiert und im Client verifiziert; Idempotenz |
| 8.4 | Canary 1 % → 10 % → 100 % | P3-Abnahme: 14 Tage zweimal täglicher Sync ohne Rollback |
| 8.5 | Rollback-Drill | RTO < 30 min dokumentiert |
| 8.6 | Vier-Augen-Prinzip | Reviewer ≠ Signer für Tier 0/1 und jede Manifest-Signierung |

Metriken/Schwellen (Rollback): Sync-Frische ≥ 99 % (< 95 %), Fehlerrate < 0,5 % (> 2 %), FP-Meldungen < 10/Woche (> 50), Rollbacks ≤ 1/Monat (> 3), Override-Quote < 5 % (> 20 %). Aufbewahrung: Manifeste 180 Tage, Evidenz 90 Tage, signierte Release-Artefakte dauerhaft.

---

## 9. Anonymisiertes Management-Reporting (Stand 17.12.2026)

Eigenständiger Strang neben den drei Grenzen oben und dem KI Blocker: Management-Kennzahlen der Produktfamilie ausschließlich als Aggregate – verrauscht (Laplace), gebucketet, mit k-Suppression, ohne Inhalte, ohne Geräte-IDs.

### 9.1 Umfang

- **Metriken** (`src/shared/reporting/metric-catalog.ts`): 10 Metriken – `installations_active`, `activation_rate`, `protected_values`, `company_rule_effectiveness`, `false_positive_rate`, `policy_enforcement`, `ai_blocker_effect`, `latency_reliability`, `retention`, `audit_integrity` – über die Varianten browser, mcp, vscode, gateway und ai-blocker.
- **Schutz** (`privacy.ts`): Laplace-Rauschen, Bucketing, k-Suppression, ε-Komposition.
- **Perioden** (`suppression.ts`): komplementäre Suppression und Carry-Forward über Berichtsperioden.
- **Aggregation** (`secure-aggregation.ts`): additive Secret Shares; keine Geräte-IDs.
- **Ausgabe** (`management-report.ts`): `buildManagementReport`, `renderManagementReport`; Schema `schemas/management-report.schema.json`.

### 9.2 Parameter

| Parameter | Wert |
|---|---|
| k-Schwelle | Default 20, harte Untergrenze 5 |
| ε | 0,1 je Metrik; das Budget wird je Metrik einmal pro Report berechnet |
| Retention | 13 Monate für Aggregate; keine Rohbeiträge |

### 9.3 Interface-Regeln

Mockup: `docs/management/management-reporting-dashboard.html`. Feste Karten je Metrik; Filter nur oberhalb der k-Schwelle; unterdrückte Zellen als „<k“; kein Drill-down unter k; kein Export kleiner Zellen; sichtbares ε-Budget und Stand-Datum.

### 9.4 Tests und Dokumente

23 Tests in 4 Suiten (privacy 6, management-report 8, suppression 4, secure-aggregation 5); Gesamtsuite 2283 Tests grün; `tsc` clean. Metrik-Spezifikation: `docs/management/management-reporting-katalog.md`; Partner-Testanleitung: `docs/release/management-reporting-partner-test-guide.md`.

### 9.5 Ehrlicher Status

Die Reporting-Engine ist fertig und testbar. Noch offen: echte Telemetrie-Erfassung in den Produkten, Aggregations-Server, Verwaltungs-UI in der Konsole (bisher Mockup), DPIA/Betriebsvereinbarung. Kein GA-Termin.
