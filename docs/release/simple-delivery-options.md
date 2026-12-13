# Einfache Lieferwege ohne eigenen Server

Zwei kostenlose Varianten für den Versand der Testpakete, wenn kein eigener
Server betrieben werden soll.

---

## Variante A: Gehostete Send-Instanz

**Was das ist:** Send ist Open Source (Firefox-Send-Fork). Statt einer eigenen
Instanz nutzt man eine öffentlich betriebene Instanz. Die Verschlüsselung
passiert im Browser; der Server speichert nur Chiffrat. Der Schlüssel steckt
im URL-Fragment und wird nicht an den Server übertragen.

**Wichtig:** Die Instanz gehört einem fremden Betreiber. Metadaten (IP,
Zeitpunkt, Größe) sind dort sichtbar, und Verfügbarkeit sowie Limits können
sich ändern. Für Demo-Pakete mit synthetischen Daten ist das vertretbar.

### Schritt für Schritt (kostenlos)

1. `https://send.vis.ee` im Browser öffnen (Referenz-Instanz; falls nicht
   erreichbar, auf der Projektseite nach einer alternativen Instanz suchen).
2. Datei auswählen (die ZIP-Datei).
3. Ablaufzeit setzen (z. B. 7 Tage), Download-Limit (z. B. 5) und optional
   ein Passwort.
4. Hochladen und den erzeugten Link kopieren.
5. **Link per E-Mail** senden, **Passwort per WhatsApp**.
6. Empfänger öffnet den Link, gibt das Passwort ein und lädt herunter.
7. SHA-256-Prüfsumme vergleichen.

**CLI-Alternative:** `ffsend` (ffsend.timvisee.com) kann Dateien ebenfalls an
eine Send-Instanz schicken; die genauen Flags stehen in `ffsend upload --help`.

**Grenzen:** Kein Konto, kein Audit-Trail, keine Garantie. Keine echten
Geheimnisse hochladen. Der Betreiber kann die Datei nicht lesen, aber
Metadaten sehen.

---

## Variante B: Verschlüsseltes ZIP + Cloud

**Was das ist:** Die Datei wird vor dem Upload mit einem starken Passwort
verschlüsselt (7-Zip, AES-256). Danach kann sie in jede Cloud
(Dropbox, Box, OneDrive, Google Drive) – der Link allein ist nutzlos.

### Schritt für Schritt

**Windows:**
1. [7-Zip](https://7-zip.org/) installieren (kostenlos, Open Source).
2. Ordner/Datei rechtsklicken → **7-Zip → Add to archive**.
3. Format **7z**, Verschlüsselung **AES-256**, Passphrase eingeben,
   **Encrypt file names** aktivieren.
4. Die entstandene `.7z` in die Cloud hochladen und einen Leselink teilen.
5. Link und Prüfsumme per E-Mail senden, Passphrase per WhatsApp.

**macOS (Kommandozeile):**
```bash
brew install sevenzip
7zz a -p -mhe=on privacy-guardrail-test.7z privacy-guardrail-enterprise-0.6.0-dev.zip
shasum -a 256 privacy-guardrail-test.7z
```
`-p` fragt nach der Passphrase; `-mhe=on` verschlüsselt auch die Dateinamen.
Zum Entpacken: `7zz x privacy-guardrail-test.7z` (oder Keka/The Unarchiver).

### Passphrase

- 4–6 zufällige Wörter oder mindestens 20 Zeichen.
- Nicht wiederverwenden, nicht in derselben E-Mail wie den Link schicken.
- Über WhatsApp, Signal oder Telefon übermitteln.

### Prüfsumme

Die Prüfsumme der **verschlüsselten** `.7z` in der E-Mail mitschicken; so kann
der Empfänger den Download prüfen, bevor er das Passwort eingibt. Optional
zusätzlich die Prüfsumme der inneren ZIP-Datei.

---

## Welche Variante wann?

| Situation | Empfehlung |
| --- | --- |
| Cloud-Anbieter bietet Passwort + Ablaufdatum | Einfacher Link, kein zusätzliches ZIP-Passwort |
| Cloud-Anbieter bietet nur einen offenen Link | **Variante B** (verschlüsseltes ZIP) |
| Kein Cloud-Konto, aber E2E gewünscht | **Variante A** (gehostete Send-Instanz) |
| Höchste Vertraulichkeit, beide technisch | OnionShare oder Magic Wormhole |

In allen Fällen gilt: **Link und Passwort getrennt übermitteln** und nur
synthetische Testdaten versenden.
