<!-- doc-face: external -->

# Privacy Guardrail — Testanleitung für Partner (MCP-Server und VS-Code-Extension)

Diese Anleitung hat zwei unabhängige Teile: Teil 1 beschreibt, wie Sie den
Privacy-Guardrail-MCP-Server in Ihren MCP-fähigen KI-Agenten einbinden und mit
synthetischen Testdaten prüfen. Teil 2 beschreibt die zugehörige
VS-Code-Extension. Sie können einen oder beide Teile testen.

Der Server läuft lokal auf Ihrem Rechner über stdio und baut keine
Netzverbindung auf. Er ist eine Assistenz, kein Gate: Er stellt Werkzeuge
bereit, die Ihr Agent aufrufen kann; ob er sie aufruft, entscheidet der Agent
bzw. Sie. Dasselbe gilt für die Extension: Sie markiert Fundstellen und bietet
Ersetzungen an, sie verhindert nichts.

## Was Sie bekommen

- den Tarball `privacy-guardrail-mcp-0.1.0.tgz` (npm-Paket; kein
  Registry-Konto nötig) für Teil 1,
- die VS-Code-Extension `privacy-guardrail-vs-0.1.0.vsix` für Teil 2 (nur
  relevant, wenn Sie VS Code nutzen; kein Marketplace-Konto nötig),
- diese Testanleitung,
- die SHA-256-Prüfsummen des Tarballs und der VSIX in der Übergabenachricht.

Der Tarball enthält den ausführbaren Server (`bin/`, `dist-mcp/`), die
Erkennungs-Engine (`engine/`), den optionalen Hook-Installer für Claude Code
(`install/`, `src/hook/`) sowie eine Referenz in deutscher Sprache
(`README.md`) und die Lizenzdateien (`LICENSE`, `NOTICE`, Apache-Lizenz 2.0).

## Voraussetzungen

- Node.js 20 oder neuer (`node --version`).
- Ein MCP-fähiger Client, der lokale stdio-Server starten kann.
- Etwa 30 Minuten für Installation und Test-Szenarien.

## Installation

1. Prüfen Sie die Prüfsumme des Tarballs. Der Wert muss mit der Angabe in
   Ihrer Übergabenachricht übereinstimmen:

   ```bash
   shasum -a 256 privacy-guardrail-mcp-0.1.0.tgz
   ```

   Unter Windows PowerShell: `Get-FileHash privacy-guardrail-mcp-0.1.0.tgz`.

2. Installieren Sie das Paket — entweder global:

   ```bash
   npm install -g ./privacy-guardrail-mcp-0.1.0.tgz
   ```

   oder in ein Testprojekt (empfohlen, lässt sich einfach wieder entfernen):

   ```bash
   mkdir partner-test && cd partner-test && npm init -y
   npm install ../privacy-guardrail-mcp-0.1.0.tgz
   ```

   Bei Installation im Projekt liegt das Startprogramm unter
   `node_modules/.bin/privacy-guardrail-mcp`.

## Server in Ihren MCP-Client einbinden (generisch)

Jeder MCP-fähige Client verlangt für einen lokalen stdio-Server drei Angaben:
Programm (command), optional Argumente (args) und optional
Umgebungsvariablen (env). Der Server braucht keine Argumente. Nach einer
Änderung an der Konfiguration gilt, was die Dokumentation Ihres Clients
vorschreibt (meist Neustart oder erneutes Laden).

Beispiel nach globaler Installation:

```json
{
  "command": "privacy-guardrail-mcp",
  "env": {}
}
```

Beispiel bei Installation im Testprojekt:

```json
{
  "command": "node",
  "args": ["node_modules/privacy-guardrail-mcp/bin/pge-mcp.js"]
}
```

Client-Beispiele (maßgeblich ist jeweils die Dokumentation Ihres Clients):

| Client | Konfigurationsort | Eintrag (Beispiel) |
|---|---|---|
| OpenCode | `~/.config/opencode/opencode.json` (global) oder `opencode.json` im Projekt | unter `mcp.servers`: `{"privacy-guardrail": {"type": "local", "command": ["privacy-guardrail-mcp"]}}` |
| Claude Desktop | `claude_desktop_config.json` | unter `mcpServers`: `{"privacy-guardrail": {"command": "privacy-guardrail-mcp", "env": {}}}` |
| Claude Code | `.mcp.json` im Projekt | unter `mcpServers`: `{"privacy-guardrail": {"command": "privacy-guardrail-mcp", "env": {}}}` |

Nach dem Start sollte Ihr Client vier Werkzeuge des Servers anzeigen
(siehe nächster Abschnitt). OpenCode übernimmt Konfigurationsänderungen ohne
Neustart; andere Clients verlangen je nach Version einen Neustart.

## Umgebungsvariablen (optional)

Alle Variablen sind optional; der Test läuft mit den Standardwerten.

| Variable | Zweck | Standard |
|---|---|---|
| `PG_MCP_POLICY` | Inline-JSON der Policy (`enforcementMode`, `minConfidence`, `companyRules`) — eine einzeilige JSON-Zeichenkette im Wert, kein Dateipfad | keine |
| `PG_MCP_MAX_TEXT_BYTES` | Maximale Textgröße für `scan_text` | 1 MiB (1048576 Bytes) |
| `PG_MCP_MAX_FILE_BYTES` | Maximal gelesene Bytes je Datei in `scan_files` | 1 MiB |
| `PG_MCP_SCAN_BUDGET_MS` | Zeitbudget für einen Scan | 5000 ms |
| `PG_MCP_NER` | Namenserkennung: `fixture` oder `transformers`; ohne bleibt sie aus | aus |
| `PG_MCP_ASSET_ROOT` | Verzeichnis mit `models/` für die Namenserkennung | aktuelles Verzeichnis |
| `PG_MCP_LOG_FILE` | Optionale Datei für Laufzeit-Zeilen (ohne Inhalte) | Standardfehlerkanal |
| `PG_MCP_WASM_DIR` | Engine-Verzeichnis; normalerweise nicht nötig | gebündelte `engine/` |

Weitere Variablen (u. a. für signierte Unternehmens-Regelpakete) beschreibt die
`README.md` im Paket; für den Test werden sie nicht benötigt.

## Die vier Werkzeuge

| Werkzeug | Zweck | Antwort enthält |
|---|---|---|
| `scan_text` | Text auf personenbezogene oder sensible Daten prüfen | Typ, Byte-Offsets, Score, Quelle, Anzahlen — nie die gefundenen Werte |
| `scan_files` | Bis zu 50 Dateien prüfen | je Datei: Anzahlen, gelesene Bytes, `truncated`-Hinweis — keine Dateiinhalte |
| `redact` | Gefundene Werte durch Platzhalter ersetzen | bearbeiteter Text mit `[EMAIL_1]`-artigen Platzhaltern und Ersetzungs-Anzahlen |
| `policy_check` | Entscheidung zu einem Text abfragen | Modus und Entscheidung (`allow`, `review`, `confirm`, `block`), Anzahlen, Begründungen — keine Werte |

## Testdaten

Legen Sie eine Datei `testdaten.txt` mit ausschließlich synthetischen Werten an:

```text
Kunde: Max Mustermann
E-Mail: max@example.com
IBAN: DE89 3704 0044 0532 0130 00
Telefon: +49 170 1234567
Kundennummer: KU-2026-0042
```

Verwenden Sie für alle Tests nur solche Beispieldaten — keine echten Kunden-,
Personal- oder Zugangsdaten.

## Test-Szenarien mit erwarteten Ergebnissen

**Szenario 1 — Verbindung.** Starten Sie den Server über Ihren Client.
Erwartet: Der Client zeigt vier Werkzeuge (`scan_text`, `scan_files`,
`redact`, `policy_check`).

**Szenario 2 — `scan_text`.** Übergeben Sie den Text der Testdaten.
Erwartet: `count: 3` mit je einer Fundstelle für EMAIL, IBAN und PHONE; jede
Fundstelle mit Typ, `start`/`end`, Score und Quelle `regex`. `start`/`end`
sind Byte-Positionen (UTF-8); im Beispieldatensatz beginnt die E-Mail bei
Byte 30. Der Beispielname und die Beispiel-Kundennummer werden nicht erkannt:
Die Namenserkennung ist standardmäßig aus, und für die Kundennummer fehlt eine
eigene Regel. Keiner der Originalwerte darf in der Antwort erscheinen.

**Szenario 3 — `redact`.** Übergeben Sie denselben Text.
Erwartet: Der zurückgegebene Text enthält `[EMAIL_1]`, `[IBAN_1]` und
`[PHONE_1]`, mit drei Ersetzungen. Derselbe Wert im selben Text erhält
denselben Platzhalter. Name und Kundennummer bleiben unverändert (siehe
Szenario 2).

**Szenario 4 — `policy_check`.** Übergeben Sie den Text mit
`enforcementMode: "block"`. Erwartet: Entscheidung `block`; die Begründungen
nennen nur Typen und Anzahlen, keine Werte. Ohne `enforcementMode` gilt der
Standardmodus (`review` bei Fundstellen, `allow` ohne Fundstellen). Lässt man
den Text weg, meldet das Werkzeug nur den konfigurierten Modus.

**Szenario 5 — `scan_files`.** Übergeben Sie den Pfad zu `testdaten.txt`.
Erwartet: je Datei drei Fundstellen (EMAIL, IBAN, PHONE), gelesene Bytes
(Beispieldatei: 132), `truncated: false` — und keinerlei Dateiinhalt in der
Antwort.

**Szenario 6 — Empfindlichkeit.** Wiederholen Sie Szenario 2 mit
`minConfidence: 0.1` und danach `minConfidence: 0.9`.
Erwartet: mehr Fundstellen (mit mehr möglichen Fehltreffern) bzw. weniger
Fundstellen. Die Schwelle steuert Empfindlichkeit und Fehlerrate gemeinsam.

**Szenario 7 — eigene Regel (optional).** Übergeben Sie `scan_text` oder
`redact` zusätzlich eine Beispielregel:

```json
{
  "companyRules": [
    {
      "id": "kundennummer-beispiel",
      "pattern": "KU-[0-9]+-[0-9]+",
      "entity_type": "INTERNAL_REF",
      "replacement": "[KUNDENNUMMER_1]",
      "priority": 100,
      "source": "company-secret"
    }
  ]
}
```

Erwartet: Die Kundennummer wird als `INTERNAL_REF` gefunden; `redact` ersetzt
sie durch den definierten Platzhalter.

## Was nicht passieren darf

- Originalwerte (E-Mail, IBAN, Telefonnummer) in irgendeiner Antwort.
- Originalwerte in Meldungen der Extension (Wellenlinien-Hinweis,
  Statusleiste, Ausgabekanal, Quick-Fix-Text).
- Dateiinhalte in `scan_files`-Antworten oder in der Workspace-Zusammenfassung
  der Extension.

Tritt einer dieser Fälle auf, brechen Sie den Test ab und melden Sie ihn Ihrer
Ansprechperson.

## Feedback-Protokoll

Bitte senden Sie Ihrer Ansprechperson eine Rückmeldung in dieser Form:

| Nr. | Szenario | erwartet | beobachtet | Client + Version | OK / Abweichung |
|---|---|---|---|---|---|
| 1 | … | … | … | … | … |

Nutzen Sie dieselbe Tabellenform für die Szenarien aus Teil 2 (VS1–VS7).
Zusätzlich hilfreich: Betriebssystem, Node- und VS-Code-Version, ob die
Installation der Anleitung folgte oder abwich. Verwenden Sie in Rückmeldungen
ausschließlich die synthetischen Testdaten; fügen Sie keine echten Daten bei.

## Grenzen

- Der Server ist eine Assistenz, kein Gate: Er blockiert nichts von sich aus;
  `policy_check` meldet nur eine Entscheidung. Ob der Agent die Werkzeuge
  aufruft, entscheidet der Agent bzw. dessen Konfiguration.
- Die Namenserkennung ist aus: Personen- und Organisationsnamen werden ohne
  eigene Regel nicht erkannt.
- Regex-Erkennung hat falsche Positive und falsche Negative; die Schwelle
  (`minConfidence`) steuert beides.
- Grenzen je Aufruf: 1 MiB Text, 1 MiB je Datei, 50 Pfade, 5000 ms Budget.
- Positionsangaben sind Byte-Offsets (UTF-8), keine Zeichenpositionen.
- Der optionale Claude-Code-Hook verlangt ein separat übergebenes `pgscan`-
  Programm und die Variable `PGSCAN_PATH`. Solange Sie kein `pgscan` erhalten
  haben, installieren Sie den Hook nicht; ohne die Variable verweigert der
  Hook jedes überwachte Werkzeug (fail-closed).
- Der Server greift nicht auf das Netz zu und schreibt keine Textinhalte in
  Protokolle.

## Troubleshooting

| Symptom | mögliche Ursache | Abhilfe |
|---|---|---|
| Server startet nicht | Node älter als 20; Programm-Pfad in der Client-Konfiguration falsch | `node --version`; Pfad prüfen; bei Projektinstallation `node` + `bin/pge-mcp.js` als Argument angeben |
| Werkzeuge fehlen im Client | Konfiguration im falschen Schema oder Client nicht neu geladen | Tabelle oben beachten; Client-Konfiguration neu laden bzw. Client neu starten |
| Fehler zur Engine | Installation unvollständig | Paket neu installieren; `engine/` muss im Paket neben `bin/` liegen |
| `scan_files` ohne Ergebnis | Pfad falsch, Datei über 1 MiB oder Budget überschritten | Pfad prüfen; `truncated`-Hinweis in der Antwort lesen; Grenzen beachten |
| Keine Fundstellen trotz Daten | Schwelle zu hoch; Namen ohne eigene Regel | `minConfidence` senken (z. B. 0,1); für Namen eine Regel anlegen |
| Zeilen wie `[pg-mcp] perf …` im Log | Laufzeit-Protokoll des Servers | normal; enthält keine Inhalte; mit `PG_MCP_LOG_FILE` optional in eine Datei lenkbar |

## Deinstallation

```bash
npm uninstall -g privacy-guardrail-mcp
```

Bei Projektinstallation: `npm uninstall privacy-guardrail-mcp` im Projekt.
Entfernen Sie danach den Server-Eintrag aus der Konfiguration Ihres Clients
und laden Sie den Client neu. Falls Sie den optionalen Hook installiert
hatten: Der Installer legt ein Backup der Einstellungsdatei an; entfernen Sie
den Hook-Eintrag aus der Claude-Code-Einstellungsdatei.

## Teil 2 — VS-Code-Extension

### Was die Extension tut

Die Extension läuft lokal in VS Code und baut keine Netzverbindung auf. Sie
nutzt dieselbe Erkennungs-Engine wie der Server aus Teil 1.

- Fundstellen beim Öffnen und Speichern als gelbe Wellenlinie; der Hinweis
  nennt nur Typ und Score (z. B. „PII erkannt: EMAIL (score …)“), nie den Wert.
- Quick-Fix „Ersetze mit [EMAIL_1]“: ersetzt die Fundstelle durch einen
  typisierten Platzhalter; derselbe Wert erhält denselben Platzhalter.
- Kommando „Privacy Guardrail: Scan Workspace“: prüft den Workspace
  (maximal 200 Dateien, je 1 MiB, 10 Sekunden Budget) und schreibt eine
  Zusammenfassung mit Zählern in den Ausgabekanal „Privacy Guardrail“ —
  ohne Dateiinhalte.
- Beim Einfügen wird eine redigierte Variante angeboten („Privacy Guardrail:
  Einfügen mit N Platzhalter(n)“), best-effort: das normale Einfügen bleibt
  immer möglich.
- Registriert die vier Werkzeuge aus Teil 1 für GitHub Copilot, sofern Ihre
  VS-Code-Version die MCP-Schnittstelle bereitstellt.
- Assistenz, kein Gate: Im Editor wird nichts blockiert; der Modus `block`
  färbt Fundstellen nur als Fehler.
- Zwei optionale Installationshilfen (Copilot-Hook, Pre-Commit-Check): Für
  den Test bewusst nicht verwenden — siehe Grenzen.

### Voraussetzungen

- VS Code 1.102 oder neuer.
- Etwa 15 Minuten für Installation und Szenarien.

### Installation

1. Prüfen Sie die Prüfsumme der VSIX (Wert aus Ihrer Übergabenachricht):

   ```bash
   shasum -a 256 privacy-guardrail-vs-0.1.0.vsix
   ```

   Unter Windows PowerShell: `Get-FileHash privacy-guardrail-vs-0.1.0.vsix`.

2. Installieren Sie die Extension — im Terminal:

   ```bash
   code --install-extension privacy-guardrail-vs-0.1.0.vsix
   ```

   oder in VS Code: Befehlspalette (macOS: Cmd+Shift+P, Windows/Linux:
   Strg+Shift+P) → „Extensions: Install from VSIX…“ → Datei wählen.

3. Laden Sie danach das Fenster neu („Developer: Reload Window“). In der
   Erweiterungsliste steht „Privacy Guardrail“ 0.1.0.

Die Extension steht nicht im Marketplace. Updates erhalten Sie als neue
VSIX-Datei: alte Version deinstallieren, neue installieren.

### Konfiguration

| Einstellung | Werte | Standard | Wirkung |
|---|---|---|---|
| `privacyGuardrail.minConfidence` | 0 bis 1 | 0,5 | Mindest-Score, ab dem eine Fundstelle gemeldet wird |
| `privacyGuardrail.enforcementMode` | `assistive`, `warn`, `block` | `assistive` | `assistive`/`warn`: gelbe Warnungen; `block`: rote Fehler — blockiert nichts |

### Testdaten

Verwenden Sie denselben synthetischen Datensatz wie in Teil 1 (Abschnitt
„Testdaten“), hier als Datei `testdaten.md`.

### Test-Szenarien mit erwarteten Ergebnissen

**VS1 — Fundstellen beim Öffnen.** Öffnen Sie `testdaten.md` und warten Sie
kurz. Erwartet: drei gelbe Wellenlinien (EMAIL, IBAN, PHONE); rechts unten in
der Statusleiste „Privacy Guardrail: 3“; der Hinweis über einer Markierung
nennt Typ und Score, nie den Originalwert. Name und Kundennummer bleiben
unmarkiert (Namenserkennung aus, keine eigene Regel).

**VS2 — Quick-Fix.** Setzen Sie den Cursor in eine Markierung und öffnen Sie
die Quick-Fix-Auswahl (macOS: Cmd+., Windows/Linux: Strg+.).
Erwartet: „Privacy Guardrail: Ersetze mit [EMAIL_1]“ (je Markierung der
passende Platzhalter, z. B. `[IBAN_1]`). Ausführen ersetzt genau diese
Fundstelle.

**VS3 — Modus `block`.** Setzen Sie `privacyGuardrail.enforcementMode` auf
`block`. Erwartet: die Markierungen werden rot dargestellt (Fehler); Speichern
und Bearbeiten bleiben uneingeschränkt möglich. Stellen Sie danach
`assistive` wieder her.

**VS4 — Einfügen mit Platzhaltern.** Kopieren Sie den Testdaten-Block und
fügen Sie ihn in eine leere Datei ein; wählen Sie im Einfüge-Widget
„Privacy Guardrail: Einfügen mit 3 Platzhalter(n)“.
Erwartet: eingefügt wird der Text mit `[EMAIL_1]`, `[IBAN_1]`, `[PHONE_1]`.
Das Widget erscheint nur bei erkannten Fundstellen und mit kurzer Verzögerung;
das normale Einfügen bleibt Standard (best-effort).

**VS5 — Workspace-Scan.** Befehlspalette → „Privacy Guardrail: Scan
Workspace“. Erwartet: der Ausgabekanal „Privacy Guardrail“ öffnet sich mit
einer Zusammenfassung (Datei- und Fundstellen-Zähler, Typverteilung,
`partial`/`skipped`-Hinweise) — ohne Dateiinhalte und ohne Werte.

**VS6 — Negative Kontrolle.** Öffnen Sie eine Datei ohne Testdaten.
Erwartet: keine Markierungen; die Statusleiste zeigt „Privacy Guardrail“ ohne
Zahl.

**VS7 — Copilot-MCP (optional, nur mit GitHub Copilot).** Starten Sie einen
neuen Agent-Chat. Erwartet: der MCP-Server „Privacy Guardrail“ bietet
dieselben vier Werkzeuge wie in Teil 1. Installieren Sie die angebotenen
Gates (Copilot-Hook, Pre-Commit-Check) nicht: Sie benötigen ein separat
übergebenes `pgscan`-Programm; ohne die Variable `PGSCAN_PATH` verweigern sie
jede überwachte Aktion (fail-closed).

### Grenzen der Extension

- Assistiv: Im Editor wird nichts blockiert; `block` ändert nur die
  Darstellung.
- Die Namenserkennung ist aus: Personen- und Organisationsnamen werden ohne
  eigene Regel nicht erkannt.
- Einfügen ist best-effort: Wege wie „Einfügen ohne Formatierung“,
  Terminal-Eingaben und die System-Zwischenablage liegen außerhalb.
- Workspace-Scan: maximal 200 Dateien, 1 MiB je Datei, 10 Sekunden Budget;
  Binärdateien werden übersprungen, die Ignorierregeln des Workspace werden
  berücksichtigt.
- Bei großen Dateien ist der Scan beim Speichern spürbar (die Laufzeit wächst
  mit Größe und Fundanzahl).
- Die Extension greift nicht auf das Netz zu und schreibt keine Textinhalte in
  Protokolle.
- Kein Marketplace-Eintrag: Es gibt kein automatisches Update; jede neue
  Version wird als VSIX übergeben.

### Troubleshooting

| Symptom | mögliche Ursache | Abhilfe |
|---|---|---|
| Extension erscheint nicht | Fenster nach der Installation nicht neu geladen | „Developer: Reload Window“ ausführen; Erweiterungsliste prüfen |
| VSIX-Installation wird abgelehnt | VS Code älter als 1.102 | VS Code aktualisieren; `code --version` zeigt die Version |
| Keine Markierungen trotz Testdaten | Datei über 1 MiB, Binärdatei oder Schwelle zu hoch | `privacyGuardrail.minConfidence` prüfen (zum Test z. B. 0,1); kleinere Textdatei verwenden |
| Einfüge-Widget ohne Guardrail-Eintrag | erscheint nur bei erkannten Fundstellen, mit kurzer Verzögerung | Testdaten-Block aus Teil 1 kopieren, kurz warten |
| Statusleiste ohne Zahl | aktiver Editor ohne Fundstellen | VS1 mit der Testdatei prüfen |

### Deinstallation

```bash
code --uninstall-extension privacy-guardrail-dev.privacy-guardrail-vs
```

oder in der Erweiterungsliste: „Privacy Guardrail“ → Zahnradsymbol →
„Deinstallieren“. Falls Sie ein Gate installiert hatten, entfernen Sie die
geschriebenen Dateien (u. a. `.privacy-guardrail/pre-commit.mjs`) manuell.

## Lizenz und Weitergabe

Server und Extension werden unter der Apache-Lizenz 2.0 übergeben; `LICENSE`
und `NOTICE` liegen beiden Paketen bei und sind bei Weitergabe mitzugeben.
Änderungen an den Paketen sind zulässig; benennen Sie Ihre geänderte Fassung
als solche.

## Fragen

Für Rückfragen zur Installation, zu neuen Versionen, zum Feedback-Protokoll
oder zur Freigabe weiterer Personen wenden Sie sich an die Ansprechperson, die
Ihnen den Tarball übergeben hat.
