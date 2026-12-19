<!-- doc-face: external -->

# Privacy Guardrail für VS Code – Testanleitung für Kunden und Partner

Stand: 2026-12-13 · Version 0.1.0 · Pre-Release

Diese Anleitung beschreibt, wie Sie die VS-Code-Erweiterung lokal installieren und
testen. Es ist eine Vorabversion (Developer Preview), keine Marketplace-Version.

**Einordnung in die Produktfamilie:** Das neueste Produkt ist der **KI Blocker**
(intern: AI Site Shield). Er soll KI-Verzeichnisse und KI-Wrapper blockieren oder
warnen, steht aber erst am P0/P1-Fundament (Pilot, kein GA) und ist nicht Teil
dieses VSIX. Diese Anleitung betrifft ausschließlich die VS-Code-Extension.

## 1. Voraussetzungen

- VS Code **1.102.0 oder neuer** (`code --version`).
- Betriebssystem: macOS wurde verifiziert; Windows und Linux sind ungetestet.
- Die Datei `privacy-guardrail-vs-0.1.0.vsix` (ca. 5 MB).
- Keine Internetverbindung nötig – die Erweiterung arbeitet lokal.
- Verwenden Sie nur Testdaten, keine Produktivdaten.

## 2. Installation

### Variante A – über die Oberfläche

1. VS Code öffnen.
2. In der Seitenleiste das Extensions-Symbol anklicken.
3. Oben rechts im Extensions-Panel das `…`-Menü öffnen.
4. **Install from VSIX…** wählen.
5. `privacy-guardrail-vs-0.1.0.vsix` auswählen.
6. Nach der Installation das Fenster neu laden (**Developer: Reload Window**).

### Variante B – über die Kommandozeile

```bash
code --install-extension /pfad/zu/privacy-guardrail-vs-0.1.0.vsix
```

Prüfen:

```bash
code --list-extensions | grep privacy-guardrail
# privacy-guardrail-dev.privacy-guardrail-vs
```

## 3. Erste Schritte

1. Einen Testordner mit einigen Dateien öffnen (oder den Workspace auswählen,
   der getestet werden soll).
2. Command Palette (`Cmd/Ctrl+Shift+P`) öffnen.
3. Verfügbare Befehle:
   - **Privacy Guardrail: Scan Workspace** – scannt die Dateien des Workspace.
   - **Privacy Guardrail: Install Copilot Hook (consent)** – optional, fragt
     vorher ausdrücklich nach Zustimmung.
   - **Privacy Guardrail: Install Pre-Commit Check (consent)** – optional,
     ebenfalls nur mit Zustimmung.
4. Ergebnisse erscheinen im Problems-Panel; bei unterstützten Funden bietet
   VS Code einen Quick Fix an.

### Einstellungen

| Einstellung | Bedeutung |
| --- | --- |
| `privacyGuardrail.minConfidence` | Mindest-Score, ab dem ein Fund gemeldet wird |
| `privacyGuardrail.enforcementMode` | Wie Funde gemeldet werden (Modus) |

## 4. Was getestet werden soll

- Erkennung typischer Werte in Dateien: E-Mail, Telefon, IBAN, Kreditkarte, IP.
- Quick Fix / Redaktion eines Fundes.
- Verhalten bei großen Dateien und vielen Funden.
- Verhalten ohne Internetverbindung.
- Die optionalen Gated-Installer: Abbruch ohne Zustimmung, Backup der
  bestehenden Einstellungen, keine Änderung an unlesbaren Konfigurationen.

## 5. Erwartetes Verhalten und Grenzen

- Die Erweiterung ist **assistiv**: Sie meldet Funde und bietet Korrekturen an,
  sie blockiert Editor oder Agenten nicht.
- Erkennung nutzt Regex- und Firmenregeln; NER (Personen, Organisationen, Orte)
  ist in der gebündelten Runtime optional und in der Erweiterung nicht
  aktiviert.
- Nur die dokumentierten Befehle und Einstellungen werden unterstützt.
- Keine Zertifizierung, keine Aussage über vollständige Erkennung.

## 6. Deinstallation

```bash
code --uninstall-extension privacy-guardrail-dev.privacy-guardrail-vs
```

## 7. Rückmeldung

Bitte melden Sie:

- VS-Code-Version, Betriebssystem und Erweiterungsversion,
- Schritte zur Reproduktion,
- erwartetes und tatsächliches Verhalten,
- Screenshot oder Konsolen-Log **ohne sensible Werte**.

Fügen Sie keine echten personenbezogenen Daten in Fehlerberichte oder
Screenshots ein.

## 8. Neu bauen (für Entwickler)

```bash
npm run package:vs
# erzeugt vs-plugin/privacy-guardrail-vs-0.1.0.vsix
```

Weitere Grenzen und geplante Lösungen stehen in
`docs/developer/vscode-extension-limitations.md`.
