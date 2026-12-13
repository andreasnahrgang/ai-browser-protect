<!-- doc-face: internal -->
# Dateien-Weiterentwicklung: Word, PDF, Excel — Analyse und Roadmap

| Feld | Wert |
|---|---|
| Datum | 2026-12-03 |
| Status | Analyse und Empfehlung; keine Umsetzung begonnen |
| Basis | Privacy Guardrail 0.6.0 (Tag `v0.6.0`, Stand nach #254) |
| Empfehlung | Stufe A zuerst, als eigener ADR 0012 und eigener Feature-PR |

## Ausgangslage und ehrliche Abgrenzung

Privacy Guardrail ist ein **Paste-Interceptor, kein Dokumenten-Scanner**. Das
README sagt es selbst: „It is not a replacement for a network DLP, CASB, or
proxy." Die gesamte Architektur ist darauf gebaut, einen *Paste-Event* in
einem Chat-Input abzufangen — nicht eine Datei zu parsen, zu reviewen und
wieder zusammenzusetzen.

Word, PDF und Excel zu unterstützen bedeutet zwei verschiedene Dinge:

1. **Der Nutzer kopiert aus Word/Excel/PDF und pastet den Text** → das OS
   extrahiert `text/plain` (und oft `text/html`). Das ist der **bestehende
   Flow** — er funktioniert heute, aber mit Strukturverlust.

2. **Der Nutzer lädt eine .docx/.xlsx/.pdf als Datei hoch** → das ist ein
   **völlig anderer Interception-Punkt** (File-Input-Event,
   Drag-and-Drop-Upload), der binäre Formate parsen, Inhalte reviewen und
   die Datei redaktioniert wiederherstellen müsste. Das ist ein
   **Produkt-Pivot zum Dokumenten-DLP**.

Bewertung als Principal Reviewer: Pfad 1 ist realistisch und wertvoll.
Pfad 2 wäre eine neue Produkt-Identität — machbar, aber mit eigenem ADR,
eigener UI-Form (Dokumenten-Viewer statt Text-Overlay) und einer
erweiterten Privacy-Garantie.

## Stufe A — Excel (TSV aus Clipboard)

**Niedrigstes Risiko, höchster Enterprise-Wert. Zuerst umsetzen.**

**Problem heute:** Kopiert ein Nutzer Excel-Zellen und pastet sie in einen
Chat, bekommt das Extension `text/plain` als tabulator-getrennte Werte
(TSV). Die Company-Rules laufen auf dem Text als Ganzes — Zellgrenzen sind
Tabs, keine semantischen Grenzen. Eine Regel kann fälschlich über
Zellgrenzen hinweg matchen.

**Ansatz:**

- **Clipboard-Content-Typ erkennen:** `text/html` enthält bei Excel-Kopien
  eine `<table>`-Struktur. Der Paste-Interceptor prüft, ob `text/html`
  eine Tabelle ist, und fährt dann statt des flachen Textes eine
  **zellweise Analyse**.
- **Zellweise Company-Rules:** Jede Zelle ist ein natürlicher, begrenzter
  Text-Block. Eine `CUST-\d{5,12}`-Regel pro Zelle ist präziser als im
  Fließtext (keine Falschtreffer über Zellgrenzen).
- **Review-Overlay als Tabellenansicht:** Statt des Text-Overlays mit
  Spans eine Tabellenansicht mit pro-Zelle-Annehmen/Ablehnen. UI-Erweiterung
  des bestehenden Overlays, keine neue Architektur.
- **Redaktion pro Zelle:** Ersetze Zellinhalt mit Placeholder, erhalte die
  Tabellenstruktur. Der Nutzer bekommt eine TSV- oder Markdown-Tabelle
  zurück, die er pasten kann.
- **Rust-WASM-Pipeline:** Der bestehende Matcher bekommt eine
  `detect_company_cells(cells: Vec<String>)`-Funktion, die pro Zelle läuft
  — mit demselben RE2-Engine, denselben Caps und demselben Zeitbudget.
  Kein neues Dependency-Feld.

**Warum zuerst Excel:** Enterprise-Nutzer pasten öfter Tabellen in LLMs als
Word- oder PDF-Inhalte. Die Zellstruktur ist die natürlichste
Detektionseinheit. Und `.xlsx` ist XML in einem ZIP — wenn Stufe B später
Dateien direkt parst, ist Excel das einfachste Format.

| Aufwand | Risiko | Wert |
|---|---|---|
| 2–3 Wochen | niedrig — erweitert den bestehenden Paste-Flow, keine neue Berechtigung, kein neues Dependency | hoch — Enterprise-Nutzer pasten Tabellen |

## Stufe B — Word (HTML aus Clipboard)

**Mittleres Risiko. Als Inkrement nach Stufe A.**

**Problem heute:** Kopiert ein Nutzer aus Word, bekommt das Extension
`text/plain` — meist ausreichend, aber mit Strukturverlust. Eingebettete
Objekte, Kommentare, Formatierungen gehen verloren. Firmen-Dokumente
können Daten in Textfeldern, Fußnoten oder Kopfzeilen tragen, die
`text/plain` nicht vollständig abbildet.

**Ansatz:**

- **`text/html` auswerten:** Word-Kopien liefern formatiertes HTML. Der
  Interceptor durchsucht das HTML nach relevanten Textblöcken (Absätze,
  Tabellen, Textfelder), nicht nur das flache `text/plain`.
- **Struktur-Bewusstsein:** Ein Absatz aus einem Word-Dokument, der eine
  Projektnummer enthält, wird präziser erkannt, wenn der Interceptor weiß,
  dass es ein strukturiertes Dokument ist — nicht nur ein Textblob.
- **Einschränkung:** Word-HTML ist berüchtigt uneinheitlich (MSO-Styles,
  conditional comments). Pragmatischer Ansatz: nur die Elemente
  verarbeiten, die die bestehende NER/Regex-Pipeline ohnehin versteht,
  und den Rest als `text/plain` behandeln.

| Aufwand | Risiko | Wert |
|---|---|---|
| 2–4 Wochen | mittel — HTML-Parsing-Qualität variiert nach Word-Version und Dokumentstruktur | mittel — Word-Text wird meist schon erkannt |

## Stufe C-1 — PDF (Datei-Pre-Scan)

**Bewusst letzter Schritt. Höchstes technisches Risiko.**

**Warum PDF am schwersten ist:**

- **Binärformat, kein XML-Zip.** Die Textextraktion braucht eine
  Bibliothek wie `pdf.js` (Mozilla) — ein großes Dependency mit
  CSP-Konflikt-Potenzial (`pdf.js` braucht `wasm-unsafe-eval`, was die
  bestehende CSP erlaubt, aber die Bundle-Größe explodiert).
- **Textextraktion ist unzuverlässig:** Ligaturen, Positionsverschiebungen,
  mehrspaltige Layouts — die Extraktion erzeugt Artefakte, die zu
  Falschtreffern führen können.
- **Nutzer laden PDFs als Datei-Uploads, nicht als Paste.** Das ist ein
  anderer Interception-Punkt: `input[type=file]` change-Events oder
  Drag-and-Drop-Datei-Uploads. Die bestehende Paste-Pipeline deckt das
  nicht ab.

**Der ehrliche Ansatz für PDF:**

- **C-1 (realistisch):** Ein „PDF-Pre-Scan" als **separate Aktion** — nicht
  als automatischen Interceptor. Der Nutzer wählt eine PDF-Datei, das
  Extension extrahiert Text (via `pdf.js` im Offscreen-Document), scannt
  mit dem bestehenden Matcher, zeigt die Funde an und warnt. Die
  **Redaktion der PDF selbst** (Text ersetzen und die Datei
  wiederherstellen) ist ein separates, deutlich größeres Projekt.
- **C-2 (langfristig):** Automatischer Datei-Upload-Interceptor für PDFs auf
  den unterstützten Chat-Seiten. Braucht: neue ADR, neue
  Berechtigungsdiskussion, Dokumenten-Viewer-UI, pdf.js-Bundle, und eine
  ehrliche Erweiterung der Privacy-Garantie („das Extension hält geparste
  Dokumente im Speicher").

| Aufwand | Risiko | Wert |
|---|---|---|
| C-1: 4–6 Wochen | mittel | niedrig — Nutzer laden PDFs, sie pasten sie nicht |
| C-2: 2–3 Monate | hoch — CSP, Bundle-Größe, Textextraktions-Zuverlässigkeit, Produkt-Identitäts-Wandel | hoch — aber Produkt-Pivot |

## Roadmap

| Stufe | Format | Ansatz | Aufwand | Risiko | Wert |
|---|---|---|---|---|---|
| A | Excel (TSV aus Clipboard) | Zellweise Company-Rules im bestehenden Paste-Flow | 2–3 Wochen | niedrig | hoch — Enterprise-Nutzer pasten Tabellen |
| B | Word (HTML aus Clipboard) | Struktur-bewusster Paste-Review | 2–4 Wochen | mittel | mittel — Word-Text meist schon erkannt |
| C-1 | PDF (Datei-Pre-Scan) | Separater Scan-Aktions-Button | 4–6 Wochen | mittel | niedrig — Nutzer laden PDFs, nicht paste |
| C-2 | Alle Formate (Datei-Interceptor) | Neues Produkt: Dokumenten-Gateway | 2–3 Monate | hoch | hoch — aber Produkt-Pivot |

**Empfehlung:** Stufe A zuerst, als eigener ADR und eigener Feature-PR. Der
Wert ist am höchsten, das Risiko am niedrigsten. Stufe B danach als
Inkrement. Stufe C-1 als optionaler nächster Schritt, wenn eine
Tenant-Nachfrage besteht. Stufe C-2 nur, wenn sich das Produkt bewusst vom
Paste-Interceptor zum Dokumenten-Reviewer weiterentwickeln will.

## Auswirkung auf die Codebasis (Stufe A)

- `paste-interceptor.ts::processPaste`: Content-Type-Erkennung
  (`text/html` mit Tabellenstruktur → zellweiser Pfad)
- `wasm-bridge.ts`: `detect_company_cells`-Funktion
- `overlay-model.ts`: Tabellen-Render-Modus
- `company-rule-bundle.ts`: Zell-Validierung (Zellgrenzen statt Textgrenzen)
- Der bestehende `context`-Mechanismus wird pro Zelle angewendet (Keywords
  in der Zeile, nicht im Fließtext)

## Disziplin-Anforderungen

Ein neuer **ADR 0012 „Structured paste detection"** — der den Zell-/Absatz-
Ansatz vom Datei-Parser-Ansatz trennt, die Privacy-Garantie für beide
getrennt dokumentiert, und Stufe C-2 als bewussten Produkt-Pivot
kennzeichnet, nicht als schleichende Erweiterung.

Stufe C-2 ist ein anderes Produkt mit anderem Privacy-Modell und muss als
solches behandelt werden: eigene ADR, eigenes Berechtigungs-Review, eigene
Store-Listing-Änderung.

## Nicht geprüft

- pdf.js-CSP-Kompatibilität im Detail (bräuchte einen Spike)
- Word-HTML-Varianten über Versionen (bräuchte echte Testdateien)
- Ob LLM-Chat-Interfaces Excel-Tabellen als strukturierte Eingabe sinnvoll
  annehmen (ChatGPT versteht TSV, Claude versteht Markdown-Tabellen — aber
  die Redaktion muss das Ausgabeformat erhalten)

## Größte Bedrohung

Scope-Creep. Stufe A ist ein sauberer, begrenzter Feature-Schritt. Mit
Stufe C beginnen hieße, ein anderes Produkt mit anderem Privacy-Modell zu
bauen und es als Erweiterung zu tarnen.
