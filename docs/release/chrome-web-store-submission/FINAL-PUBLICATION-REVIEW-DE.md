<!-- doc-face: internal -->
# Finaler Principal-Reviewer-Bericht zur Veröffentlichung — ai browser protect

Datum: 2026-12-31  
Prüferhaltung: kritischer, detailgenauer Principal Reviewer  
Ergebnis: **CONDITIONAL GO** — Website und CWS-Entwurf sind technisch und inhaltlich bereinigt; die eigentliche Einreichung erfolgt erst auf ausdrücklichen Befehl.

## 1. Website — gefundene Fehler und Korrekturen

### Unterstützte Chat-Anwendungen
- Falsch war „vier unterstützte Chat-Anwendungen ChatGPT, Claude und Gemini“. Richtig sind **drei Anwendungen mit vier Host-Origins**:
  - ChatGPT: `chatgpt.com` und `chat.openai.com`
  - Claude: `claude.ai`
  - Gemini: `gemini.google.com`
- Korrigiert in `website/facts/products.json`, den generierten Karten auf `index.html`, `produkte.html`, `en/index.html` sowie in `support.html`, `datenschutz.html`, `en/privacy.html`, `en/support.html` und den englischen Produktseiten.

### DFKI-Formulierung
- Die negative Formulierung „veröffentlicht, sponsert oder billigt ai browser protect nicht“ wurde entfernt.
- Neue, rechtlich und tatsächlich korrekte Formulierung auf allen Seiten und in den Nutzungsbedingungen (DE/EN):
  - ai browser protect baut auf dem Open-Source-Projekt **Privacy Guardrail** des DFKI unter der **Apache License 2.0** auf.
  - Die Apache-2.0-Lizenz erlaubt ausdrücklich Nutzung, Bearbeitung und Weitergabe als Basis.
  - DFKI ist Urheber des Upstream-Projekts; Anbieter und Herausgeber von ai browser protect ist Andreas Nahrgang.
  - Eine über die Apache-2.0-Lizenz hinausgehende Sponsoring- oder Markenfreigabe durch DFKI wird nicht behauptet.

### Englische Website
- Die englische Version war unvollständig und führte über die Navigation auf deutsche Seiten.
- Vollständig korrigiert und ergänzt:
  - `en/index.html`
  - `en/privacy.html`
  - `en/products.html` (neu)
  - `en/support.html` (neu)
  - `en/legal-notice.html` (neu)
  - `en/terms.html` (neu, eigenständige englische Übersetzung mit Hinweis auf die verbindliche deutsche Fassung)
- Alle Sprachwechsel DE/EN zeigen auf die jeweils passende Partnerseite; Navigation und Footer bleiben innerhalb der gewählten Sprache.
- Footer enthalten nun durchgängig die Nutzungsbedingungen.

### Linkprüfung
- Gesamte lokale Website (12 HTML-Seiten, 3 Assets): alle internen `href`/`src`-Ziele und Anker existieren; keine fehlenden Dateien, keine fehlenden Anker.
- Live-Deployment auf `https://ai-browser-protect.com/` am 31.12.2026 (Hostinger CLI, 15 Dateien, statisch).
- Live-Prüfung aller 15 Dateien: **HTTP 200**.
- Live-Crawl aller internen Links über alle 12 HTML-Seiten: **0 kaputte interne Links**.
- Live-Textprüfung: keine Reste von „vier unterst“, „four supported“, „billigt“, „sponsert oder“, „no DFKI publication“, „no publishing or endorsement“, „without endorsement“.

## 2. Chrome Web Store — Stand des Entwurfs

Entwurf: `ai browser protect`, Version `0.7.0`, Store-ID `ebpchenpepepljlgohbjljiiaddmhkbm`, Status **Entwurf**, Publisher `andreas.nahrgang@gmail.com`.

Bereits gespeichert und nach Reload verifiziert:
- **Store-Eintrag:** vollständige Beschreibung (`13.450/16.000`), Kategorie **Datenschutz & Sicherheit** / `Privacy & Security`, Sprache **Englisch**, Homepage-URL `https://github.com/andreasnahrgang/ai-browser-protect`, Support-URL `https://ai-browser-protect.com/support.html`, Offizielle URL `https://ai-browser-protect.com/`, Händlersymbol `store-icon-128.png`, 5 Screenshots (`01`–`05` aus `release/cws-upload-assets/`).
- **Datenschutz:** Einziger Zweck (301 Zeichen), alle Datenschutz-/Berechtigungsfelder (storage 998, offscreen 430, tabs 434, alarms 381, nativeMessaging 929, scripting 741, Hostberechtigung 711), alle 9 Datennutzungsfelder „Nicht erfasst“, 3 Pflicht-Zertifizierungen, Datenschutz-URL `https://ai-browser-protect.com/datenschutz.html`.
- **Testanweisungen:** Kurzanweisung mit 491/500 Zeichen, Nutzername/Passwort leer.
- **Vertrieb:** Kostenlos, Öffentlich, alle Regionen (155/155 Länder).
- **Paket:** keyless `0.7.0`, `main.crx`; die rote Zeile zum alten keyed Upload ist historisch und gehört nicht zum aktuellen Paket.
- **Fehlerliste:** Der Dialog „Veröffentlichen nicht möglich“ zeigt nach erneutem Öffnen keine fehlenden Pflichtfelder mehr; die 14 Beanstandungen aus dem Screenshot sind behoben.
- **Nicht eingereicht:** „Prüfen lassen“ wurde nicht geklickt.

## 3. Offene menschliche Gates

1. **Ausdrücklicher Submit-Befehl** für „Prüfen lassen“ und Bestätigung.
2. **Formale Screenshot-Signoff-Zeile** in `screenshots/staging/capture-log.md` steht noch auf `operator review pending`; die 5 ausgewählten Frames sind visuell/hash-geprüft und im Entwurf hochgeladen, die formale Operator-Signoff-Zeile bleibt ein menschlicher Schritt.
3. **Nach der Einreichung:** `docs/status/store-status.json` nur aus dem echten Dashboard-Status aktualisieren; Store-ID `ebpchenpepepljlgohbjljiiaddmhkbm` im Native-Host-Allowlist über `-CwsExtensionId`/`PG_CWS_EXTENSION_ID` ergänzen; Review-Mails an `andreas.nahrgang@gmail.com` beobachten.
4. **Separate, nicht CWS-blockierende Themen:** Windows-Signed-Host-Workflow (GitHub-Actions-Abrechnung/Automation 01.01.2027) und Microsoft/KRITIS-Rollout; siehe `docs/release/Microsoft-KRITIS-rollout-findings.md`.

## 4. Dokumentenabgleich

- Kategorie in den vier CWS-Dokumenten von `Productivity` auf `Privacy & Security` / Dashboard `Datenschutz & Sicherheit` korrigiert.
- Kombiniertes Hostberechtigungs-Feld (711 Zeichen; drei Chat-Anwendungen / vier Host-Origins plus optionale Custom-Hosts) in den Anweisungen dokumentiert.
- Kurze Dashboard-Testanweisung (491 Zeichen) als Paste-Feld dokumentiert; vollständiger Reviewer-Leitfaden bleibt Referenz.
- `npm run check:docs` (277 Markdown-Dateien), `node scripts/check-site-claims.js` und `git diff --check` erfolgreich.

## 5. Fazit

**CONDITIONAL GO.** Alle kontrollierbaren technischen, inhaltlichen, rechtlichen Formulierungs-, Link- und Dashboard-Entwurfsprobleme sind behoben und nachgewiesen. Die Veröffentlichung ist erst nach ausdrücklichem Submit-Befehl und formaler Screenshot-Signoff-Zeile freizugeben; eine Zusage über die Entscheidung des Chrome-Web-Store-Review-Teams ist technisch nicht möglich.
