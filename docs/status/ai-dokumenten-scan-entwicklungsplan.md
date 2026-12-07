<!-- doc-face: internal -->
# Entwicklungsplan — Privacy Guardrail Enterprise AI-Dokumenten-Scan

# Schritt-für-Schritt mit Herausforderungen und Gefahren je Schritt · Principal Reviewer

| Feld | Wert |
|---|---|
| Datum | 2026-12-07 |
| Basis | Privacy Guardrail 0.6.0 (Tag `v0.6.0` auf `49ee8f2`, main `3c13d32`); Roadmap-Basis `dateien-weiterentwicklung.md`; Bewertungsgrundlage `dokumenten-scan-evaluierung.md` |
| Status | Plan; keine Umsetzung begonnen |
| Geltungsbereich | Stufe A und B = Erweiterungen des bestehenden Produkts · Stufe C-1 = optionales Zusatzfeature · Stufe C-2 = Produkt-Pivot mit eigener ADR und Eigentümer-Entscheidung |
| Disziplin | Eine Stufe, ein Feature-PR, ein Release. Merge nur über `scripts/merge-gate.sh` (ADR 0011). Neue Claims nur mit neuer Claim-Matrix-Zeile. |
| Offene Vorgänger (Anwender-Lane) | Pilot-Smoke auf echten Accounts, kuratierter Public-Push, DPO-Entscheid #23 — kein Blocker für Schritt 0 und Stufe A |

## 0. Wie dieser Plan zu lesen ist

Jeder Schritt nennt Ziel · Umfang (berührte Dateien) · Herausforderungen ·
**Gefahren (Principal-Reviewer-Bewertung)** · Validierung/Gate · Aufwand.
„Gefahren" sind die Bedingungen, unter denen der Schritt das Produkt
beschädigt — nicht die Unwahrscheinlichkeiten, sondern die realen
Fehlschlagmodi. Reihenfolge ist bindend; kein Schritt beginnt, bevor das Gate
des vorherigen grün ist.

Die größte übergreifende Gefahr bleibt **Scope-Creep** (bekannt aus der
Roadmap-Analyse): Jeder Schritt, der „schon mal" Datei-Parsing oder
Redaktion binärer Formate anfasst, baut ein anderes Produkt und tarnt es
als Erweiterung.

---

## Schritt 0 — ADR 0012 „Structured paste detection"

**Ziel:** Architektur-Entscheidung, die zwei Dinge trennt: (a) den
Zell-/Absatz-Ansatz innerhalb des bestehenden Paste-Flows (Stufe A+B) und
(b) jeden Ansatz, der Dateien parst (Stufe C). Jeder Pfad bekommt seine
eigene dokumentierte Privacy-Garantie; C-2 wird ausdrücklich als
Produkt-Pivot gekennzeichnet, nicht als Roadmap-Fortsetzung.

**Umfang:** `docs/adr/0012-structured-paste-detection.md` (neu);
Vorab-Zeilen in `claim-matrix.md` (Status GEPLANT).

**Herausforderungen:** Die Grenze muss technisch scharf sein
(Interception-Punkt, Speichermodell, UI-Form), sonst wird sie in Code-Reviews
verhandelbar.

**Gefahren (PR):**
- *Grenzverwässerung:* Wenn die ADR „Dateien später natürlich einbezieht",
  ist sie wertlos. Die ADR muss C-2 aktiv ausschließen, bis eine eigene ADR
  0013 es beschließt.
- *Privacy-Garantie-Verschiebung im Stillen:* Stufe C-1 hält geparste
  Dokumente im Speicher — wenn das nicht in Schritt 0 dokumentiert wird,
  passiert es in C-1 ohne Offenlegung.

**Validierung/Gate:** ADR akzeptiert; Claim-Matrix hat GEPLANT-Zeilen mit
Link auf ADR 0012. **Aufwand:** 1–2 Tage.

---

# Stufe A — Excel/TSV: zellweise Firmendaten-Erkennung beim Einfügen

*Niedrigstes Risiko, höchster Enterprise-Wert. Erster Implementierungs-Step.*

## Schritt A1 — Clipboard-Realitäts-Spike (Content-Type-Vermessung)

**Ziel:** Wissen, was wirklich im Clipboard liegt, wenn Nutzer aus
Excel/Google Sheets/LibreOffice/Numbers kopieren — bevor irgendein Parser
gebaut wird.

**Umfang:** Kleiner Diagnose-Switch (Dev-only), der
`text/plain` + `text/html` des Paste-Events in anonymisierte Fixtures
schreibt; keine Produktänderung.

**Herausforderungen:** Excel-HTML trägt MSO-Styles und Conditional
Comments; Google Sheets liefert anderes HTML; Numbers (macOS) wieder anderes;
lokalisierte Dezimaltrenner; verbundene Zellen (`rowspan`/`colspan`);
leere Zellen.

**Gefahren (PR):**
- *Nicht-repräsentative Fixtures = false confidence:* Wer nur mit
  Excel-desktop-HTML testet, schafft einen Parser, der in Pilotten bei
  Sheets-Kopien bricht — dann verliert der Feature-Claim sofort.
- *Fixture mit echten Firmendaten:* Fixtures müssen synthetisch sein; ein
  „schnelles echtes Beispiel" aus dem Büro würde Firmendaten ins Repo
  bringen. Disziplin: Generator, keine Screenshots echter Tabellen.

**Validierung/Gate:** Fixture-Set (synthetisch) für ≥ 4 Quellsysteme
committet; Gegenprobe: jede Fixture erzeugt erwartbare Zellmatrix.
**Aufwand:** 2–3 Tage.

## Schritt A2 — Tabellen-Parser im Content-Script (DOMParser, keine neue Dependency)

**Ziel:** `paste-interceptor.ts::processPaste` erkennt `text/html` mit
`<table>`-Struktur und baut daraus eine zelladressierte Repräsentation
(`{row, col, text}`), mit deterministischem Fallback auf den bestehenden
Fließtext-Pfad.

**Umfang:** `src/content/paste-interceptor.ts`; neuer Parser-Modul im
Content-Script; Caps für Zeilen-/Zellen-/Zeichenlimit (an bestehende
Pattern-Caps angelehnt).

**Herausforderungen:** Verschachtelte Tabellen; `rowspan/colspan`;
pathologisches HTML (sehr breite/lange Tabellen); Reihenfolge der Zellen im
DOM entspricht nicht der visuellen Reihenfolge.

**Gefahren (PR):**
- *Pfadologische Performance:* Eine 10.000-Zellen-Tabelle darf den
  Main-Thread nicht blockieren. Caps müssen im Parser sitzen, nicht erst im
  Matcher.
- *Stiller Fallback ohne Kennzeichnung:* Wenn die Tabelle die Caps reißt und
  still auf Fließtext fällt, verändert sich die Detektionsqualität ohne
  Signal. Entscheidungspflicht in der ADR-Umsetzung: Fallback nur mit
  sichtbarer Kennzeichnung im Overlay („Tabelle zu groß — Fließtext-Modus").
- *Neue Dependency-Lock:* kein HTML-Parser-Paket. `DOMParser` gehört zur
  Plattform; jede externe Parser-Lib wäre Bundle- und Supply-Chain-Risiko
  ohne Not.

**Validierung/Gate:** Unit-Tests mit A1-Fixtures; Cap-Tests (Grenzwerte,
Abschneideverhalten); Fallback-Verhalten testabgedeckt.
**Aufwand:** 3–4 Tage.

## Schritt A3 — WASM-API `detect_company_cells` (zellweiser Matcher-Lauf)

**Ziel:** Rust-Matcher bekommt eine Funktion, die `Vec<String>` von Zellen
mit derselben RE2-Engine, denselben Caps und dem Company-Rule-Budget
abarbeitet — plus ein globales Zeitbudget über alle Zellen hinweg.

**Umfang:** `crate/src/regex_recognizers.rs`, `wasm-bridge.ts`,
wire-Typen für Zell-Ergebnisse (Zelladresse + Found-Span, keine neuen
kanonischen Audit-Felder).

**Herausforderungen:** `context`-Keywords gelten pro Zeile, nicht im
Fließtext; kompilierte Muster müssen über Zellen wiederverwendet werden
(Compile-Cache), sonst explodiert die Latenz.

**Gefahren (PR):**
- *Budget-Multiplikation:* 50 ms pro Zelle × 5.000 Zellen = 250 Sekunden.
  Es braucht ein **globales Budget mit ehrlichem Partial-Scan-Flag**, sonst
  entsteht entweder Endloslatenz oder ein heimlicher Qualitätsverlust.
- *API-Flächen-Creep im Wire-Format:* Wer hier „nebenbei" neue Felder ins
  Audit-Event legt, bricht die **eingefrorene kanonische Event-Form** und
  damit die Hash-Ketten-Verifikation bereits ausgelieferter Endpunkte.
  Zelladresse gehört in die UI-Repräsentation, nicht ins Event.
- *False-Positive-Senkung wird als Ergebnis verkauft:* Zellgenauigkeit
  reduziert Grenzüberschreitungs-Treffer — aber sie eliminiert keine
  inhärenten False Positives der Muster. Kommunikation hält das auseinander
  (Marketing-Matrix #10).

**Validierung/Gate:** Rust-Tests + Jest-Integration über die Bridge;
Latenztest mit großer synthetischer Tabelle; kein neues kanonisches
Audit-Feld (Check gegen `audit/types.ts`). **Aufwand:** 4–5 Tage.

## Schritt A4 — Overlay-Tabellenansicht (zellweise Freigabe/Sperrung)

**Ziel:** Review-Overlay rendert die Tabelle als Matrix; pro Zelle
Annehmen/Ablehnen analog zu Span-Aktionen; Severity-Lock greift pro Zelle
(high = nicht abwählbar, nicht retypbar, nicht dismissbar).

**Umfang:** `overlay-model.ts` (Tabellen-Render-Modus, reine Logik
testbar), `EntityRow.svelte`/Tabellen-Row-Komponente; a11y-Semantik
(`role`/Tastatur-Navigation analog zum bestehenden Overlay).

**Herausforderungen:** Große Tabellen müssen scrollbar, nicht unbenutzbar
sein; Lock-Mechanik existiert pro Span und muss pro Zelle identisch
vererbt werden; Fokus-Reihenfolge für Tastaturnutzer.

**Gefahren (PR):**
- *UI-Komplexitäts-Explosion:* Die größte reale Gefahr von A4. Rettung ist
  Disziplin: die Zelle verhält sich exakt wie ein Span-Objekt (dieselben
  drei Aktionen, derselbe Lock-Satz) — jedes zusätzliche Tabellen-Feature
  (Sortieren, Bearbeiten, Zusammenführen) gehört nicht herein.
- *A11y-Regressionsrisiko:* Ein Tabellen-Overlay ohne Tastaturpfad ist für
  Enterprise-Beschaffungen (und die eigenen Docs-Guards) ein Abbruchpunkt.
- *Falsche Span-zu-Zell-Zuordnung* bei gemergten Zellen — Map fehlt →
  Nutzer sperrt die falsche Zelle und das Vertrauen in jede weiteren
  Empfehlung sinkt.

**Validierung/Gate:** `overlay-model.test.ts` deckt Lock/Retype/Dismiss pro
Zelle ab; manuelle Tastatur-Smoke-Prüfung; Jest-Gates grün.
**Aufwand:** 4–5 Tage.

## Schritt A5 — Redaktion pro Zelle und Round-Trip

**Ziel:** Abgelehnte/ersetzte Zellen fließen als Placeholder in die
Ausgabe; Struktur (Zeilenzahl, Spaltenzahl) bleibt erhalten; Ausgabeformat
TSV (primär), Markdown-Tabelle optional.

**Umfang:** Overlay-Submit-Pfad; Redaktionsergebnis-Erzeugung; Tests für
Round-Trip.

**Herausforderungen:** Zellinhalte können selbst Tab/Newline enthalten;
Locales beeinflussen Zahlenformate; leere Zellen müssen leer bleiben.

**Gefahren (PR):**
- ***Datenintegritäts-Gefahr Nr. 1 der Stufe A:*** Ein Zellinhalt mit
  eingebettetem Tab/Newline bricht das TSV-Format und **verschmilzt Zellen
  beim Einfügen unbemerkt** — aus zwei Zellen wird eine, und eine redigierte
  Zelle kann daneben landen. Folgen sind falsch-positive UND
  falsch-negative weitere Verarbeitung. Ohne Escaping-Strategie
  (Quoting-Analogie zu CSV) ist das Feature nicht auslieferbar; das ist
  keine Randbedingung, sondern ein Release-Blocker.
- *Formatumwandlung als Qualitätsverlust:* Wenn Markdown-Ausgabe die
  TSV-Fähigkeit des Zielsystem (Chat) überfordert oder umgekehrt, darf
  nicht heimlich konvertiert werden — Zielformat bleibt Nutzerauswahl mit
  sichtbarem Label.

**Validierung/Gate:** Round-Trip-Tests: Original-Clipboard → Overlay →
redigierte Ausgabe → Zellmatrix wieder identisch (abgesehen von
Placeholder-Zellen); Spezialfälle Tab/Newline-in-Zelle, leere Zellen,
Merge-Zellen. **Aufwand:** 3–4 Tage.

## Schritt A6 — Guards, Pack-Checker, End-to-End-Tests

**Ziel:** Die neue Qualität (zellgenau) ist durch Gates geschützt, nicht nur
implementiert.

**Umfang:** `scripts/checks/check-company-packs.js` (Beispiel-Gate prüft
Zellkontext-Regeln), `bad-examples.json` um Zellgrenzen-Überschreitung
erweitern; Playwright-Smoke mit synthetischem Clipboard-HTML;
Coverage-Gates.

**Herausforderungen:** Das Beispiel-Gate muss semantisch prüfen, dass eine
Regel, die über Zellgrenzen matcht, als schlechte Regel failt — sonst
entsteht wieder Fließtext-Semantik in Tabellen-Kleidung.

**Gefahren (PR):**
- *Fixture-Drift:* CI grün, Realität kaputt — der klassische Modus: Fixtures
  aus A1 altern (neue Sheets-Version), niemand bemerkt es, weil der
  Guard nur die Fixtures gegen sich selbst testet. Gegenmittel: Fixtures
  haben Herkunft/Version-Header und ein manuelles Auffrischungs-Interval.
- *Test-Lücke beim Fallback:* Wenn der Fließtext-Fallback ungetestet
  bleibt, ist er der-default-Pfad in der Produktion.

**Validierung/Gate:** `check-company-packs` failt auf der neuen
bad-example; Playwright-Smoke mit vier Quellsystem-Fixtures grün;
Coverage-Gates erfüllt. **Aufwand:** 2–3 Tage.

## Schritt A7 — Dokumentation, Claims, Versionierung (Release-Stufe A)

**Ziel:** Ehrliche Claim-Zeile, ehrlicher Name, ehrliche Version.

**Umfang:** `claim-matrix.md` (Zeile „zellweise Tabellen-Erkennung" → OK mit
Belegen); README; Store-Listing-Wording (Marketing-Matrix Abschnitt 6:
„cell-wise detection for pasted tables", **nicht** „Dokumenten-Scan");
CHANGELOG-Promotion; Version 0.7.0; `minExtensionVersion`-Anhebung nur,
wenn Packs Zellkontext deklarieren (Standard: keine Schema-Änderung nötig,
Regeln laufen unverändert pro Zelle).

**Herausforderungen:** Der Name ist enger als der Feature-Umfang fühlt —
genau das ist der Schutz gegen Überzeichnung.

**Gefahren (PR):**
- *Claim-Erosion im letzten Schritt:* Nach 3 Wochen Bau liegt „Excel-Schutz"
  näher als „zellweise Tabellen-Erkennung beim Einfügen". Diese eine
  Formulierung entscheidet, ob die Marketing-Matrix hält.
- *Versionsdruck:* Der Feature-Merge darf nicht ohne die Release-Lane
  (Smoke, Public-Push-Ordnung) als „fertig" deklariert werden — sonst
  entsteht eine zweite, stillere Doku-Abweichung.

**Validierung/Gate:** `merge-gate.sh` grün; `check-docs.js` grün;
Store-Text gegen Wortliste Abschnitt 4 der Marketing-Matrix geprüft;
`version:check --require-tag` nach Release. **Aufwand:** 2 Tage.
**Stufe-A-Gesamt: 2–3 Wochen.**

**Definition of Done Stufe A:** Fixture-Set 4 Quellsysteme · Parser mit
Caps + sichtbarem Fallback · globales Matcher-Budget · Tabellen-Overlay mit
Lock und Tastaturpfad · Round-Trip-Tests inkl. Tab/Newline-in-Zelle ·
Pack-Checker-Gate · Claim-Zeile OK · Version 0.7.0 released.

---

# Stufe B — Word/HTML: struktur-bewusster Paste-Review

*Startet erst nach abgeschlossener Stufe A. Mittleres Risiko.*

## Schritt B1 — Word-HTML-Korpus aufbauen

**Ziel:** Synthetischer Korpus-Generator für Word-365-Desktop, Word-Web,
Word-mac, LibreOffice-Export — mit den_diffizilen Fragmenten_: Kommentare,
Textfelder, Kopf-/Fußzeilen, Änderungsverfolgung, Fussnoten.

**Umfang:** Testfixtures + Generator-Skript; keine Produktänderung.

**Herausforderungen:** MSO-Conditional-Comments sind versionsabhängig;
`text/html`-Umfang variiert stark je Copy-Weg (ganzes Dokument vs.
Selektion).

**Gefahren (PR):**
- *Korpus aus echten Dokumenten* = gleiche Firmen­daten-Gefahr wie A1 —
  Generator statt Beispieldateien, ausnahmslos.
- *Korpus deckt nur die aktuelle Office-Version ab* → Produkt bricht bei
  Altversionen, die in Enterprises Jahre nachleben. Generator muss
  Versionsschalter haben.

**Validierung/Gate:** Korpus mit ≥ 4 Varianten × ≥ 8 Fragment-Typen;
jedes Fixture hat erwartete Extraktionsliste. **Aufwand:** 2–3 Tage.

## Schritt B2 — Block-Extraktion und blockweise Detektion

**Ziel:** Der Interceptor verarbeitet strukturierte Blöcke (Absätze,
Tabellen, Textfelder) aus dem Paste-HTML statt nur `text/plain`; jeder Block
läuft mit Zeilenkontext durch den Matcher.

**Umfang:** Parser-Erweiterung neben A2-Tabellenpfad; Block-Adapter an
`detect_company_cells`/Block-Pendant; Quellen-Label (Absatz/Tabelle/
Textfeld) fürs Overlay.

**Herausforderungen:** „Versteckte" Fragmente (Kommentare,
Änderungsverfolgung) reisen im HTML mit, obwohl der Nutzer sie nicht im
sichtbaren Selection-Text erwartete.

**Gefahren (PR):**
- *Verstecktes übersehen = Datenschutz-Lücke verpasst:* Genau die
  versteckten Fragmente sind der Mehrwert von B („Word-Dokumente tragen
  Daten in Textfeldern, die `text/plain` nicht abbildet"). Wer sie
  wegfiltert „weil sie sowieso nerven", baut B umsonst.
- *Over-Flagging-Erosion:* Wenn ALLE Kommentare immer als Funde brandmarkt
  werden, lernen Nutzer, das Overlay wegklicken. Detektion bleibt
  regelgetrieben: nur Company-Rule-Treffer in versteckten Fragmenten
  werden markiert — der Block ist dann als Quelle gelabelt.

**Validierung/Gate:** B1-Korpus-Fixtures → erwartete Blockmatrix; Matcher
mit Zeilenkontext getestet. **Aufwand:** 4–5 Tage.

## Schritt B3 — Overlay-Block-Ansicht mit Sanitization

**Ziel:** Blöcke erscheinen im Overlay mit Quellen-Label; Redaktion pro
Block mit Strukturerhalt im Output.

**Umfang:** Overlay-Modus (analog A4, blockweise); Output-Pfad.

**Herausforderungen:** Die Usability-Hürde: Nutzer verstehen „Kommentar aus
Word" als Quelle schneller, wenn das Label explizit ist.

**Gefahren (PR):**
- ***Sicherheitskritischster Schritt der Stufe B:*** Das Overlay darf
  **niemals** fremdes Paste-HTML als HTML rendern (`innerHTML` von
  Webseiten-/Word-Inhalt = XSS-Fläche im privilegierten Extension-Kontext).
  Rendering ausschließlich als Text mit Struktur-Labels; jede
  „sieht schöner aus mit echtem HTML"-Idee ist ein Sicherheits-Fund gegen
  uns selbst. Der SAST-Gate (Semgrep) soll dies fangen — prüfen.
- *Struktur-Fake im Output:* Der Output redigiert Blöcke und behauptet
  Strukturtreue („wie Word") — er ist aber Markdown/Text. Die
  Nicht-Fähigkeit (kein Word-Datei-Roundtrip) gehört ins UI-Label.

**Validierung/Gate:** Semgrep-SAST grün inkl. `innerHTML`-Pattern-Prüfung;
Overlay-Tests für Lock pro Block; keine HTML-Render-Pfade im
Extension-privilegierten Kontext. **Aufwand:** 4–5 Tage.

## Schritt B4/B5 — Guards/Tests + Docs/Claims/Version

Analog A6/A7: Playwright-Smoke pro Word-Variante, Pack-Checker für
Blockkontext-Beispiele, Claim-Zeile „struktur-bewusster Word-Review;
versteckte Fragmente werden vor dem Einfügen sichtbar", Version 0.8.0.
**Gefahr (PR):** das Wort „Word-Schutz" — es klingt nach Datei-Schutz und
verstößt gegen die Leitlinie; ehrlich ist „Word-Paste-Review".
**Stufe-B-Gesamt: 2–4 Wochen.**

---

# Stufe C-1 — PDF-Pre-Scan (optionale Zusatzaktion)

*Nur bei dokumentierter Tenant-Nachfrage starten. Der Plan wird hier enger,
weil das Risiko steigt.*

## Schritt C1.1 — pdf.js-Spike (Bundle, CSP, Offscreen)

**Ziel:** Messbare Antworten vor jeder Verpflichtung: Bundle-Zuwachs, CSP-
Kompatibilität (`wasm-unsafe-eval`), Offscreen-Document-Verhalten,
Speicherbedarf, pdf.js-Versions-Pinning.

**Umfang:** Spike-Branch, Ergebnisse in die ADR-0012-Erweiterung oder eine
C-1-eigene ADR-Notiz.

**Gefahren (PR):**
- *Bundle-Regression:* Das Extension-ZIP ist heute schlank; pdf.js
  (Worker + Fonts) kann die Store-Größe und Ladezeit erheblich treiben.
  Spike-Kriterium: akzeptierter Obergrenzen-Wert, sonst C-1 stoppen.
- *CSP-Aufweichung:* Jede neue erlaubte Quelle im CSP des Extensions ist
  eine dauerhafte Angriffsflächen-Entscheidung — kein „provisorisch erlaubt".
- *Supply-Chain:* pdf.js muss gepinnt + Integritätsgesichert; die
  bestehende Sigstore/SBOM-Pipeline muss das neue Dependency abbilden.

**Validierung/Gate:** Messwerte dokumentiert; Go/No-Go-Entscheidung des
Eigentümers. **Aufwand:** 3–4 Tage.

## Schritt C1.2 — Textextraktion mit Ehrlichkeits-Anzeige

**Ziel:** pdf.js extrahiert Textseiten; Extraktionsqualität wird im
Ergebnis-UI sichtbar („Textebene erkannt: 38/42 Seiten").

**Gefahren (PR):**
- ***Stille False Assurance:*** Gescannte PDFs haben keine Textebene —
  ein Pre-Scan, der „0 Funde" meldet, erzeugt gefährliche Scheinsicherheit.
  Pflicht: „keine Textebene"-Kennzeichnung, damit nie „geprüft, nichts
  gefunden" mit „geprüft, unlesbar" verwechselt wird.
- *Extraktionsartefakte → False Matches:* Ligaturen, mehrspaltige Layouts,
  Positionsverschiebungen produzieren Artefakt-Strings, die Muster
  streifen können. Golden-Tests mit schwierigen Beispiel-PDFs (synthetisch)
  sind Release-Blocker, nicht Nice-to-have.

**Validierung/Gate:** Korpus mit Text-, Misch- und Scan-PDFs; Kennzeichnung
getestet. **Aufwand:** 1 Woche.

## Schritt C1.3 — Separate Aktion (Dateiauswahl, kein Upload-Interceptor)

**Ziel:** Explizite Nutzeraktion „PDF vor dem Upload prüfen": Datei
auswählen → Scans → Fundliste mit Warnung. **Kein** automatischer Griff in
`input[type=file]` der Chat-Seiten, kein Drag-and-Drop-Hook — das ist C-2.

**Gefahren (PR):**
- *Erwartungs-Gap:* Nutzer werden erwarten, die PDF werde redigiert.
  UI-Pflicht: die Nicht-Fähigkeit („Prüfung ohne Änderung der Datei") im
  selben Dialog wie die Fähigkeit.
- *Scope-Creep-Schmuggelpfad:* Der Schritt ist die verführerischste Stelle,
  „schon mal" ein Drop-Event zu hooken. Jede Zeile in Richtung C-2 gehört
  in die entschiedene ADR 0013, sonst verletzt sie ADR 0012.

**Validierung/Gate:** UI-Fluss getestet; keine neue Host-Permission; keine
Veränderung der File-Inputs der Seiten. **Aufwand:** 3–4 Tage.

## Schritt C1.4 — Speicher-Handling und Privacy-Garantie-Erweiterung

**Ziel:** Geparste Dokumente leben nur im Offscreen-Document/Worker und
werden verworfen; Größe-Cap mit ehrlicher Ablehnung („Datei zu groß für den
lokalen Pre-Scan").

**Gefahren (PR):**
- *Privacy-Garantie-Verschiebung:* „Das Extension hält geparste Dokumente
  im Speicher" ist eine echte Erweiterung der dokumentierten Garantie
  (ADR 0012 Folgepflicht). Ohne Dokumentation wird aus einer kleinen
  Ergänzung ein Glaubwürdigkeitsbruch, wenn ein Kunde es per Memory-Dump
  vorführt.
- *Service-Worker-OOM:* Große PDFs können den MV3-Worker killen. Das ist ein
  Verfügbarkeits-Gefahr mit DataLoss-Variante (Scan abgebrochen = Nutzer
  geht ohne Warnung hochladen). Cap + klare Abbruch-Meldung sind Pflicht.

**Validierung/Gate:** Speicher-Test mit Grenzwert-PDFs; Doku-Abschnitt
geprüft (`check-docs.js`-Link-Gate). **Aufwand:** 3–4 Tage.

## Schritt C1.5/C1.6 — Tests + Docs/Claims/Version

Golden-Tests gegen gepinnte pdf.js-Version; Claim-Zeile „PDF-Pre-Scan:
Warnt vor Firmendaten im extrahierbaren Text; keine Redaktion; keine
Aussage über seitenweise Bildinhalte". Version 0.9.0 (oder eigenes
Feature-Release).
**Stufe-C-1-Gesamt: 4–6 Wochen.**

---

# Stufe C-2 — Datei-Interceptor (Produkt-Pivot, bewusst letzte Position)

**Status:** KEIN Entwicklungsplan in diesem Dokument — nur die
Beschreibung der Entscheidung. C-2 ist ein anderes Produkt mit anderem
Privacy-Modell (Dokumenten-Gateway): eigene ADR 0013, eigenes
Berechtigungs-Review (breite Host-Permissions für Upload-Interception),
eigene Store-Listing-Änderung, eigene UI-Form (Dokumenten-Viewer),
Redaktion binärer Formate (PDF-Neuschreibung ist ein eigenes Großprojekt),
Aufwand ab 2–3 Monate. **Startbedingung:** Eigentümer-Votum plus mindestens
ein Pilot-Tenant mit bezahltem Bedarf. Solange das fehlt, ist jeder
C-2-Commit ein Verstoß gegen ADR 0012.

---

# Querschnitts-Gefahren (ranked, über alle Stufen)

| # | Gefahr | Stufe | Warum ernst | Gegenmittel im Plan |
|---|---|---|---|---|
| 1 | Scope-Creep (C-2 als „Erweiterung") | alle | zerstört Produkt-Identität und Privacy-Modell | ADR 0012-Grenze; Schritt-Gates; eine Stufe = ein PR |
| 2 | TSV-Escaping-Datenintegrität | A5 | Zellen verschmelzen unbemerkt; redigierte Inhalte landen in Nachbarzellen | Quoting-Analogie; Round-Trip-Tests als Release-Blocker |
| 3 | Overlay-XSS über fremdes HTML | B3 | Angriffsfläche im privilegierten Extension-Kontext | Text-only-Rendering; Semgrep-Gate; keine Ausnahme |
| 4 | Stille False Assurance (Scan-PDFs) | C1.2 | „0 Funde" bei unlesbarem Inhalt | Kennzeichnung „keine Textebene" als Pflichtfeature |
| 5 | Budget-Multiplikation im Matcher | A3 | Sekunden-Latenz oder heimliche Qualitätsminderung | globales Zeitbudget + Partial-Scan-Flag |
| 6 | Fixture-Drift | A1/A6/B1/B4 | CI grün, Realität kaputt | Versionsheader in Fixtures; Auffrischungs-Intervall |
| 7 | Claim-Erosion beim Release | A7/B5/C1.6 | Marketing überholt Produkt | Marketing-Matrix Abschnitt 6; `check-docs.js`-Wortliste |
| 8 | Audit-Event-Erweiterung „nebenbei" | A3 | bricht Hash-Ketten-Verifikation ausgelieferter Endpunkte | kanonisches Event-Form bleibt eingefroren; Review-Checkliste |

# Zeitplan-Gesamtübersicht

| Phase | Inhalt | Aufwand | Vorbedingung |
|---|---|---|---|
| Schritt 0 | ADR 0012 + Claim-Vorab-Zeilen | 1–2 Tage | — |
| Stufe A (A1–A7) | zellweise Tabellen-Erkennung | 2–3 Wochen | Schritt 0 |
| Release 0.7.0 | Smoke-Lane + Store-Update (Marketing §6) | Anwender-Lane | A7 |
| Stufe B (B1–B5) | struktur-bewusster Word-Review | 2–4 Wochen | 0.7.0 abgeschlossen |
| Release 0.8.0 | analog | Anwender-Lane | B5 |
| Stufe C-1 (C1.1–C1.6) | PDF-Pre-Scan | 4–6 Wochen | **Tenant-Nachfrage** + Spike-Go |
| Release 0.9.0 | analog | Anwender-Lane | C1.6 |
| Stufe C-2 | Dokumenten-Gateway | ab 2–3 Monate | **Eigentümer-Votum + ADR 0013 + Pilot-Bedarf** |

# „KI"-Erweiterung — bewertet, ausdrücklich nicht Teil dieses Plans

Falls LLM-basierte Klassifikation von Dokumentinhalten gewünscht wird: Sie
darf nur on-device laufen, sonst zerstört sie den Kern-Claim (kein Egress);
Modellgröße/Latenz kollidieren mit dem WASM-Budget; Erklärbarkeit des
Overlays („warum ist das ein Treffer?") verlangt Determinismus. Rechtliche
Einordnung wäre mit dem DPO zu klären (#23 läuft). **Empfehlung des
Principal Reviewers:** in diesem Release-Zyklus nicht planen; stattdessen
die Technik ehrlich benennen (RE2 + NER, lokal) — das ist stärker als jedes
KI-Label, das man nicht einhalten kann.

# Nicht geprüft

- pdf.js-CSP/Bundle im Detail (C1.1-Spike ist der Prüfschritt, nicht dieser Plan)
- echte Word-HTML-Varianten jenseits des Korpus-Generators
- ob alle Ziel-Chats redigierte TSV/Markdown-Tabellen sinnvoll annehmen
- Firefox-Satzungen in Enterprises (bleiben außerhalb, s. Claim #14)
