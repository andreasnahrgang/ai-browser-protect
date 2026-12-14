# Partner-Lieferung: Download über Send, Prüfung, Installation

Diese Unterlage begleitet den Versand der Privacy Guardrail Enterprise
Testpakete an Geschäftspartner und Testkunden. Sie ergänzt die ausführliche
Bedienungsanleitung `docs/release/developer-mode-test-guide.md`.

Der Versand läuft über die gehostete Send-Instanz **https://send.vis.ee**:
**Link per E-Mail, Passwort per WhatsApp, Prüfsumme in der E-Mail.**
Die Datei wird im Browser Ende-zu-Ende verschlüsselt; der Server speichert nur
Chiffrat.

## 1. Was Sie erhalten

- Einen **Download-Link** von `send.vis.ee`.
- Ein **Passwort** – aus Sicherheitsgründen über einen zweiten Kanal
  (WhatsApp, Signal oder Telefon), nicht in derselben E-Mail.
- Eine **SHA-256-Prüfsumme** zur Integritätskontrolle.
- Die **Bedienungsanleitung** als PDF oder Markdown.
- Optional die CRX-Datei. **Für den Chrome-Entwicklermodus ist das ZIP
  maßgeblich**; selbst signierte CRX werden dort abgelehnt
  (`CRX_REQUIRED_PROOF_MISSING`).

## 2. Download

1. Den Link aus der E-Mail im Browser öffnen (`send.vis.ee`).
2. Das per WhatsApp erhaltene Passwort eingeben.
3. Datei herunterladen, solange der Link gültig ist (Ablaufdatum und
   Download-Limit sind begrenzt).
4. Link und Passwort **nicht weiterleiten** – jeder mit beiden Angaben kann
   die Datei entschlüsseln.
5. Ist der Link abgelaufen oder das Limit erreicht: kurz melden, es gibt
   einen neuen Link.

## 3. Integrität prüfen

Vor der Installation die SHA-256-Prüfsumme mit der Angabe in der E-Mail oder
der Datei `privacy-guardrail-enterprise-0.6.0-dev.sha256` vergleichen.

**Windows (PowerShell):**
```powershell
Get-FileHash .\privacy-guardrail-enterprise-0.6.0-dev.zip -Algorithm SHA256
```

**macOS:**
```bash
shasum -a 256 privacy-guardrail-enterprise-0.6.0-dev.zip
```

**Linux:**
```bash
sha256sum privacy-guardrail-enterprise-0.6.0-dev.zip
```

Bei Abweichung: **nicht installieren**, Datei löschen und Kontakt aufnehmen.

## 4. Installation

1. ZIP entpacken. Der Ordner muss direkt `manifest.json` enthalten.
2. Chrome: `chrome://extensions` öffnen.
   Edge: `edge://extensions` öffnen.
3. **Entwicklermodus** einschalten.
4. **Entpackt laden** wählen und den entpackten Ordner auswählen.
5. **Details → Erweiterungsoptionen** öffnen.
6. In der Karte **Company Secrets (Dev)** eigene Testregeln anlegen,
   **Regeln anwenden** und im **Rule test** prüfen.

Die ausführliche Schritt-für-Schritt-Anleitung mit Testfällen,
Fehlerbehebung und Regex-Grenzen steht in
`docs/release/developer-mode-test-guide.md`.

## 5. Was wir testen möchten

- Laden der Extension in Chrome und/oder Edge.
- Anlegen, Anwenden und Zurücksetzen eigener Company Secrets.
- Erkennung und Ersetzung im Rule test und auf unterstützten Seiten.
- Verständlichkeit der Review-Anzeige und der Audit-Metadaten.
- Verhalten bei ungültigen Mustern und bei Rollback.

## 6. Datenschutz

- Bitte **nur synthetische Testdaten** verwenden: erfundene Namen,
  Projektcodes, Ticket-IDs.
- `send.vis.ee` ist eine öffentliche Instanz eines fremden Betreibers:
  Metadaten (IP, Zeitpunkt, Größe) sind dort sichtbar, der Dateiinhalt ist
  Ende-zu-Ende verschlüsselt.
- Dev-Regeln bleiben lokal im Browserprofil gespeichert und werden nicht
  an einen Server übertragen.
- Nach dem Test die Extension entfernen und das Testprofil löschen.
- Keine Screenshots mit echten Unternehmensdaten einsenden.

## 7. Rückmeldung

Bitte den Feedbackbogen aus der Bedienungsanleitung nutzen und an den
vereinbarten Kontakt senden. Nur synthetische Beispiele beilegen.

## 8. Geplante Enterprise-Erweiterung: AI Site Shield

AI Site Shield ist ein geplantes, Enterprise-only-Modul der Erweiterung, das eine signierte, laufend aktualisierte Blockliste von KI-Chat- und KI-Wrapper-Seiten auf Navigationsebene über `declarativeNetRequest` durchsetzen soll: blockieren oder warnen über ein Interstitial. Es ergänzt die Paste-Prüfung, ist kein DLP und **nicht Teil dieses Testpakets**; es ist heute nicht verfügbar. Geplant sind außerdem zwei Lizenz-Exporte aus der Blocklisten-Registry: der Subscription-Feed und die Kundenliste. Der geplante Managed-Policy-Namespace ist `aiSiteShield`; auch er ist nicht verfügbar.

Hintergrund: `../adr/0025-ai-site-shield.md`, `../strategy/ai-site-shield-p0-machbarkeit.md`.

---

## Anhang A: E-Mail-Vorlage

**Betreff:** Privacy Guardrail Enterprise 0.6.0 – Testpaket und Zugangsdaten

```text
Hallo [Name],

hier ist der Download-Link für das Privacy Guardrail Enterprise Testpaket:

  [Link von send.vis.ee]

Das Passwort erhalten Sie aus Sicherheitsgründen separat per WhatsApp.
Der Link ist bis [Datum] gültig und auf [N] Downloads begrenzt.

SHA-256 (ZIP):
  [Prüfsumme]

Bitte prüfen Sie die Prüfsumme vor der Installation und nutzen Sie für den
Chrome-/Edge-Entwicklermodus das ZIP (eine selbst signierte CRX wird von
Chrome im Entwicklermodus nicht akzeptiert).

Die Bedienungsanleitung liegt im Anhang. Für den Test bitte ausschließlich
synthetische Beispieldaten verwenden.

Rückfragen gerne jederzeit.

Viele Grüße
[Name]
[Kontakt]
```

## Anhang B: Checkliste für den Versender

- [ ] ZIP, Bedienungsanleitung und SHA-256-Datei liegen bereit.
- [ ] Upload auf `send.vis.ee` mit **Ablaufdatum** (z. B. 7 Tage) und
      **Download-Limit** (z. B. 5).
- [ ] **Passwort** gesetzt und **per WhatsApp**, nicht per E-Mail,
      verschickt.
- [ ] E-Mail enthält Link und Prüfsumme, aber **kein Passwort**.
- [ ] Es werden nur synthetische Testdaten versendet.
- [ ] Nach Ablauf der Testphase nichts weiter zu tun – Send löscht die Datei
      automatisch.

### Wenn send.vis.ee nicht erreichbar ist

Auf der Send-Projektseite nach einer alternativen öffentlichen Instanz
suchen oder die Datei verschlüsseln und über eine Cloud-Freigabe senden.
Beides ist beschrieben in `docs/release/simple-delivery-options.md`.
