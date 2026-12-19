<!-- Begleitblatt für Partnertests; wird ohne Repository-Zugang verschickt. -->
# Privacy Guardrail — Kurzanleitung für den Praxistest

## Company Secrets im Partnertest

Company Secrets ist die zentrale Enterprise-Funktion: signierte Firmenregeln (Ed25519, Schema v2) werden zentral ausgerollt (Intune, MSI oder Offline-Bundle) und können per Vier-Augen-Prinzip freigegeben, rotiert, zurückgerollt oder per Kill-Switch gestoppt werden. Das Audit ist metadata-only (Hash-Kette, HMAC, optional SIEM). Beim Testen keine Produktionsdaten verwenden; das Paste-Gate ist fail-closed.

Stand: Dezember 2026, Version 0.6.0 (Public Beta). Danke, dass Sie mittesten.

## Was das Werkzeug tut — und was ehrlich nicht

Privacy Guardrail prüft Text, den jemand in einen KI-Chat einfügen will, auf
personenbezogene Daten und auf Firmenkennungen, zeigt die Funde an und ersetzt sie auf
Bestätigung durch Platzhalter. Die Antwort des KI-Dienstes kann im Browser rückübersetzt
werden, so dass die echten Werte nie beim Anbieter landen müssen. **Alles läuft lokal in
Ihrem Browser: Inhalte verlassen das Gerät nicht, es gibt kein Hersteller-Backend, und das
lokale Prüfprotokoll speichert nur Ereignisdaten (Zeit, Art, Anzahl), nie Inhalte.**

Grenzen, die Sie kennen sollten, bevor Sie testen: Es ist eine Beta und ein Hilfsmittel,
kein zertifiziertes Compliancesystem. Es schützt das Einfügen von Text; getippter Text und
per Drag-and-Drop gezogene Dateien sind bewusst nicht abgedeckt. Die Erkennung kann Fehler
machen — genau Ihr Feedback dazu ist der Grund für diesen Test. Die Enterprise-Installation
läuft unter Windows; die Browser-Erweiterung selbst ist plattformneutral.

## Was Sie erhalten haben

Ein Installationsbündel mit: dem Host-Programm samt Installationsskripten, einem
signierten Beispiel-Regelwerk mit Schlüsseln, dem geprüften Erweiterungspaket, einer
Checksummen-Datei und einer Installationsanleitung (README-offline-install.md). Sie
brauchen zusätzlich nichts aus dem Internet.

Im Pilot-Bündel zusätzlich enthalten: die Registrierungsanleitung für den MCP-Server
sowie das Installationspaket der VS-Code-Extension (`.vsix`). Die zugehörigen
Praxistests stehen weiter unten in dieser Anleitung.

## Voraussetzungen

- Windows-Rechner (Windows 10 oder 11), Administratorrechte für die Installation
- Chrome oder Edge (Desktop)
- 60 bis 90 Minuten; ideal zwei bis drei Personen: eine, die KI-Chats im Arbeitsalltag
  nutzt, plus jemand aus der IT für die Installation
- Ein KI-Chat-Konto zum Testen — gern ein Testkonto
- **Regel: Nur synthetische Testdaten verwenden.** Nachfolgend finden Sie Beispieltexte;
  fügen Sie während des Tests keine echten personenbezogenen Daten, Kundendaten oder
  Passwörter ein.

## Schritt 1 — Installation (etwa 15 Minuten, IT)

1. Das Bündel entpacken und die Checksummen prüfen (Befehle stehen in der
   README-offline-install.md im Bündel).
2. PowerShell als Administrator öffnen, in den Ordner `host` wechseln und das
   Installationsskript mit der Extension-Kennung aus der README ausführen.
3. Danach das Regelwerk mit dem Prüfbefehl verifizieren (steht ebenfalls in der README):
   er muss den Status „verified" zeigen.
4. Erweiterung laden: den Ordner `extension` entpacken, in Chrome/Edge
   `chrome://extensions` öffnen, Entwicklermodus aktivieren, „Entpackt laden" und den
   entpackten Ordner wählen. Icon anpinnen.
5. Kontrolle: Optionsseite öffnen. Die Karte für Firmenregeln muss das Beispiel-Regelwerk
   mit Kennung, Version, Anzahl aktiver Regeln und **Verified**-Signatur zeigen. Wenn das
   fehlt: bitte nicht weitertesten, sondern uns melden.

## Schritt 2 — Testszenarien (etwa 45 Minuten)

Nutzen Sie die Beispieltexte; fügen Sie eigene synthetische hinzu, die Ihrer
Arbeitsrealität ähneln (fiktive Namen, fiktive Projektcodes — nichts Echtes).

```text
Beispiel A: Bitte entwirf eine Antwort für Alex Rivera, E-Mail
alex.rivera@example.test, Rückruf +1 415 555 0134. Nenne die Testkarte
4111 1111 1111 1111 nur als Beispielswert.

Beispiel B: Unser Kunde Jordan Park, Kundennummer KUND-47110815,
Projekt SAMPLE-1024, erhält die Rechnung an jordan.park@example.test.
```

| Nr. | Szenario | Erwartetes Ergebnis |
|---|---|---|
| 1 | Beispiel A in den Chat-Input einfügen | Prüfung startet; Übersicht zeigt Name, E-Mail, Telefon, Kartennummer |
| 2 | Einen Fund bestätigen, einen ignorieren | Bestätigter wird Platzhalter, ignorierter bleibt im Text; Senden zeigt die bereinigte Fassung |
| 3 | Antwort des KI-Dienstes erhalten | Banner/Copy-Funktion übersetzt Platzhalter lokal zurück |
| 4 | Szenario 1 bis 3 auf einem zweiten Chat-Anbieter wiederholen | Gleicher Ablauf |
| 5 | Beispiel B einfügen | Firmenkennung (Kundennummer) wird erkannt — das Beispiel-Regelwerk schlägt zu |
| 6 | Einstellungen: Modus von „beratend" auf „warnen", dann „blockieren" stellen; je einmal einfügen | Warnung erscheint bzw. unverändertes Original wird gemäß Modus verweigert |
| 7 | Text auf einer Seite einfügen, die nicht unterstützt wird (z. B. ein beliebiges Suchfeld) | Keine Prüfung, kein Absturz; Status-Chip zeigt den Zustand |
| 8 | Optionsseite: Prüfprotokoll exportieren | Datei enthält Zeitstempel, Ereignisart, Anzahl — keine Inhalte |
| 9 | Optionsseite: Basisbegriffe nacheinander auf „Nur eigene Regeln", „10 Kernbegriffe" und „20 Begriffe" stellen | Auswahl bleibt gespeichert; bei verwalteter Richtlinie ist sie gesperrt („durch Administrator gesetzt"); nur generische `cs-`-Konzeptregeln ändern sich, Kundenregeln bleiben |

Hinweis zu Szenario 9: Die Auswirkung auf Konzeptregeln ist nur sichtbar, wenn
Regeln mit dem Präfix `cs-` geladen sind; Kundenregeln ohne diesen Präfix
bleiben in jeder Stufe aktiv.

Optional für IT (10 Minuten): die lokale SIEM-Weiterleitung in den Einstellungen aktivieren
und auf einen internen Test-Endpunkt zeigen lassen; beobachten, dass nach wie vor keine
Inhalte, sondern nur Ereignisdaten ankommen.

## Zusätzliche Praxistests für die Pilotform MCP-Server

**Nur mit Pilot-Bündel durchführbar.** Diese Pilotform meldet Coding-Agenten wie Claude
Code, Codex oder Cursor per Konfiguration vier lokale Werkzeuge: `scan_text`,
`scan_files`, `redact` und `policy_check`. Auch hier gilt die Regel von oben: nur
synthetische Testdaten.

1. Den MCP-Server nach der beiliegenden Registrierungsanleitung in Ihrem Agenten
   eintragen.
2. Das Werkzeug `scan_text` mit einem synthetischen Beispieltext aufrufen (z. B.
   Beispiel A aus Schritt 2).
3. Prüfen: Die Antwort zeigt Arten und Anzahl der Funde — aber nie den Originalwert
   selbst.

## Zusätzliche Praxistests für die Pilotform VS-Code-Extension

**Nur mit Pilot-Bündel durchführbar.** Auch hier gilt: nur synthetische Testdaten.

1. Die mitgelieferte `.vsix`-Datei in VS Code installieren (für die Copilot-Werkzeuge:
   VS Code ab Version 1.102).
2. Eine Datei mit synthetischen Werten anlegen (fiktive E-Mail-Adresse, fiktive IBAN),
   öffnen und speichern.
3. Prüfen: Das Problems-Panel zeigt die Funde, ohne die Originalwerte in den Meldungen
   zu wiederholen.
4. Quick-Fix ausführen: Die gefundenen Werte werden durch `[TYP_N]`-Platzhalter ersetzt.
5. Prüfen: GitHub Copilot listet die Werkzeuge zum Scannen, Redigieren und
   Richtlinien-Prüfen.

Optional, nur mit Ihrer ausdrücklichen Zustimmung (10 Minuten): den Copilot-Hook über
die Befehlspalette installieren und beobachten, wie die Übergabe eines synthetischen
Fundes der Stufe „hoch" an ein Werkzeug abgelehnt wird — die Begründung enthält nur
Metadaten, keine Inhalte.

## Ausblick: KI Blocker (neuestes Produkt)

Der **KI Blocker** (intern: AI Site Shield) ist das neueste Produkt der
Privacy-Guardrail-Familie. Er soll KI-Verzeichnisse und KI-Wrapper blockieren
oder warnen – Verzeichnisse und Aggregatoren eher warnen, Wrapper mit Upload-
oder Generierungsfunktion blockieren – damit Firmengeheimnisse und
personenbezogene Daten nicht an diese Oberflächen abfließen.

Stand: **P0/P1-Fundament, noch kein Pilot, kein GA.** Die Grundlagen (Registry-Validierung,
Einstufung von Fähigkeiten und Risikostufen, Policy-Auswertung, Erzeugung von
Blockierregeln als reine Logik, Canary-/Rollout-Logik, Seed-Katalog, Schema)
sind umgesetzt. Die Durchsetzung im Browser, eine Hinweisseite, der regelmäßige
Abgleich mit dem Verzeichnis und der Registry-Dienst fehlen noch. Deshalb ist
der KI Blocker in diesem Testpaket noch nicht testbar; bitte testen Sie
weiterhin die oben beschriebenen Formen. Wir melden uns, sobald eine
Pilotversion bereitsteht.

## Schritt 3 — Feedbackbogen (15 Minuten)

Bitte pro Tester ausfüllen und zurücksenden:

1. Umgebung: Windows-Version, Browser, KI-Anbieter, Installation über (MSI / Skript /
   beides)
2. Welche persönlichen Datenformen wurden **nicht erkannt**? (freie Liste, z. B.
   „Bankleitzahl fehlte")
3. Was wurde **fälschlich** als personenbezogen erkannt?
4. War die Übersicht der Funde verständlich? (1 = sofort, 5 = unklar)
5. Fühlte sich das Prüfen beim Einfügen schnell an? (1 = flüssig, 5 = störend)
6. Gab es Abstürze, Hänger oder Fehlerbilder? Bitte mit Schritten zum Nachvollziehen.
7. Würden Sie dieses Werkzeug im Arbeitsalltag eingeschaltet lassen? Warum (nicht)?
8. Welcher fehlende Erkennungstyp wäre für Ihren Alltag der wichtigste?
9. Welche der folgenden Ausbaustufen wäre Ihnen am wichtigsten? (Ranking: Berichte für
   Sicherheits-Teams / grafische Verwaltungsoberfläche / deutschsprachige Oberfläche /
   Erkennung in Excel-Tabellen / macOS-Installation)
10. Dürfen wir uns bei Rückfragen melden?

## Datenschutz für den Test

Der Test verarbeitet keine Inhalte bei uns; Herstellerseitig existiert kein Dienst, der
Daten von Ihnen empfängt. Das Prüfprotokoll liegt lokal und enthält keine Inhalte. Bitte
testen Sie ausschließlich mit synthetischen Daten. Falls Beschäftigte den Test im
beruflichen Kontext durchführen, empfehlen wir als höfliche Form eine kurze Info an die
arbeitnehmervertretende Person — eine Vorlage für eine spätere betriebliche Nutzung
können wir auf Wunsch beilegen. Für die Nutzung gelten die beiliegenden Nutzungsbedingungen
der öffentlichen Beta.

## Was Sie als Ergebnis haben

1. Eine belastbare Einschätzung, ob das Werkzeug in Ihrer Umgebung funktioniert — nicht
   nur unsere Messungen, sondern Ihre Praxis.
2. Ein Argumentblatt für Ihre eigene KI-Nutzungsrichtlinie: falls Sie eine haben wollen,
   zeigt der Test, an welchen Stellen dieses Werkzeug sie stützt.
3. Eine direkte Linie in die Entwicklung: Ihre Antworten zu Frage 8 und 9 entscheiden mit,
   was zuerst ausgebaut wird.

Rückfragen und Rücksendung an: [Kontakt einsetzen]. Vielen Dank!
