# ai browser protect – Test im Entwicklermodus (Chrome & Edge)

Diese Anleitung beschreibt, wie Sie die Enterprise-Version der ai browser protect
Erweiterung ohne Chrome Web Store oder Edge Add-ons im Entwicklermodus laden,
Company Secrets über die Optionsseite anlegen und die Erkennung prüfen.
Sie richtet sich an befreundete Unternehmen, Partner und Pilotkunden.

> **Kurzfassung:** ZIP entpacken → `chrome://extensions` oder
> `edge://extensions` öffnen → Entwicklermodus einschalten → **Entpackt laden**
> → den Ordner mit `manifest.json` auswählen → Optionsseite öffnen →
> Karte **Company Secrets (Dev)** → Regeln anlegen und anwenden.

---

## 1. Zweck und Geltungsbereich

Dieser Test dient dazu,

- die Enterprise-Erkennung mit eigenen, synthetischen Beispielen zu prüfen,
- Company Secrets (Projektcodes, Ticket-IDs, interne Referenzen) lokal
  anzulegen und deren Anonymisierung zu beobachten,
- Rollback, Zurücksetzen und Audit-Anzeige zu verstehen,
- Rückmeldung zu Bedienung und Erkennungsqualität zu geben.

Es handelt sich um einen **unsignierten Entwicklermodus-Build**. Er ist nicht
für den produktiven Einsatz, nicht für echte personenbezogene Daten und nicht
als dauerhafte Installation gedacht.

---

## 2. Was Sie erhalten

| Datei | Inhalt | Verwendung |
| --- | --- | --- |
| `release/ai-browser-protect-enterprise-0.7.0.zip` | Vollständiger, keyless Enterprise-Build inkl. lokalem NER-Modell; erzeugt von `npm run package:release:enterprise` | Chrome/Edge, „Entpackt laden“ (oder Store-Upload; jedes Release-ZIP ist keyless) |
| `release/ai-browser-protect-enterprise-0.7.0.sha256` | Prüfsumme zur ZIP-Datei; Prüfung nach dem Download | Integritätsprüfung |

Weitere Varianten (z. B. ein Slim-Build oder eine CRX) sind nicht Teil der
aktuellen Enterprise-Paketierung. Für den Entwicklermodus-Test ist das ZIP aus
`npm run package:release:enterprise` maßgeblich.

Der Chrome Web Store lehnt das Manifest-Feld `key` ab; deshalb ist jedes
Release-ZIP keyless gebaut (`scripts/package-release.js` entfernt `key` aus
`manifest.json` in jedem Archiv und bricht ab, wenn ein gepacktes Manifest
noch `key` enthält). Für den Store-Upload ist damit jedes Release-ZIP geeignet;
das aktuelle Upload-Archiv liegt unter
`release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` (ohne
`key`). Der Chrome Web Store vergibt die Item-ID selbst (bestehender Entwurf
`ebpchenpepepljlgohbjljiiaddmhkbm`).

Weil der Enterprise-Build keyless ist, erhält er beim Laden als entpackte
Erweiterung eine vom Browser aus dem Installationspfad abgeleitete ID (sie
kann sich je Maschine/Pfad unterscheiden). Die frühere key-basierte
Enterprise-ID `kbjpjdaankeccmhcpkcleimcmhlahhlk` gilt nur noch für ältere
keyed-Builds und bleibt als Referenz-Default in den Native-Host-Installern
erhalten. Die Optionsseite erreichen Sie über **Details →
Erweiterungsoptionen** bzw. unter `chrome-extension://<Ihre-ID>/options/options.html`.

Der öffentliche Build behält die ID
`gpjhocajjbfabmaamiabdnnmckfapbkl` und den Namen **Privacy Guardrail**.
Enterprise-Build und öffentlicher Build sind getrennte Erweiterungsinstanzen;
Einstellungen und Regeln werden nicht zwischen ihnen geteilt.

### CRX im Entwicklermodus – was heute geht

Chrome akzeptiert seit Jahren keine selbst signierten CRX mehr per
Drag-and-drop; typische Fehlermeldung: `CRX_REQUIRED_PROOF_MISSING`. Das ist
kein Fehler des Builds. Der zuverlässige Weg für Tests ist **Entpackt laden**.
Edge kann CRX je nach Version und Plattform ebenfalls ablehnen. Die aktuelle
Enterprise-Paketierung liefert kein CRX; für Tests ist das ZIP maßgeblich.

Der Versand an Partner erfolgt über die gehostete Send-Instanz
`send.vis.ee`. Download, Prüfsummen-Kontrolle und die getrennten Kanäle für
Link und Passwort sind in `docs/release/partner-delivery.md` beschrieben.

---

## 3. Sicherheit und Datenschutz

- Nur **synthetische Testdaten** verwenden: erfundene Namen, erfundene
  Projektcodes, keine echten Kunden- oder Personendaten.
- Dev-Regeln werden ausschließlich lokal in `chrome.storage.local` dieses
  Browserprofils gespeichert. Sie werden nicht signiert und nicht an einen
  Server übertragen.
- Die Erweiterung arbeitet lokal. Der Kern (lokale Erkennung, Review, lokales
  Audit-Log, Managed Policy, Custom-Site-Freigabe) funktioniert ohne
  Native-Messaging-Host. Host-gestützte Funktionen (signierte Regel-Packs,
  signierte Policy, OS-Keystore für den Vault-Schlüssel, Flottenstatus und
  SIEM-Export) sind optional und nur aktiv, wenn der Host separat installiert
  wurde. Die Erweiterung selbst sendet keine Prompts, Antworten oder erkannten
  Werte über das Netzwerk.
- Das ZIP nur aus einer vertrauenswürdigen Quelle beziehen und die
  SHA-256-Prüfsumme vor dem Entpacken vergleichen.
- Nach dem Test das Browserprofil bzw. die Erweiterung wieder entfernen.

---

## 4. Voraussetzungen

- Windows 10/11, macOS oder Linux mit aktuellem **Google Chrome** oder
  **Microsoft Edge** (Desktop).
- Etwa 1 GB freier Speicher für das volle Bundle (entpackt ~470 MB, ZIP
  zusätzlich).
- Ein separates Browserprofil oder ein Testprofil wird empfohlen.
- 30–60 Minuten für Installation und erste Tests.

Entwicklermodus in Chrome:

1. `chrome://extensions` in die Adressleiste eingeben.
2. Oben rechts **Entwicklermodus** einschalten.

In Edge:

1. `edge://extensions` öffnen.
2. Links bzw. unten **Entwicklermodus** einschalten.

---

## 5. Installation in Chrome

1. ZIP an einen dauerhaften Ort entpacken, z. B.
   `Dokumente\PrivacyGuardrail\enterprise-dev\`.
   Der Ordner muss direkt `manifest.json` enthalten.
2. `chrome://extensions` → **Entpackt laden**.
3. Den entpackten Ordner auswählen.
4. Die Erweiterung erscheint als **ai browser protect** (Version 0.7.0).
   Chrome kann auf zusätzliche Berechtigungen hinweisen
   (`nativeMessaging`, `scripting`, optionaler Zugriff auf `https://*/*`).
   Für den Company-Secrets-Test genügt es, die Erweiterung zu laden; die
   optionalen Host-Rechte müssen nicht erteilt werden.
5. Über **Details → Erweiterungsoptionen** die Optionsseite öffnen.
6. Das Laden des vollen Bundles dauert wegen des NER-Modells einige Sekunden.

### Aktualisieren

Nach einem neuen Build: `chrome://extensions` → bei der Erweiterung auf
**Aktualisieren** (Reload-Symbol) klicken. Die Dev-Regeln bleiben im Profil
erhalten, solange die Extension-ID unverändert ist.

---

## 6. Installation in Edge

1. ZIP entpacken (Ordner mit `manifest.json`).
2. `edge://extensions` → **Entwicklermodus** einschalten.
3. **Entpackt laden** → Ordner auswählen.
4. Bei Bedarf **Details → Erweiterungsoptionen** öffnen.

Edge zeigt für Enterprise-Erweiterungen ähnliche Berechtigungshinweise wie
Chrome. Die Bedienung der Optionsseite ist identisch.

---

## 7. Erste Orientierung

Die Optionsseite enthält mehrere Karten. Für diesen Test wichtig:

| Karte | Zweck |
| --- | --- |
| **System compatibility** | Zeigt, ob lokale KI (NER) verfügbar ist |
| **Rule test** | Erkennt PII in einem eingefügten Beispieltext |
| **Company rules pack** | Status einer signierten Firmen-Packung; im Dev-Test meist leer |
| **Company Secrets (Dev)** | Regeln lokal anlegen, anwenden, zurücksetzen |
| **Rule diagnostics** | Letzte Regelereignisse und Fehler |
| **Audit log** | Nur Metadaten; kein Klartext der erkannten Geheimnisse |
| **Enforcement** | Verhalten bei hoher Schwere (blockieren/verdecken) |

---

## 8. Company Secrets anlegen

### 8.1 Felder im Formular

| Feld | Bedeutung | Beispiel |
| --- | --- | --- |
| **Name** | Anzeigename der Regel | `Projektcode` |
| **Muster (Regex)** | Suchmuster im RE2-Stil | `PRJ-[0-9]{4}` |
| **Typ** | Kategorie des Geheimnisses | `PROJECT_CODE` |
| **Ersetzung** | Platzhalter im anonymisierten Text | `[PROJEKTCODE]` |
| **Schweregrad** | `high`, `medium`, `low` | `high` |
| **Priorität** | 100–200; höher gewinnt bei Überlappung | `120` |

Nach **Regel hinzufügen** erscheint die Regel in der Liste. Über die Checkbox
lässt sie sich deaktivieren, über **Entfernen** löschen.

### 8.2 Anwenden

**Regeln anwenden** überträgt den gesamten Satz atomar an die Erkennung:

- Ist eine Regel ungültig, wird **keine** Regel des Satzes angewendet; die
  zuletzt aktiven Regeln bleiben bestehen.
- Deaktivierte Regeln werden übersprungen, nicht als Fehler gezählt.
- Die Statuszeile zeigt „X Regeln aktiv, Y deaktiviert übersprungen“ oder die
  konkrete Fehlermeldung.

**Zurücksetzen** entfernt die Dev-Regeln, setzt die Company-Erkennung auf leer
zurück und stellt – falls vorhanden – eine verwaltete Unternehmensrichtlinie
wieder her. Ein Rollback-Ziel, das zu den Dev-Regeln gehört, wird dabei
entfernt.

### 8.3 Beispielregeln

Der Button **Beispielregeln** lädt drei synthetische Regeln:

```text
PRJ-[0-9]{4}                 → [PROJEKTCODE]      (PROJECT_CODE, high)
TICKET-[A-Z]{2,4}-[0-9]{3,6}  → [TICKET-ID]        (TICKET_ID, medium)
INT-[A-Z0-9]{6,}             → [INTERNE-REFERENZ] (INTERNAL_REF, high)
```

### 8.4 JSON importieren

Unter **JSON importieren** lässt sich ein Regel-Array oder ein Bundle der Form

```json
{ "schemaVersion": 2, "rules": [ { "id": "…", "pattern": "…", "entityType": "PROJECT_CODE", "replacementTemplate": "[…]", "priority": 120, "enabled": true } ] }
```

einfügen. Die Signatur einer Firmen-Packung wird in diesem Dev-Kanal **nicht**
geprüft; die Regeln werden erst nach **Regeln anwenden** aktiv.

---

## 9. Regeln testen

### 9.1 Rule test

1. Karte **Rule test** öffnen.
2. Einen Text mit den angelegten Mustern einfügen, z. B.:

   ```text
   Projekt PRJ-4711, Ticket TICKET-DE-2048, interne Referenz INT-AB12CD34.
   ```

3. Erkennen lassen. Die Treffer werden als Spans mit Typ und Ersetzung
   angezeigt.

### 9.2 Auf einer unterstützten Seite

Die Erweiterung ist für ausgewählte Chat-Oberflächen gedacht (u. a.
ChatGPT, Claude, Gemini). Fügen Sie dort einen synthetischen Text mit
Projektcode ein und beobachten Sie die Review-Anzeige. Bei aktivierter
Verschärfung kann ein High-Severity-Treffer nicht einfach ignoriert werden.

### 9.3 Audit

Die Audit-Karte zeigt nur Metadaten: Zeitpunkt, Ereignistyp, Anzahl der Spans
und Kategorien – **nie** den erkannten Klartext. Nach dem Anwenden von Regeln
erscheint ein `policy.changed`-Ereignis mit dem Grund
`company-rules-dev-applied` bzw. `company-rules-dev-cleared`.

---

## 10. Dev-Regeln und signierte Packung

| | Dev-Regeln | Signierte Firmen-Packung |
| --- | --- | --- |
| Signatur | keine | Ed25519, geprüft vom Native Host |
| Quelle | Optionsseite, lokal | Native Messaging Host / HTTPS |
| Gültigkeit | nur dieses Profil | verwaltete Flotte |
| Zweck | Test und Demonstration | produktive Richtlinie |
| Rollback | Zurücksetzen | Karte „Company rules pack“ → Roll back |

Im Entwicklermodus-Test genügen die Dev-Regeln. Die signierte Packung ist der
Produktivweg und wird in einem separaten Dokument beschrieben
(`docs/developer/company-secrets-packs.md`).

---

## 11. Fehlerbehebung

| Symptom | Ursache / Lösung |
| --- | --- |
| `CRX_REQUIRED_PROOF_MISSING` beim CRX-Drag-and-drop | Chrome lässt selbst signierte CRX nicht zu → stattdessen **Entpackt laden** |
| „Could not load manifest“ | Falscher Ordner: `manifest.json` muss direkt im ausgewählten Ordner liegen |
| Optionsseite leer oder Karte fehlt | Extension neu laden (`chrome://extensions` → Aktualisieren), DevTools der Optionsseite prüfen |
| „Company rules are disabled or locked by the kill switch“ | Company-Secrets in den Einstellungen deaktiviert oder Kill-Switch aktiv |
| „pattern is missing, oversized, or unsafe“ | Regex verwenden, die RE2 unterstützt (siehe Anhang B) |
| „priority must be between 100 and 200“ | Priorität im Formular auf 100–200 setzen |
| Regeln wirken nicht | Regeln anwenden, Regel aktiv (Checkbox), Text enthält das Muster, Seite ist unterstützt |
| Lokale KI nicht verfügbar | Systemkarte prüfen; das ZIP enthält das NER-Modell. Bei zu wenig Speicher oder fehlendem WebGPU greift der dokumentierte Pattern-Fallback |
| Nach Reload sind Regeln weg | Regeln erneut anwenden; Dev-Regeln sind an das Browserprofil gebunden |

Bei Problemen mit dem Hintergrunddienst: `chrome://extensions` → **Details →
Fehler** bzw. „Service Worker“ → Konsole. Bitte keine echten Geheimnisse in
Fehlerberichte kopieren.

---

## 12. Feedbackbogen (kurz)

1. Konnten Sie die Extension in Chrome und/oder Edge laden?
2. War die Optionsseite verständlich?
3. Konnten Sie eine eigene Company-Secret-Regel anlegen und anwenden?
4. Wurde Ihr Beispiel im Rule test korrekt erkannt und ersetzt?
5. Wie verständlich war die Fehlermeldung bei einem absichtlich ungültigen
   Muster?
6. Hat das Zurücksetzen wie erwartet funktioniert?
7. War die Review-Anzeige auf der Chat-Seite nachvollziehbar?
8. Fehlten Ihnen Kategorien, Felder oder Erklärungen?
9. Wie lange hat die Installation gedauert?
10. Was würden Sie für einen breiteren Partnertest ändern?

Rückmeldung bitte an den bereitgestellten Kontakt. Bitte nur synthetische
Beispiele mitschicken.

---

## Anhang A – Beispiel-Bundle

```json
{
  "schemaVersion": 2,
  "rules": [
    {
      "id": "dev-projektcode",
      "pattern": "PRJ-[0-9]{4}",
      "entityType": "PROJECT_CODE",
      "replacementTemplate": "[PROJEKTCODE]",
      "priority": 120,
      "enabled": true,
      "source": "pack",
      "version": 1,
      "severity": "high",
      "displayLabel": "Projektcode"
    },
    {
      "id": "dev-ticket",
      "pattern": "TICKET-[A-Z]{2,4}-[0-9]{3,6}",
      "entityType": "TICKET_ID",
      "replacementTemplate": "[TICKET-ID]",
      "priority": 120,
      "enabled": true,
      "source": "pack",
      "version": 1,
      "severity": "medium",
      "displayLabel": "Ticket-ID"
    }
  ]
}
```

## Anhang B – Regex-Kurzreferenz und Grenzen

Die Erkennung nutzt die Rust-`regex`-Engine (RE2-Stil, lineare Laufzeit).
Unterstützt werden u. a.:

| Ausdruck | Bedeutung |
| --- | --- |
| `PRJ-[0-9]{4}` | `PRJ-` gefolgt von genau vier Ziffern |
| `TICKET-[A-Z]{2,4}` | 2 bis 4 Großbuchstaben |
| `INT-[A-Z0-9]+` | eine oder mehrere alphanumerische Zeichen |
| `(ACME\|CONTOSO)-[0-9]+` | Alternation |
| `\bSECRET-\d+\b` | Wortgrenzen |

Nicht unterstützt (wird abgelehnt): Lookahead/Lookbehind (`(?=…)`, `(?<=…)`),
Rückverweise (`\1`, `\k<name>`), atomare Gruppen (`(?>…)`) und possessive
Quantoren (`*+`, `++`, `?+`).

Grenzen: maximal 5.000 Regeln, Muster bis 2.048 Zeichen, Ersetzung bis 256
Zeichen, Priorität 100–200.

## Anhang C – Glossar

- **Company Secret** – unternehmensspezifisches Muster, das anonymisiert wird.
- **Dev-Regel** – lokal angelegte, unsignierte Regel aus der Optionsseite.
- **LKG** – Last Known Good: zuletzt erfolgreich angewendeter Regelsatz für
  Rollback.
- **NER** – Named Entity Recognition, lokale KI-Erkennung.
- **Packung** – signiertes Regelpaket eines Unternehmens.
- **Span** – ein erkannter Treffer im Text.
