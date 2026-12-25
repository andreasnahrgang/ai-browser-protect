<!-- doc-face: internal -->
# CTO-Entscheidungsvorlage: Datei-Eigentum Paste-Kette und ADR-Nummern

| Feld | Wert |
|---|---|
| Datum | 2026-12-14 |
| Entscheider | CTO |
| Status | **Offen** — zwei Entscheidungen |
| Betrifft | S1 Stufe A (strukturierte Inhalte), S2 Typing/Pre-Send-Gate, S3 SIEM-mTLS, S4 Verwaltungskonsole, S9 Kanal-Sequenzierung, Shared-Core |
| Quellen | `docs/management/master-weiterentwicklungsplan.md` §3/§4/§5/§9 · `docs/adr/` · `docs/status/claim-matrix.md` · `src/content/paste-interceptor.ts` · `src/content/content-script.ts` |

**Annahme:** „Merge" bedeutet den Squash-Merge nach `main` über das Merge-Gate; erforderliche Reviews gibt es im Free Plan nicht (`docs/adr/0011-merge-discipline.md:28`–`:31`, `:48`). Eigentum ist deshalb eine verbindliche Verfahrensregel, keine technisch erzwungene Sperre.

## Kontext

- Der Masterplan legt W1′ auf **Stufe-A-Rest (S1) parallel zum S2-Rest (Typing)** (nicht mehr die ganze Stufe A). Die Ein-Stream-Regel verbietet nur parallele Neukanal-Streams, keine parallelen In-Product-Stränge (`docs/management/master-weiterentwicklungsplan.md:34`, `:40`).
- Beide Stränge treffen dieselbe Paste-/Overlay-Kette: `PasteInterceptor` und `processPaste` in `src/content/paste-interceptor.ts:95`/`:305`, die Verdrahtung in `src/content/content-script.ts:12`/`:622`, das Overlay über `src/content/review-overlay-controller.ts:50`.
- S1 ist erste Priorität und nennt `paste-interceptor.ts::processPaste` als Touchpoint (`master-weiterentwicklungsplan.md:46`, `:58`); S2 braucht Composer-Beobachtung und Pre-Send-Gate (`:83`–`:96`). Das Typing-Modell ist noch eine offene Eigentümer-Entscheidung (`:141`).
- ADR-Nummern: `docs/adr/` enthält 0001–0024; **ADR 0012 existiert und ist angenommen (2026-12-14, Structured Paste Detection)**; höchste vergebene Nummer ist 0024. Der Masterplan referenziert 0012 als Structured-Paste-ADR (`:34`, `:44`). Drei Lanes wollten 0020.
- Ohne Entscheidung: konkurrierende Edits an drei gemeinsam genutzten Dateien, doppelte Composer-Logik und nachträgliches Umnummerieren von ADRs.

## Entscheidung 1: Datei-Eigentum an der Paste-/Overlay-Kette

**Eigentum heißt Schreibrecht:** Der Eigentümer ist einziger Autor der genannten Dateien; alle anderen Lanes lesen nur und reichen Änderungswünsche als Review-Kommentar ein.

| Option | Vorteile | Nachteile |
|---|---|---|
| **A) Kein Eigentum (Status quo)** | Keine Koordination nötig | Laufende Merge-Konflikte in `paste-interceptor.ts`, `content-script.ts` und Overlay; zwei Implementierungen der Composer-Erkennung; Tests einer Lane brechen die andere |
| **B) S1 besitzt die Kette bis zum Stufe-A-Merge; S2 startet nur mit neuen Modulen (Empfehlung)** | S1 (erste Priorität) bleibt unbehindert; S2 liefert parallel testbare Bausteine; klarer Übergabepunkt; keine Konflikte | S2 kann die Verdrahtung erst nach der Übergabe abschließen; der S1-Termin wird zum kritischen Pfad für S2 |
| **C) S2 zuerst, S1 wartet** | Pre-Send-Gate (der eigentliche Sicherheitsgewinn) früher | Verzögert Stufe A und Release 0.7.0; widerspricht der Priorisierung des Masterplans (`:46`); nicht empfohlen |
| **D) Vorab-Refactor: Composer-Erkennung gemeinsam auslagern, dann getrennt** | Sauberste Langfriststruktur | Refactor vor Feature; mehr Risiko und Zeit vor dem ersten Nutzen; erst nach der Übergabe sinnvoll |

**Empfehlung: Option B.** Verbindliche Regeln:

1. **S1 besitzt bis zum Stufe-A-Merge:** `src/content/paste-interceptor.ts`, `src/content/paste-flow.ts`, `src/content/content-script.ts`, `src/content/review-overlay-controller.ts`, `src/ui/overlay/**`. S2 liest nur.
2. **S2 legt ab Start ausschließlich an:** `src/content/composer-observer.ts`, `src/content/send-gate.ts` (neue Dateien plus Tests), das Settings-Skelett (Typen/Defaults, ohne Verdrahtung im Content-Script), `docs/adr/0020-typing-review.md` und den Truth-Pass/Claim-Matrix-Abgleich.
3. **Kein gemeinsamer Registrierungspunkt vor der Übergabe:** S2-Module werden mit Unit-Tests standalone grün gehalten. Eine Verdrahtung in `content-script.ts` erfolgt erst nach der Übergabe; eine Ausnahme (eine Zeile) nur mit schriftlicher Zustimmung von S1 und CTO.
4. **Übergabe nach S1-Merge:** Marker ist der Squash-Merge von S1 nach `main`. Danach gehen die fünf Pfade aus Regel 1 an S2; S1 liest nur noch. Ein separater Übergabe-PR dokumentiert den Wechsel, ohne Code zu ändern.
5. **Keine Duplikation:** Composer-Erkennung, Paste-Handling und Overlay-Flows werden nicht doppelt implementiert. Was S2 vor der Übergabe braucht, wird als Abhängigkeit dokumentiert, nicht kopiert.

## Entscheidung 2: ADR-Nummernvergabe

Ausgangslage: `docs/adr/` (Verzeichnisstand: 0012 existiert und ist angenommen 2026-12-14, höchste Nummer 0024); drei Lanes wollen 0020.

| Option | Vorteile | Nachteile |
|---|---|---|
| **A) Vergabe nach Merge-Reihenfolge (Status quo)** | Keine Pflege einer Tabelle | Kollisionen bei drei Lanes; Umnummerieren samt allen Referenzen; 0012 bleibt dauerhaft Lücke; Reviewer prüfen Nummern blind |
| **B) Feste Reservierungstabelle (Empfehlung)** | ADRs aller Lanes stabil referenzierbar; parallel schreibbar; 0012 wird geschlossen statt Lücke | Reservierungen können verfallen, wenn eine Lane nicht startet; Nummern folgen nicht dem Entscheidungsdatum |
| **C) Keine Nummern bis Accepted, Dateien nur nach Slug** | Keine Kollision | Bricht bestehende Referenzen (u. a. `master-weiterentwicklungsplan.md:34`, `:44`) und die nummerierte ADR-Kette 0001–0019 |

**Empfehlung: Option B.** Reservierung:

| Nummer | Thema | Lane |
|---|---|---|
| 0012 | Structured paste (Stufe A/B; C-2 ausdrücklich abgegrenzt) | S1 |
| 0020 | Typing Review (kein Keylogging, Pre-Send-Gate) | S2 |
| 0021 | SIEM-mTLS | S3 |
| 0022 | Verwaltungskonsole | S4 |
| 0023 | S9-Kanal-Sequenzierung | S9 |
| 0024 | Shared-Core-Paketierung | Plattform/Core |

Regeln:

1. Die Reservierung gilt ab Unterschrift dieser Vorlage; die Nummer wird beim Anlegen des ADR-Stubs im PR verwendet (`docs/adr/NNNN-slug.md`).
2. Eine reservierte Nummer wird **nicht neu vergeben**; bei Abbruch bleibt sie verworfen statt recycelt.
3. **0012 = Structured paste** ist verbindlich, weil der Masterplan diese Referenz bereits führt (`:34`, `:44`) und die Lücke sonst bestehen bleibt.
4. **0020 = Typing Review**, nicht SIEM-mTLS. Ein Vorziehen von S3 ändert die Nummer nicht.
5. Nächste freie Nummer nach 0024 ist 0025; Vergabe nur durch den CTO.
6. Die Annahme-Reihenfolge der ADRs ist unabhängig von der Nummer.

## Konsequenzen

- W1 kann wie im Masterplan vorgesehen parallel starten (`:34`), ohne dass zwei Lanes dieselben Dateien schreiben.
- S2 liefert in W1 bereits lauffähige, getestete Module, ADR und Settings-Grundlage; die sichtbare Produktwirkung kommt nach der Übergabe.
- ADR-Referenzen bleiben in allen Plänen stabil; 0012 ist geschlossen.
- Der Stufe-A-Merge ist das Gate für die S2-Verdrahtung; eine S1-Verzögerung wirkt direkt auf S2.
- Diese Vorlage ändert keinen Code und keine bestehenden Dokumente. Folgearbeiten: ADR-Stubs, optional `CODEOWNERS` als technische Durchsetzung, Claim-Matrix-Zeilen je ADR.

## Risiken

| Risiko | Wirkung | Mitigation |
|---|---|---|
| S1 verzögert sich | S2 bleibt an der Modulgrenze stehen | Wöchentlicher Status; bei mehr als zwei Wochen Verzug entscheidet der CTO über vorzeitige Übergabe oder eine Ein-Zeilen-Registrierung |
| S2 braucht Composer-Logik aus `paste-interceptor.ts` | Doppelte Implementierung | Als Abhängigkeit dokumentieren; nach Übergabe einmal extrahieren, nie kopieren |
| S2 braucht Overlay-Änderungen | Konflikt mit S1 | Preview in eigenem Modul; Overlay-Änderungen erst nach Übergabe |
| Reservierte ADR-Nummer verfällt | Nummernlücke | Status „verworfen" in der ADR-Datei; Nummer nicht recyceln |
| 0012 ist extern schon anders belegt | Falsche Referenz | Vor dem Stub alle 0012-Referenzen prüfen; bei Konflikt entscheidet der CTO, keine Umnummerierung veröffentlichter ADRs |

## Unterschrift

| Entscheidung | Empfehlung | Votum (ja/nein/abweichend) | Unterschrift |
|---|---|---|---|
| 1 Datei-Eigentum Paste-/Overlay-Kette | Option B | | |
| 2 ADR-Nummernvergabe | Option B | | |

Datum: ____________________

Entscheider (CTO): ____________________

Name / Ort: ____________________
