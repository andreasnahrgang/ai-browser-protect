<!-- doc-face: evidence -->
# Structured Paste Detection: Zell- und Blockgrenzen im Paste-Flow, keine Datei-Interception

- **Status:** Angenommen (Architektur-Gate) — 2026-12-14
- **Datum:** 2026-12-14
- **Feature:** S1 (Stufe A Excel/TSV, Stufe B Word/HTML)
- **Ersetzt:** keines
- **Verwandt:** ADR 0003 (Enforcement), ADR 0010 (Company-Secrets-Packs), ADR 0013 (Doc-Faces), ADR 0017 (Produktfamilie)

## Kontext

Der Paste-Interceptor liest heute ausschließlich `text/plain` aus dem Clipboard-Ereignis (`src/content/paste-interceptor.ts:213`) und schickt diesen Text durch `processPaste` (`src/content/paste-interceptor.ts:305`). Excel, LibreOffice, Google Sheets und Word legen beim Kopieren aber zusätzlich `text/html` mit Tabellen-, Absatz- und Zellstruktur ab. Im Fließtext verschwinden diese Grenzen; eine Regel kann über zwei Zellen hinweg matchen und erzeugt dadurch falsche Treffer und falsche Redaktionsflächen (`docs/archive/dokumenten-scan-evaluierung.md:20-25`, `:74-83`).

Der harte Pre-WASM-Cap ist `MAX_DETECTION_TEXT_LENGTH = 200_000` Zeichen (`src/shared/constants.ts:29`); die Mindestlänge für einen Paste ist `MIN_PASTE_LENGTH = 10` (`src/shared/constants.ts:20`). Der Company-Rule-Scan im WASM hat ein Zeitbudget von 50 ms (`COMPANY_RULE_TIME_BUDGET_MS`, `crate/src/regex_recognizers.rs:11`) und beendet die Regel-Schleife bei Überschreitung ohne Flag (`crate/src/regex_recognizers.rs:218-219`, `:261`); oberhalb von `MAX_COMPANY_SCAN_BYTES` liefert er still eine leere Trefferliste (`crate/src/regex_recognizers.rs:197`). Das Audit-Format ist eingefroren: `AUDIT_LOG_VERSION = 1` (`src/shared/audit/types.ts:9`).

Der Master-Weiterentwicklungsplan verlangt diese ADR als bindenden Schritt 0 vor jedem Code (`docs/management/master-weiterentwicklungsplan.md:44`) und trennt Pfad 1 (Paste-Schutz A+B) von Pfad 2 (Datei-Pre-Scan C, Pivot) (ebd. §4). Die Evaluierung hält fest, dass „Dokumenten-Scan“ zwei verschiedene Produkte beschreibt (`docs/archive/dokumenten-scan-evaluierung.md:20-25`).

## Entscheidung

### 1. Pfad-Trennung

| Pfad | Interception-Punkt | Privacy-Modell | Status |
|---|---|---|---|
| Pfad 1 — Stufe A+B | bestehendes Paste-Ereignis (`src/content/paste-interceptor.ts:213`) | unverändert: Inhalt bleibt lokal, Audit nur Metadaten | **in dieser ADR entschieden** |
| Pfad 2 — Stufe C-1 | separate Aktion „PDF vor dem Upload prüfen“, kein File-Input-Hook | erweitert: geparstes Dokument liegt im Offscreen-Speicher | konditional, nur bei Tenant-Nachfrage |
| Stufe C-2 | Datei-Interceptor/Upload | neu (Dokumenten-Gateway) | **bewusst ausgeschlossen** |

- **Pfad 1 ist Gegenstand dieser ADR.** Zellgrenzen (Stufe A) und Blockgrenzen (Stufe B) sind Detektions- und Review-Einheiten an derselben Interception-Stelle; es entsteht kein zweiter Paste-Pfad.
- **C-1 (PDF-Pre-Scan) ist nicht Teil dieses Paste-Pfads.** Sie ist eine separate Nutzeraktion, warnt nur und redigiert die Datei nicht (`docs/management/master-weiterentwicklungsplan.md:71-73`); sie hakt keine `input[type=file]`-Elemente ab (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:404-419`). Ihre erweiterte Privacy-Garantie (Dokument im Speicher) muss sie in ihrer eigenen Doku offenlegen.
- **C-2 ist ausgeschlossen**, bis der Eigentümer den Pivot beschließt und eine eigene ADR ihn trägt (`docs/management/master-weiterentwicklungsplan.md:75`, `:137`). C-2 ist keine „Erweiterung“, sondern ein anderes Produkt mit anderem Privacy-Modell, breiteren Host-Permissions und binärer Redaktion (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:450-460`). Die älteren Pläne nennen dafür „ADR 0013“; diese Nummer ist durch die Doc-Face-ADR belegt (`docs/adr/0013-doc-face-declaration.md:1`). Eine künftige C-2-ADR bekommt eine neue Nummer.

### 2. Pfad-1-Ansatz: Struktur am selben Paste-Punkt

- Der Paste-Handler liest künftig `text/plain` **und** `text/html` aus demselben `ClipboardEvent`; `text/plain` bleibt der Fallback und der unveränderte Pfad für Nicht-Tabellen.
- Tabellen werden mit dem plattform-eigenen `DOMParser` geparst. Es kommt **keine neue Parser-Dependency** hinzu (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:90-119`); eine externe HTML-Parser-Lib wäre Bundle- und Supply-Chain-Risiko ohne Not (ebd.:113-115).
- Stufe A liefert eine zelladressierte Repräsentation `{row, col, text}`; Stufe B erweitert dieselbe Mechanik auf Blöcke (Absätze, Tabellen, Textfelder, Kommentare) mit Quellen-Label (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:297-322`).
- Alles läuft client-seitig im bestehenden Content-Script/Offscreen-Dokument: **keine neuen Berechtigungen, kein Netzwerkpfad, keine neue Interception-Stelle**.
- Das Overlay rendert Zell-/Blockinhalte **nur als Text mit Struktur-Labels**, niemals als fremdes HTML (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:324-347`).

### 3. Privacy und Audit bleiben unverändert

- `AUDIT_LOG_VERSION` bleibt `1` (`src/shared/audit/types.ts:9`). Es kommen **keine neuen kanonischen Audit-Felder** hinzu; die Zelladresse gehört in die UI-Repräsentation, nicht ins Audit-Event (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:139-142`). Die Hash-Ketten-Verifikation bereits ausgelieferter Endpunkte bleibt gültig.
- Die geparste Tabelle lebt nur im Speicher für die Dauer des Reviews und wird danach verworfen; Zellinhalte werden nicht gespeichert und nicht gesendet. Ausgegeben wird nur das redigierte Ergebnis.
- `text/html` ist Teil des bereits vorhandenen Paste-Ereignisses; es wird keine Host-Permission erweitert.

### 4. NER im Zellmodus: nein für 0.7.0

Für 0.7.0 läuft der Zellmodus **deterministisch** (RE2: Built-in-Regex und Company-Rules); NER bleibt dem Fließtextpfad vorbehalten. Begründung:

- NER über bis zu 20.000 Zellen multipliziert Modell-Overhead und Latenz; das NER-Modell ist die große Offscreen-Ressource, nicht der Paste-Pfad.
- Kurze Zellstrings liefern NER wenig Kontext; Confidence und Label-Qualität sinken genau dort, wo zellweise freigegeben wird.
- Zell-Review braucht erklärbare, stabile Spans (Regel-ID, Severity, Lock); probabilistische NER-Spans pro Zelle erzeugen Overlay-Rauschen ohne Auditierbarkeit.
- Das Overlay kennzeichnet den Zellmodus als **regelbasiert**; es gibt keinen NER-Claim für Zellen. Der Fließtextpfad bleibt unverändert.

**Revisit, wenn** ein Zellkorpus mit gelabelten Beispieldaten zeigt, dass die Regex-Recall für einen zahlenden Tenant nicht reicht und die p95-Latenz im Budget bleibt. Dann entscheidet eine eigene Messung, nicht diese ADR.

### 5. Caps, Mindestgröße und Merged Cells

Caps sitzen im Parser, nicht erst im Matcher (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:105-108`). Es wird **nie abgeschnitten**: eine Tabelle, die einen Cap reißt, fällt vollständig auf den Fließtextpfad zurück (Abschnitt 6).

| Cap | Wert | Ableitung |
|---|---|---|
| `MAX_TABLE_CHARS` | 200.000 | identisch mit `MAX_DETECTION_TEXT_LENGTH` (`src/shared/constants.ts:29`); mehr Text lehnt bereits der bestehende Pre-WASM-Cap ab |
| `MAX_TABLE_ROWS` | 2.000 | begrenzt DOM-Größe und Overlay-Höhe; 2.000 Zeilen × 10 Spalten erreichen den Zell-Cap |
| `MAX_TABLE_CELLS` | 20.000 | Obergrenze für Reviewbarkeit und Zeitbudget-Verteilung; mehr Zellen kann kein Mensch seriös freigeben |
| `MAX_CELL_CHARS` | 10.000 | eine einzelne Zelle dieser Größe ist kein Tabelleninhalt mehr, sondern ein Dokument |

**Mindestgröße für Tabellen:** Tabellenmodus nur bei mindestens 2 Zeilen, 2 Spalten, 2 nicht-leeren Zellen und Gesamtinhalt ≥ `MIN_PASTE_LENGTH` (10 Zeichen, `src/shared/constants.ts:20`). Sonst bleibt es beim Fließtextpfad; eine Excel-Tabelle um einen einzelnen Wert soll das Review nicht umbauen.

**Merged-Cell-Politik:** `rowspan`/`colspan` werden zu einem Rechteck expandiert. Der Inhalt steht **einmal am Anker** (min. Zeile, min. Spalte); überdeckte Slots sind leer und tragen nur im UI-Modell einen `mergedFrom`-Verweis. Begründung: duplizierter Inhalt würde Treffer vervielfachen und erlauben, eine Kopie abzuwählen, während eine andere stehen bleibt; Excel selbst kopiert den Wert ebenfalls nur am Anker. Das Overlay rendert die Verbundzelle einmal über die Region; nur der Anker ist fokussierbar. Die TSV-Ausgabe schreibt den (ggf. redigierten) Wert am Anker und leere Felder für die überdeckten Slots.

### 6. Fallback-Verhalten

| Situation | assistive / warn | block |
|---|---|---|
| kein `text/html` oder kein `<table>` | Fließtextpfad (unverändert) | Fließtextpfad (unverändert) |
| `DOMParser`-Fehler / unlesbare Tabelle | Fließtext-Fallback **mit sichtbarem Label** | **blocken** (fail-closed, kein Paste) |
| Cap überschritten | Fließtext-Fallback **mit sichtbarem Label**, kein Abschneiden | Fallback nur, wenn der Fließtext vollständig gescannt werden kann (≤ `MAX_DETECTION_TEXT_LENGTH`); sonst blocken |
| Fließtext > `MAX_DETECTION_TEXT_LENGTH` | bestehende „text-too-long“-Behandlung (kein Paste) | dieselbe Behandlung |

Im Block-Modus darf ein fehlgeschlagener Parser nie zum Einfügen des Originals führen; das ist dieselbe Regel wie bei fehlgeschlagener Detektion (`src/content/paste-interceptor.ts:454-457`, ADR 0003). Ein Fallback ist immer im Overlay gekennzeichnet („Tabelle zu groß/nicht lesbar — Fließtext-Modus“), nie still (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:109-112`). Der Fallback ändert das Audit-Format nicht.

### 7. Partial-Scan-Flag ist Pflicht

Die WASM-Erkennung hat ein Zeitbudget und kann heute still Teile überspringen (`crate/src/regex_recognizers.rs:218-219`, `:261`; Input-Cap `:197`). Für den Zellmodus gilt deshalb:

- `detect_company_cells` liefert neben den Spans einen **Status pro Zelle**: `complete`, `partial` oder `skipped`, plus ein Tabellen-Flag.
- Das 50-ms-Budget gilt **global über alle Zellen**, nicht pro Zelle. Zellen, die nicht begonnen wurden, sind `skipped`; die Zelle, in der das Budget endet, ist `partial`. Auch ein per-Regel-/Match-Cap, das die Suche vorzeitig beendet, markiert die Zelle `partial`.
- **Eine Zelle gilt nur als „clean“, wenn ihr Status `complete` ist.** Eine Zelle ohne gescannten Inhalt ist nie clean.
- UI: `partial`/`skipped` werden als „nicht vollständig geprüft“ gerendert; der „keine PII“-Indikator erscheint für eine unvollständige Tabelle nicht. Im Block-Modus wird der Paste blockiert, außer der bestehende Override-Flow mit Begründung greift (auditiert wie heute, ADR 0003); in assistive/warn ist Original-Paste nur mit expliziter Bestätigung möglich.
- Das Statusfeld ist ein Wire-Feld der Zell-API, **kein kanonisches Audit-Feld**.

Der bestehende Fließtextpfad hat dasselbe stille Partial-Verhalten; ihn hier umzustellen wäre eine separate Änderung (offener Punkt). Der Zellmodus darf den Fehler nicht erben.

### 8. Ausgabeformat

- **TSV ist Standard**; Markdown-Tabelle ist optional und nur mit sichtbarer Nutzerauswahl. Es wird nie still konvertiert (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:181-209`).
- Zellen mit TAB, CR, LF oder `"` werden RFC-4180-artig gequotet (`"` verdoppelt). Das verhindert, dass Zellen beim Einfügen verschmelzen und eine redigierte Zelle in der Nachbarzelle landet (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:469`). Round-Trip-Tests inkl. Tab/Newline-in-Zelle sind Release-Blocker.
- Leere Zellen bleiben leer; Verbundzellen werden am Anker ausgegeben (Abschnitt 5). HTML wird nie ausgegeben.

### Nicht Gegenstand

Binäres Parsen von `.xlsx`/`.docx`/`.pdf`, OCR, Upload-Interception, neue Host-Permissions, NER im Zellmodus, Änderungen am Audit-Schema und jede Datei-Redaktion sind nicht Teil dieser ADR.

## Abgewogene Optionen

**Alles weiter als Fließtext behandeln (Status quo).** Abgelehnt: Strukturverlust ist genau das Problem; Regeln matchen über Zellgrenzen und die Review-Einheit bleibt zu grob (`docs/archive/dokumenten-scan-evaluierung.md:74-83`).

**Binäre Dateien parsen oder Uploads abfangen.** Abgelehnt: das ist C-2, ein Produkt-Pivot mit eigenem Privacy-Modell und eigenen Permissions (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:450-460`), nicht Pfad 1.

**Externe HTML-Parser-Dependency einführen.** Abgelehnt: `DOMParser` ist Plattform; eine Lib wäre Bundle- und Supply-Chain-Risiko (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:113-115`).

**NER pro Zelle in 0.7.0.** Abgelehnt: ungemessene Latenz- und Qualitätskosten, nicht auditierbare Spans (Abschnitt 4).

**Tabelle bei Cap abschneiden.** Abgelehnt: stiller Datenverlust; dann fehlt der Rest der Tabelle ohne Signal.

**Merged-Cell-Inhalt auf alle Slots duplizieren.** Abgelehnt: vervielfacht Treffer und Review-Entscheidungen für denselben Inhalt.

**Markdown als Default-Ausgabe.** Abgelehnt: TSV ist das verlustärmste Rasterformat und der von Tabellen-Quellen erwartete Paste.

**Unvollständig gescannte Zellen als clean anzeigen.** Abgelehnt: falsche Assurance; genau der Fehler, den das Partial-Flag verhindert.

## Konsequenzen

- Neue Parser-Module, Caps, zellweise WASM-API mit Statusfeld, Tabellen-Overlay und TSV-Round-Trip; Stufe A zielt auf Release 0.7.0 [Unreleased] — Code aktiv seit 2026-12 (siehe `docs/management/master-weiterentwicklungsplan.md:46`), Stufe B auf 0.8.0 (`:61-69`).
- Das Pack-Schema bleibt unverändert; Regeln laufen pro Zelle. `minExtensionVersion` wird nur angehoben, wenn Packs Zellkontext deklarieren (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:244-246`).
- Neue Claim-Matrix-Zeilen bleiben **GEPLANT**, bis A7/B5 die Evidenz liefert (`docs/status/claim-matrix.md:112-118`); diese ADR allein ändert keine Claims.
- Eine Stufe pro Feature-PR/Release (`docs/management/master-weiterentwicklungsplan.md:44`).
- Keine Audit-Migration: bestehende Audit-Logs bleiben lesbar und verifizierbar.

## Risiken

- **TSV-Escaping/Datenintegrität:** Zellen verschmelzen unbemerkt, redigierte Inhalte landen in Nachbarzellen (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:469`). Gegenmittel: Quoting plus Round-Trip-Release-Blocker.
- **Stilles Partial-Scan:** ohne Flag wirkt eine unvollständig geprüfte Tabelle clean. Gegenmittel: Statuspflicht (Abschnitt 7).
- **Falsche Span-zu-Zell-Zuordnung** bei Verbundzellen: Nutzer sperrt die falsche Zelle (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:171-175`). Gegenmittel: Anker-Semantik plus Tests.
- **Overlay-XSS** über fremdes Paste-HTML (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:335-340`). Gegenmittel: Text-only-Rendering, SAST-Gate.
- **Budget-Multiplikation:** 50 ms pro Zelle × viele Zellen (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:135-137`). Gegenmittel: globales Budget plus Partial-Flag.
- **Fixture-Drift:** CI grün, Realität kaputt (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:225-231`). Gegenmittel: Herkunfts-/Versionsheader, Auffrischungsintervall.
- **Claim-Erosion:** „Excel-Schutz“ statt „zellweise Tabellen-Erkennung“ (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:251-254`). Gegenmittel: Claim-Matrix-Disziplin.
- **Pathologisches HTML:** sehr breite/tiefe Tabellen blockieren den Main-Thread (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:105-108`). Gegenmittel: Caps im Parser.

## Offene Punkte

- A1-Clipboard-Spike mit synthetischen Fixtures aus ≥4 Quellsystemen vor der Parser-Finalisierung (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:63-88`).
- NER im Zellmodus: erst nach 0.7.0 messen (Revisit-Kriterium in Abschnitt 4).
- Ob die Ziel-Chats redigierte TSV/Markdown-Tabellen sinnvoll annehmen (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:505`).
- C-1: Tenant-Nachfrage und pdf.js-Go/No-Go; C-2: Eigentümer-Votum und neue ADR-Nummer.
- Ob der bestehende Fließtextpfad dasselbe Partial-Flag erhält (separate Änderung).
- Caps dürfen ohne ADR gesenkt, aber nicht erhöht werden; eine Erhöhung braucht ein ADR-Update.
- Claim-Matrix-GEPLANT-Zeilen und Dokumentation sind Folgearbeiten; diese Änderung legt nur die ADR an.
