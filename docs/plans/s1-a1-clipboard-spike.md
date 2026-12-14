<!-- doc-face: internal -->
> Internes Arbeitsdokument (ADR 0013) — Spike-Plan und Parser-Anforderungen, kein Produktzustand. Keine externen Claims.

# S1 · A1 — Clipboard-Realitäts-Spike (Excel, LibreOffice, Google Sheets, Numbers)

- **Stand:** 2026-12-14
- **Auftrag:** `docs/status/ai-dokumenten-scan-entwicklungsplan.md:63-88` (A1); Architektur-Gate `docs/adr/0012-structured-paste-detection.md:144`
- **Lieferung:** Messplan, synthetischer Fixture-Plan, Anforderungen an A2, Empfehlung für den Dev-Switch. Die App-Beobachtung ist ein manueller Capture-Schritt; in dieser Headless-Umgebung ist sie nicht ausführbar.

## 0. Kurzfassung

Der Spike beantwortet drei Fragen: (1) welche MIME-Typen liegen beim Kopieren aus den vier Quellen im Clipboard, (2) welche Tabellenstruktur steckt in `text/html`, (3) welche Parser-Anforderungen folgen daraus für A2. Belegt ist heute nur die Repo-Ausgangslage: der Interceptor liest ausschließlich `text/plain` (`src/content/paste-interceptor.ts:213`), die Mindestlänge ist 10 Zeichen (`src/shared/constants.ts:20`), der harte Cap 200.000 (`:29`). Alles Quell-spezifische ist **Hypothese (H)** und wird in der Capture-Runde ersetzt.

## 1. Ausgangslage (belegt)

| Fakt | Beleg |
|---|---|
| Nur `text/plain` wird gelesen | `src/content/paste-interceptor.ts:213` |
| Mindestlänge Paste | `src/shared/constants.ts:20` (`MIN_PASTE_LENGTH = 10`) |
| Harter Pre-WASM-Cap | `src/shared/constants.ts:29` (`MAX_DETECTION_TEXT_LENGTH = 200_000`) |
| Tabellen-Caps | `docs/adr/0012-structured-paste-detection.md:61-68` |
| Merged-Cell-Politik | ebd. `:70` |
| Fallback-Matrix | ebd. `:72-81` |
| TSV-Quoting | ebd. `:98` |
| A1-Auftrag | `docs/status/ai-dokumenten-scan-entwicklungsplan.md:63-88` |
| A2-Auftrag | ebd. `:90-119` |
| jsdom nur transitiv | `package.json:89` (`jest-environment-jsdom`); Jest-Env ist `node`: `jest.config.js:3` |
| Debug-Schalter | `src/offscreen/debug.ts:5` (Lesen), `:26` (Log-Senke); Default in `src/shared/constants.ts:81-143` |
| Internal-Face | `docs/adr/0013-doc-face-declaration.md:35-47` |

**Korrektur zur Annahme „jsdom ist devDependency“:** `package.json` deklariert `jest-environment-jsdom` (`:89`), nicht `jsdom` selbst. `jsdom` kommt transitiv darüber; das Spike-Skript setzt `npm install` voraus.

## 2. Formatstruktur

### 2.1 Beobachtungsstatus

Echte Clipboard-Inhalte aus Excel/LibreOffice/Sheets/Numbers sind in dieser Laufzeit nicht erzeugbar (kein GUI, keine Clipboard-API). Der Spike ist deshalb als **Messplan** dokumentiert: die Capture-Runde füllt die Matrix; bis dahin bleiben Quell-Eigenheiten mit **(H)** markiert. Der Parser darf sich ohnehin nicht auf eine App-Version verlassen, sondern nur auf HTML-Tabellensemantik.

### 2.2 Generische Struktur (quellenunabhängig)

Ein kopierter Tabellenbereich liegt als HTML-Fragment mit `<table>` vor: Zeilen `<tr>`, Zellen `<td>`/`<th>`, Attribute `rowspan`/`colspan`, Entity-Referenzen, `<br>`, Kommentarknoten und Inline-Styles. `text/plain` ist eine **separate** TSV-artige Serialisierung derselben Auswahl; keine der beiden Formen ist aus der anderen ableitbar. A2 nutzt HTML für die Struktur und plain nur als Fallback.

Escaping, das A2 deterministisch behandeln muss:

- **HTML-Entities** (`&amp;`, `&lt;`, `&nbsp;`, `&#10;`, `&#9;`) dekodiert der HTML-Parser. Nicht erneut dekodieren, Zelltext nie über `innerHTML` serialisieren.
- **Zeilenumbruch in der Zelle:** `<br>` und `&#10;` bedeuten dasselbe; beide → `\n`.
- **`&nbsp;`** ist U+00A0: für Menschen unsichtbar, für Vergleiche nicht. → Leerzeichen.
- **`text/plain`** trennt Zellen mit TAB und Zeilen mit Zeilenumbruch; Zellen mit TAB/LF werden von manchen Quellen gequotet (`"` verdoppelt). Ob und wie jede Quelle quotet, ist Messwert, keine Annahme.

### 2.3 Quellen-Matrix (Hypothesen)

| Quelle | `text/plain` (H) | `text/html` (H) | Prüfpunkte | Beleg |
|---|---|---|---|---|
| Excel | TSV, CRLF, mehrzeilige Zellen gequotet | `<table>` + MSO-Styles + Conditional Comments, `<!--StartFragment-->`, Spans für Verbundzellen | CF_HTML-Header? `<br>` vs. `&#10;`? mso-Kommentare zählen | Plan nennt Excel-HTML mit MSO-Styles/Comments und Verbundzellen: `docs/status/ai-dokumenten-scan-entwicklungsplan.md:73-76` |
| LibreOffice | TSV | eigenes HTML-Gerüst | `<colgroup>`? Klassen? Spans? | Plan nennt LibreOffice nicht separat; Erwartung wie Sheets (ebd. `:74`) |
| Google Sheets | TSV | anderes HTML als Excel | Inline-Styles, `<meta>`, Spans? | ebd. `:74` |
| Numbers (macOS) | TSV | wieder anderes HTML | Spans? `<br>`? Dezimaltrenner | ebd. `:74-75` |

Vertrauen heute: **niedrig** für alle vier. Der Plan belegt Unterschiede nur für Excel/Sheets/Numbers, nicht für LibreOffice und nicht im Detail.

### 2.4 Messmatrix pro Capture

Pro Quelle und Fall notieren (anonymisiert, nur Metadaten):

`event.clipboardData.types` (Reihenfolge) · Länge je Typ · beginnt HTML mit `Version:`-Header (CF_HTML)? · enthält `<!--StartFragment-->`? · Tabellenzahl · Zeilen · Spalten · Zellen · Merges und maximaler Span · `<br>`-Zahl · Entity-Arten · `<thead>`/`<th>` · mso-Kommentare · plain: Zeilen/Tabs/Quotes, CRLF vs. LF · Delta plain-Zellen vs. HTML-Slots · Parser-Ergebnis.

Manuelles Protokoll: synthetische Arbeitsmappe (erfundene Namen/Firmen), Bereich kopieren, Dev-Seite mit Switch, Matrix ausfüllen. **Nie echte Daten kopieren.**

## 3. Fixture-Plan (synthetisch)

### 3.1 Ablage und Metadaten

    tools/clipboard-spike/fixtures/<quelle>/<fall>.html
    tools/clipboard-spike/fixtures/<quelle>/<fall>.plain.txt
    tools/clipboard-spike/fixtures/<quelle>/<fall>.expected.json
    tools/clipboard-spike/fixtures/_edge/<fall>.html

Jede Fixture trägt in Zeile 1 einen Herkunfts-/Versionsheader (Pflicht aus `docs/status/ai-dokumenten-scan-entwicklungsplan.md:225-229`):

    <!-- fixture: synthetic | source: Excel | app: <Version> | os: <Version> |
         structure: captured|reconstructed | created: 2026-12-14 | refresh-by: 2027-06-14 -->

`structure: reconstructed` ist Pflicht, solange keine echte Capture vorliegt; nur die **Struktur** wird aus einer Capture übernommen, die Zelltexte bleiben erfunden. Refresh-Intervall: 6 Monate.

### 3.2 Fall-Matrix

Pro Quelle (4):

| Fall | Zweck |
|---|---|
| `simple-3x3` | 3×3, eine leere Zelle, Text + Zahl |
| `merged` | `rowspan`, `colspan`, beides kombiniert |
| `multiline-quote` | Zelle mit LF, TAB, `"`, `<`, `&`, `&nbsp;` |
| `unicode-locale` | Umlaute, Emoji, CJK, Dezimalkomma, Datum |
| `single-cell` | 1×1 → muss `no-table` ergeben |
| `nested` | Tabelle in einer Zelle |

Geteilt in `_edge/` (je einmal):

| Fall | Zweck |
|---|---|
| `one-row` | 1×N → `no-table` |
| `malformed` | ungeschlossene Tags, `<td>` ohne `<tr>` |
| `xss` | `<script>`, `<img onerror>`, `<style>` in Zelle → nur Text |
| `hidden` | `style="display:none"` → Entscheidung dokumentieren |
| `many-tables` | zwei Top-Level-Tabellen |
| `cap-rows` / `cap-cells` / `cap-chars` / `cap-cell-chars` | generiert je knapp über der Cap |

### 3.3 Gegenprobe

`expected.json` hält die erwartete Matrix fest: `{ kind, rows, cols, matrix, merges, nonEmptyCells }` bzw. `{ kind: "cap-exceeded", reason }` / `{ kind: "no-table" }`. Das Skript `tools/clipboard-spike/parse-sample.mjs` parst eine Fixture und gibt die Matrix aus; die A1-Umsetzung vergleicht Skript-Ausgabe gegen `expected.json` (Gate aus `docs/status/ai-dokumenten-scan-entwicklungsplan.md:86-87`).

Fixtures werden **generiert** (Generator-Skript in der A1-Umsetzung), nicht per Screenshot echter Tabellen erzeugt (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:82-84`).

## 4. Anforderungen an den Parser A2

### 4.1 Vertrag und Ablauf

**R1 — Vertrag.** Reine Funktion im Content-Script: `parsePastedTable(html: string, plainText: string): TableParseResult`. Ergebnis-Union: `{ kind: 'table', rows, cols, cells: {row, col, text}[], merges: {row, col, rowSpan, colSpan}[], totalChars }` | `{ kind: 'no-table' }` | `{ kind: 'cap-exceeded', reason }` | `{ kind: 'parse-error' }`. Kein DOM-Anhängen, kein Storage, kein Netzwerk, keine Timer.

**R2 — Beide Formate lesen, vor dem Längen-Gate entscheiden.** Der Handler liest `text/plain` und `text/html` aus demselben Ereignis (heute nur plain: `src/content/paste-interceptor.ts:213`). Billiger Prefilter (`/<table[\s>]/i`) entscheidet, ob geparst wird. Die Tabellenentscheidung fällt **vor** dem bestehenden `MIN_PASTE_LENGTH`-Gate (R11).

**R3 — Roh-HTML-Guard vor DOMParser.** Längenlimit auf dem HTML-String (Vorschlag `MAX_TABLE_HTML_CHARS = 4_000_000`, im Spike messen; offener Punkt). Ein mehr-MB-HTML-String kann Speicher und Main-Thread vor jeder Zell-Cap-Prüfung belasten; die Zell-Caps greifen erst nach dem Parsen (ADR 0012:59). Bei Überschreitung: Fallback-Pfad (R12), kein Abschneiden.

**R4 — Detached parsen.** `new DOMParser().parseFromString(html, 'text/html')`; das Ergebnis wird nie in das Live-Dokument gehängt und nie gerendert (ADR 0012:36-38, :136). Keine Ressourcen anhängen (`img`/`iframe`/`link` entfernen, bevor Text gelesen wird).

**R5 — Tabellenauswahl.** Alle **Top-Level**-`<table>` in Dokumentreihenfolge. Verschachtelte Tabellen werden nicht separat verarbeitet, sondern in die Trägerzelle abgeflacht (R8), damit keine Zelle doppelt zählt und kein Inhalt verloren geht. Kein `<table>`-Token im HTML → `no-table`. Token vorhanden, aber DOM liefert keine Tabelle → `parse-error` (unlesbar), nicht `no-table`.

**R6 — Zeilen und Zellen.** `table.rows` (enthält thead/tbody/tfoot, aber keine Zeilen verschachtelter Tabellen) und `row.cells` (td und th). Keine eigene Selektor-Kaskade, keine Sortierung.

### 4.2 Zellen, Spans, Text

**R7 — Verbundzellen.** Belegungsraster; Anker ist die erste freie Spalte der Zeile. Inhalt nur am Anker, überdeckte Slots leer; `merges` ist UI-Metadatum (ADR 0012:70). Spans **vor** der Allokation gegen die Caps prüfen und klemmen: nicht-numerisch/negativ → 1; `rowspan=0` → im Spike 1 (offener Punkt: „bis Sektionsende“); Span reißt eine Cap → `cap-exceeded`, keine Teiltabelle.

**R8 — Zelltext und Escaping.** Nur Text, nie HTML: `script`/`style`/`template` entfernen; `<br>` → `\n`; verschachtelte Tabelle zeilenweise mit `\n`, zellenweise mit `\t` abflachen; Entities dekodiert der HTML-Parser (nicht erneut dekodieren, nie `innerHTML`); `\u00A0` → Leerzeichen; `\r\n?` → `\n`; Text ungetrimmt speichern, nur für „nicht leer“ den getrimmten Wert prüfen; `<img alt>` ignorieren; kein `innerText` (braucht Layout), kein `getComputedStyle`.

**R9 — Caps.** Aus ADR 0012:61-68: `MAX_TABLE_CHARS = 200_000`, `MAX_TABLE_ROWS = 2_000`, `MAX_TABLE_CELLS = 20_000`, `MAX_CELL_CHARS = 10_000`. Gezählt werden **expandierte** Slots, Zeilen nach Expansion, Summe der Zelltexte und die längste Zelle. Prüfung während des Aufbaus; jedes Überreißen → komplettes Verwerfen (nie abschneiden, ADR 0012:59).

**R10 — Mindestkriterien.** ≥2 Zeilen, ≥2 Spalten, ≥2 nicht-leere Zellen, Gesamttext ≥ `MIN_PASTE_LENGTH` (10, `src/shared/constants.ts:20`) (ADR 0012:68). Sonst `no-table` und unveränderter Fließtextpfad.

**R11 — MIN_PASTE_LENGTH-Blindstelle.** Heute kehrt `handlePaste` zurück, bevor `preventDefault` greift, wenn plain fehlt oder kürzer als 10 Zeichen ist (`src/content/paste-interceptor.ts:213`, Schwelle `src/shared/constants.ts:20`). Der Browser fügt dann **nativ** ein – auch das HTML einer Tabelle. Eine 2×2-Tabelle mit kurzen Zellen (`a\tb\nc\td` = 7 Zeichen) wird dadurch komplett ungereviewt eingefügt, nicht bloß im Fließtextmodus. A2 muss daher: bei HTML mit Tabellenkandidat zuerst parsen; liefert das eine gültige Tabelle, Tabellenpfad unabhängig von der plain-Länge; sonst das bestehende plain-Gate unverändert anwenden. Für Tabellen ersetzt R10 das Gate. Block-Modus für kurze Nicht-Tabellen-Pastes: offener Punkt.

### 4.3 Fallback, Ausgabe, Tests

**R12 — Deterministischer Fallback.** Spiegelt ADR 0012:72-81:

| Situation | assistive/warn | block |
|---|---|---|
| kein HTML / kein `<table>`-Token | plain unverändert | plain unverändert |
| Token vorhanden, DOM unlesbar / `parse-error` | plain + sichtbares Label | **blocken** |
| Cap gerissen | plain + Label, nur wenn plain ≤ `MAX_DETECTION_TEXT_LENGTH` | sonst blocken |
| plain > `MAX_DETECTION_TEXT_LENGTH` | bestehende too-long-Behandlung | dieselbe |

Im Block-Modus nie das Original einfügen (ADR 0003; `src/content/paste-interceptor.ts:454-457`). Label sichtbar, nie still (ADR 0012:81): „Tabelle zu groß/nicht lesbar — Fließtext-Modus“.

**R13 — TSV-Ausgabe.** Standard TSV (ADR 0012:98-99). Zellen mit TAB, CR, LF oder `"` quoten, `"` verdoppeln; Zeilen mit `\n` verbinden; jede Zeile auf `cols` Felder auffüllen; Verbund-Slots leer, Ankerwert am Anker. Round-Trip-Test ist Release-Blocker (ADR 0012:98).

**R14 — Determinismus.** Kein `innerText`, kein CSS/Layout, keine Locale-APIs, kein `Date`/Zufall, stabile Iterationsreihenfolge; gleiche Eingabe → gleiche Matrix. Die einzige nicht kontrollierbare Größe ist das HTML-Parsing des Browsers selbst; deshalb Fixtures statt Heuristiken.

**R15 — Tests.** Jede A1-Fixture gegen ihre erwartete Matrix; Cap-Grenzen (genau Cap, Cap+1) für alle vier Caps; malformed HTML; XSS-Zellen (`script`/`img onerror`/`style`) bleiben Text und werden nicht ausgeführt; Spies: kein Netzwerk, kein Storage, kein DOM-Anhängen; Eigenschaftstest: zufällige Rechtecke mit Spans → Matrix-Dimensionen = erwartete Belegung; Laufzeitmessung bei Cap-Größe (Zielwert in A2 festlegen, Main-Thread darf nicht sekundenlang blockieren).

## 5. Dev-only Diagnose-Switch

**Ziel (Plan):** `text/plain` + `text/html` des Paste-Events für Fixtures sichtbar machen (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:69-71`), ohne Produktänderung.

**Empfehlung: Struktur-Telemetrie statt Inhalts-Export.**

- Gate: bestehender `settings.debug` (`src/offscreen/debug.ts:5`, Log-Senke `:26`) **und** ein Build-Zeit-Flag (Dev-Build); nie im Release.
- Ausgabe nur Metadaten: types, Längen, Tabellenzahl, Zeilen, Spalten, Zellen, Merges, max. Span, br-Zahl, Entity-Arten, mso-Kommentare, CF_HTML-Header, Parser-Ergebnis. **Keine Zelltexte.**
- Kein Speichern: kein `chrome.storage`, keine Datei, kein Netzwerk, kein Audit-Event (`AUDIT_LOG_VERSION` bleibt 1, ADR 0012:42).
- Optionaler Roh-Dump nur mit explizitem zweitem Flag und Warnung, ausschließlich im Dev-Build; der Entwickler kopiert die **Struktur** manuell in eine synthetische Fixture.
- **Warum nicht automatisch „anonymisierte“ Fixtures:** Freitext in Zellen lässt sich nicht verlässlich anonymisieren; der Plan verlangt synthetische Fixtures (`docs/status/ai-dokumenten-scan-entwicklungsplan.md:82-84`). Ein Export echter Inhalte wäre der falsche Weg.
- Log-Beispiel: `[PG:paste-spike] types=text/plain,text/html plainLen=57 htmlLen=1842 tables=1 rows=4 cols=3 cells=9 merges=1 maxSpan=2x1 br=2 entities=nbsp,amp comments=mso cfHtml=false parser=table`

## 6. Offene Punkte

1. CF_HTML-Header (`Version:`/`StartHTML`) im `text/html` unter Windows – wird er von Chrome gestrippt?
2. Relevanz von `text/rtf` (und weiteren Typen) für Stufe A.
3. App-/OS-Versionen je Quelle und Refresh-Intervall (Fixture-Drift, `docs/status/ai-dokumenten-scan-entwicklungsplan.md:225-231`).
4. Versteckte Zeilen/Spalten: A2 v1 filtert nicht (mehr Inhalt reviewen ist fail-safe); später enger `display:none`-Filter?
5. Mehrere und verschachtelte Tabellen:Policy aus R5 bestätigen.
6. Drop-Pfad (`src/content/paste-interceptor.ts:248`): Tabellenmodus auch für Drag&Drop?
7. Block-Modus für kurze Nicht-Tabellen-Pastes (R11).
8. Wert von `MAX_TABLE_HTML_CHARS` (R3).
9. `rowspan=0`-Semantik (R7).
10. `<caption>`, `<th>`-Kopfzeilen: ignorieren oder als Zellen zählen?
11. Plain-vs-HTML-Zellenzahl-Delta: nur loggen oder Fallback-Regel?
12. Laufzeit-Zielwert für den Parser bei Cap-Größe (R15).
13. Zählt `MAX_TABLE_CHARS` die Zelltexte oder das Roh-HTML? Vorschlag: Zelltexte (ADR 0012:63 nennt die Identität mit `MAX_DETECTION_TEXT_LENGTH`, das ist Detektionstext).

## 7. Abnahmekriterien für A1

- Messmatrix (2.4) für alle vier Quellen ausgefüllt; Quell-Eigenheiten von (H) auf beobachtet umgestellt.
- Mindestens 4 × 6 Quell-Fixtures plus Edge-Fixtures, synthetisch, mit Herkunftsheader und `expected.json`.
- `parse-sample.mjs --self-check` grün; jede Fixture liefert die erwartete Matrix.
- A2-Anforderungen (R1–R15) reviewed und angenommen.
- Keine echten Daten, keine neue Dependency, keine Produktänderung.
