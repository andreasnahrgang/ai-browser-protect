<!-- doc-face: internal -->
# Typing Review: entprelltes Review vor dem Senden mit Pre-Send-Gate, ohne Keylogging

- **Status:** Angenommen
- **Datum:** 2026-12-14
- **Feature:** S2 Typing-Kern (Schritte 1.1–1.4, 1.8–1.10)
- **Ersetzt:** keines
- **Nummer:** 0020 (reserviert in `docs/plans/cto-decision-file-ownership-and-adr-numbers.md`)
- **Default:** off (`src/shared/constants.ts:126`); Code-Ort ergänzt 2026-12-22.

## Kontext

Privacy Guardrail schützt heute den Paste-Pfad: `PasteInterceptor` fängt `paste`, `drop` und `beforeinput` auf Window-Capture-Ebene ab (`src/content/paste-interceptor.ts:120-126`) und setzt Text bevorzugt in das gespeicherte Eingabeelement ein; findet sich kein Ziel, meldet er das über `onComposerLookup('none')` (`:487-499`). Getippte Inhalte sind bewusst nicht abgedeckt (Masterplan §2). S2 ist gestartet und ändert das Ziel: **Review-vor-Senden statt nur Paste-Schutz**. Der eigentliche Sicherheitsgewinn ist das Pre-Send-Gate (`docs/management/master-weiterentwicklungsplan.md:81`). Das Typing-Modell war eine offene Eigentümer-Entscheidung mit Empfehlung „entprellt + Pre-Send-Gate“ (`:145`); mit dem S2-Start ist sie freigegeben.

Die naheliegende Umsetzung wäre, Tastendrücke mitzuschreiben. Das ist mit dem Privacy-Modell unvereinbar: Erkennung läuft lokal, Audit ist inhaltsfrei, und eine Tastendruck-Historie wird weder für die Erkennung noch für das Gate gebraucht. Der bestehende `keydown`-Listener in `src/content/activity-reporter.ts:40` zeigt die harmlose Variante: Er registriert Aktivität, ohne den Keywert zu verwenden.

Erschwerend kommt die Audit-Kopplung hinzu: Jede abgeschlossene `DETECT_PII`-Anfrage wird bereits auditiert (`src/background/message-router.ts:203-209`). Eine Erkennung pro Tastendruck würde das Audit-Log mit Nutzungsrauschen fluten und die Hash-Chain teuer machen.

## Entscheidung

Typing Review wird als **entprellte Composer-Beobachtung plus Pre-Send-Gate** umgesetzt:

1. Beobachtet werden nur `input`, `beforeinput` und `composition*`; gespeichert wird ausschließlich der letzte Snapshot (Text + Hash) im Speicher.
2. Die Erkennung läuft 400–600 ms nach der letzten Eingabe, wird bei neuer Eingabe abgebrochen und überschreibt nie ein neueres Ergebnis mit einem älteren.
3. Das Gate fängt Enter ohne Shift, Send-Button und `submit` ab, entscheidet einmal und konsumiert ein Einmal-Token.
4. Unverifizierbare Situationen folgen der Matrix unten; blockiert wird nur, wenn der Modus es verlangt und der Composer beobachtbar ist.
5. Auditiert werden nur Gate-Entscheidungen, mit bestehenden Event-Typen und festen `reasonCode`-Werten.
6. Es gibt kein Keylogging, keine Speicherung in `chrome.storage` und keinen Audit-Eintrag für Tippinhalte.

### Erfassung: Snapshots statt Tastendruck-Historie

| Aspekt | Entscheidung |
|---|---|
| Listener | `input`, `beforeinput`, `compositionstart`, `compositionupdate`, `compositionend` (capture) |
| Gespeicherter Zustand | letzter Snapshot `{ text, hash, length, at }`, ersetzt bei jedem Event |
| Historie | keine; ältere Snapshots werden verworfen |
| Tastendrücke | kein `keydown`/`keyup` zur Inhaltserfassung; der bestehende Aktivitäts-`keydown` bleibt ohne Keywert (`activity-reporter.ts:40`) |
| Persistenz | nie `chrome.storage`, nie IndexedDB, nie Netz; nur Speicher, verworfen bei Navigation, Disable und Unload |
| Audit | nie Tippinhalte, nie Hashes; nur Gate-Entscheidungen (siehe unten) |

Der Hash dient zwei Zwecken: Er bindet das Einmal-Token an den geprüften Text und erkennt, ob zwischen Erkennung und Senden neu getippt wurde. Er verlässt den Speicher nicht.

### Entprellung und Latenzbudget

- Entprellung: 400–600 ms nach dem letzten `input`/`compositionend`, fester Default in diesem Fenster.
- Neue Eingabe bricht Timer und laufende Erkennung ab (`requestId`-Cancel wie im Paste-Pfad); ein älteres Ergebnis darf die Vorschau nicht überschreiben (Hash-Vergleich).
- Budget: lokale Erkennung im bestehenden 50-ms-Rahmen; Vorschau ≤ 650 ms p95 nach dem letzten Zeichen.
- Das Gate prüft beim Senden gegen den letzten Snapshot; weicht der Hash ab oder ist das Ergebnis zu alt, läuft vor der Entscheidung eine Erkennung. Überschreitet die Entscheidung 150 ms, greift die Fail-Matrix.

### Pre-Send-Gate

Abgefangen werden:

- `Enter` ohne `Shift` (mit `Shift` = Zeilenumbruch, kein Gate),
- Klick auf den Send-Button des Composers,
- `submit` des Composer-Formulars.

Das Muster ist das des Paste-Pfads: Capture-Listener, `preventDefault`, asynchron entscheiden, dann entweder freigeben oder blockieren. Beim Freigeben wird ein **Einmal-Token** erzeugt, gebunden an Composer, Text-Hash und Entscheidung. Der tatsächliche Sende-Pfad konsumiert es genau einmal:

- Enter und `submit` lösen beide aus → der zweite Pfad findet kein Token und sendet nicht erneut.
- Jede Textänderung verwirft das Token.
- Im Block-Modus gibt es **kein Auto-Replay**: Nach Override oder Textänderung muss der Nutzer erneut senden; das abgefangene Event wird nie automatisch erneut ausgelöst.
- Bevorzugt wird das geprüfte Eingabeelement; existiert kein Ziel mehr, wird nicht eingefügt und `onComposerLookup('none')` gemeldet (Muster `paste-interceptor.ts:487-499`).

### Fail-open/Fail-closed-Matrix

Unverifizierbar heißt: Der Composer ist bekannt, aber Text oder Erkennung sind nicht verfügbar, oder der Composer ist gar nicht auffindbar.

| Situation | `assistive` | `warn` | `block` |
|---|---|---|---|
| Composer nicht auffindbar | fail-open, kein Gate | fail-open, kein Gate | fail-open, sichtbarer Hinweis „nicht geschützt“ |
| Text lesbar, Erkennung erfolgreich | Vorschau | Bestätigung bei Treffern | Block bei Hochrisiko, Override mit Begründung |
| Erkennung fehlgeschlagen/Timeout | fail-open | fail-open + Warnung | fail-closed (Block), Override möglich |
| Text nicht lesbar (Shadow DOM, iframe) | fail-open | fail-open + Warnung | fail-closed (Block), Override möglich |
| Sende-Aktion nicht abfangbar | Hinweis | Hinweis | Hinweis, kein Claim |

- Ein unbekannter Composer wird nie blind blockiert; ohne Beobachtung gibt es nichts zu entscheiden. `block` zeigt das ehrlich an, statt Schutz zu behaupten.
- Ein erkannter, aber unverifizierbarer Composer ist in `block` fail-closed: blockieren mit Override-Flow (Begründung, auditiert) statt still durchlassen.
- Override ist immer möglich und immer auditiert; ohne Override bleibt der Send blockiert.

### Audit

- Auditiert werden nur Gate-Entscheidungen: Block, Override, Fail-open/Fail-closed-Fehler.
- Kein neuer Event-Typ: Die Union in `src/shared/audit/types.ts:12-29` bleibt geschlossen. Gate-Ereignisse werden auf bestehende Typen abgebildet (`detection.completed` mit `blockedCount`, `override`, `detection.failed`) und tragen einen festen `reasonCode` (Feld existiert bereits, `types.ts:93`).
- Vorgesehene feste Codes: `gate-blocked`, `gate-override`, `gate-fail-open`, `gate-fail-closed`. Die Liste wird mit der Implementierung eingefroren und in Tests geprüft; Nutzertext kommt nie hinein.
- Entprellte Typing-Erkennungen erzeugen **kein** Audit. Die bestehende Auditierung in `message-router.ts:203-209` gilt für den Paste-Pfad und darf für Typing nicht pro Erkennung feuern; die Unterscheidung ist eine Abhängigkeit zum Router (S1-Eigentum bis zur Übergabe), keine Kopie der Logik.

### Deaktivierte Extension

Ist die Extension deaktiviert, existieren keine Listener, keine Snapshots, kein Gate und keine Audit-Einträge. Der letzte Snapshot wird verworfen; nach dem Re-Enable startet die Beobachtung leer. Es wird nichts nachgeholt und nichts gespeichert.

## Abgewogene Optionen

**Keylogging (Tastendruck-Historie).** Abgelehnt: maximales Datenschutzrisiko, kein Mehrwert für Erkennung oder Gate, unvereinbar mit inhaltsfreiem Audit und Data Minimization.

**Nur Paste-Schutz bleiben lassen.** Abgelehnt: Getippte PII ist der offene Bypass; der Masterplan nennt Review-vor-Senden ausdrücklich als Ziel (`:81`).

**Erkennung bei jedem Tastendruck.** Abgelehnt: Latenz und CPU pro Zeichen, komplexere Abbruchlogik, Audit-Rauschen.

**Nur warnen, kein Gate.** Abgelehnt: Der Sicherheitsgewinn liegt im Gate vor dem Senden (`:81`); eine Warnung nach dem Senden ist wirkungslos.

**Kein Debounce, nur Gate-Prüfung beim Senden.** Verworfen als alleinige Lösung: Die lokale Vorschau während des Tippens ist Teil des Produkts; das Gate nutzt sie, ist aber nicht von ihr abhängig (bei Hash-Abweichung wird neu geprüft).

## Negativzusage

Kein Schutz gegen:

- programmatische DOM-Inserts (direktes Setzen von `value`, `execCommand` oder Framework-State durch die Seite),
- andere Apps, andere Browser oder alles außerhalb des beobachteten Composers,
- eine deaktivierte oder nicht installierte Extension,
- Seiten, die das Senden vollständig an der Extension vorbei auslösen,
- Autofill, Diktat und sonstige Eingaben ohne `input`-Event (in der Matrix als unverifizierbar behandelt).

## Konsequenzen

- Neue Module: `src/content/composer-observer.ts`, `src/content/send-gate.ts` plus Tests; Settings-Skelett ohne Verdrahtung. S2 schreibt diese Dateien ab Start (CTO-Vorlage: `docs/plans/cto-decision-file-ownership-and-adr-numbers.md`).
- Die Verdrahtung in `content-script.ts` erfolgt erst nach dem S1-Übergabemarker.
- Der Composer-Erkennungs-Code aus `paste-interceptor.ts` wird nach der Übergabe einmal extrahiert, nie doppelt implementiert.
- Die Audit-Unterscheidung Typing/Paste braucht eine Änderung im Router oder eine eigene Anfrage-Kennzeichnung; bis zur Übergabe als Abhängigkeit dokumentiert.

## Test-Gates

- Unit: Entprellen und Abbruch, Snapshot-Ersetzung, Hash-Bindung, Einmal-Token (Doppel-Send), kein `chrome.storage`-Zugriff, kein `keydown`-Inhaltslistener.
- Integration: Enter vs. Shift+Enter, Send-Button, `submit`, IME-Komposition, Override-Flow, Matrix je Modus.
- Privacy: Audit-Events enthalten weder Text noch Hash; Snapshot ist nach Navigation/Disable/Unload verworfen.
- E2E: je ein Chat-Composer (textarea und contenteditable), `block`- und `assistive`-Modus.

## Offene Punkte

- Heuristik für Send-Buttons je Site (erste Welle: bekannte Composer-Muster).
- Rich-Editor-Adapter (ProseMirror/Lexical/Quill) bleiben W4.
- Autofill, Diktat und programmatische Inserts sind nur dokumentiert, nicht abgedeckt.
- Router-Audit-Unterscheidung: Ownership nach S1-Übergabe klären.
- Endgültige `reasonCode`-Namen beim Einfrieren der Liste.

## Belege

- `src/content/paste-interceptor.ts:120-126` (Capture-Muster), `:487-499` (`savedSelection`, Einfügen nur mit Ziel)
- `src/content/activity-reporter.ts:40` (`keydown` als Aktivitätssignal ohne Keywert)
- `src/background/message-router.ts:203-209` (Audit pro abgeschlossener `DETECT_PII`)
- `src/shared/audit/types.ts:12-29` (geschlossene Event-Typ-Union), `:93` (`reasonCode`)
- `docs/plans/cto-decision-file-ownership-and-adr-numbers.md` (ADR-Nummer 0020, Datei-Eigentum S2)
- `docs/management/master-weiterentwicklungsplan.md:81`, `:145` (Ziel und Eigentümer-Empfehlung; Zitationskorrektur 2026-12-25: Typing-Modell steht in master-weiterentwicklungsplan.md:145)
