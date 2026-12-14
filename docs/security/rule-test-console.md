<!-- doc-face: evidence -->
# Rule-Test-Konsole

Die Options-Seite enthält einen lokalen Beispiel-Tester für Firmenregeln. Operatoren können
einen synthetischen Text einfügen und sehen, welche aktiven Regeln matchen, welcher Platzhalter
erzeugt würde und welche Regel-ID dazugehört. Nichts wird hochgeladen, gespeichert oder ins
Audit-Log geschrieben.

## Funktionsweise

1. Der Operator gibt ein synthetisches Beispiel ein.
2. Die Options-Seite sendet eine normale `DETECT_PII`-Anfrage mit
   `testConsole: true` an den Background.
3. Der Background leitet sie mit den aktuellen Einstellungen an den Offscreen-WASM-Matcher weiter.
4. Das Ergebnis wird lokal gerendert: Typ, Platzhalter, Regel-ID, Score, gematchter
   Text.
5. Die Anfrage ist als Test markiert, daher schreibt der Background kein
   `detection.*`-Audit-Event.

Das Beispiel existiert nur im Speicher der Options-Seite und in der Offscreen-Anfrage. Es
wird nicht in `chrome.storage` persistiert, nicht an den Native Host gesendet und nicht
über das Netzwerk gesendet.

## Was die Tabelle zeigt

| Spalte | Bedeutung |
|---|---|
| Typ | Effektives Label: eingebauter Typ oder Custom-Firmenlabel |
| Platzhalter | `[LABEL_n]`, den der normale Ersetzungs-Flow nutzen würde |
| Regel | Firmenregel-ID oder `—` für eingebaute Detektoren |
| Score | Detektor-Confidence |
| Match | Der gematchte Text aus dem synthetischen Beispiel |

Es werden höchstens 200 Treffer gerendert. Die Konsole verändert weder Vault,
Feedback, Einstellungen noch Regel-Cache.

## Datenschutz

- Synthetische Beispiele nutzen, nie echte personenbezogene Daten. Das Beispiel ist weiterhin
  auf der Options-Seite und im Browser-Speicher sichtbar.
- Die Test-Konsole stellt keine Netzwerk-Anfrage.
- Für eine `testConsole`-Anfrage wird kein Audit-Event geschrieben.
- Die Erkennung nutzt weiterhin das paketierte lokale Modell und die aktiven Firmenregeln;
  keine Remote-Inferenz.
- Browser-Devtools können den Nachrichten-Payload sehen, wie bei jeder Extension-Seite.

## Grenzen

- Es ist eine Detektor-Vorschau, kein Benchmark. Ein Miss hier ist keine Garantie, dass
  die Regel falsch ist, und ein Treffer ist kein Urteil, dass der Text sensibel ist.
- Es nutzt denselben WASM-Matcher wie das Paste-Review, aber nicht das Vault-Replay oder
  die Filterung des Review-Overlays.
- Der Score ist Detektor-Confidence, kein rechtlicher Risiko-Score.
- Die Konsole testet weder Policy-Auslieferung, Signierung noch Lebenszyklus.

## Tests

- `tests/shared/rule-test-console.test.ts` — Labels, Platzhalter, Byte-Offsets,
  Custom-Firmenlabels, Match-Cap.
- `tests/background/message-validation.test.ts` — die Options-Seite darf eine Detection-
  Anfrage senden; andere Kontexte bleiben eingeschränkt.
- `svelte-check` deckt das Karten-Markup und die Modell-Typisierung ab.
