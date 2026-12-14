<!-- doc-face: evidence -->
# Regex-Sicherheit und ReDoS-Grenzen

Firmenregeln enthalten Regexes, die ein Administrator schreibt. Die Extension darf
nicht zulassen, dass eine Regel den Detektor aufhängt, und eine abgelehnte Regel muss sichtbar sein,
statt still zu verschwinden.

## Engines

| Pfad | Engine | Backtracking |
|---|---|---|
| WASM-Erkennung (eingebaute und Firmenregeln) | Rust `regex`-Crate | Nein; endlicher Automat, lineare Zeit |
| Regelvalidierung des Native Messaging Host | Go `regexp` (RE2) | Nein |
| JavaScript-Vorprüfung | `RegExp`-Syntaxcheck + explizite Denylist | Ja, aber nur Kompilieren; nie Matchen |

Die RE2-artigen Engines lehnen Lookaround, Backreferences, atomare Gruppen und
possessive Quantifier ab. JavaScript akzeptiert einige davon, daher prüft die Extension
sie zuerst und meldet die Regel als abgelehnt, statt sie an einen
Matcher zu geben, der sie still verwerfen würde.

## Akzeptierte Teilmenge

- Literale, Zeichenklassen, Gruppen, Alternation, Anker
- `*`, `+`, `?`, `{m,n}`-Quantifier (greedy und lazy)
- Inline-Flags wie `(?i)` und `(?m)`
- Von Rust `regex` unterstützte Unicode-Klassen

Abgelehnt: Lookahead `(?=…)`/`(?!…)`, Lookbehind `(?<=…)`/`(?<!…)`,
Backreferences `\1`/`\k<…>`, atomare Gruppen `(?>…)`, possessive Quantifier
`a++`/`a{2,3}+` und alles, was RE2 nicht kompilieren kann.

## Grenzen

| Grenze | Wert | Erzwungen in |
|---|---:|---|
| Regeln pro Bundle | 5.000 | Managed Policy, NMH, Rust `update_company_rules` |
| Pattern-Länge | 2.048 Zeichen | Managed Policy, Extension-Vorprüfung, NMH, Rust |
| Pattern-Länge von Pack-Regeln | 512 Bytes | NMH-Pack-Validierung, Pack-JSON-Schema |
| Matches pro Regel | 1.000 | Rust-Firmenregel-Scan |
| Firmenregel-Spans pro Paste | 10.000 | Rust-Firmenregel-Scan |
| Eingabe für Firmenregel-Scan | 1.000.000 Bytes | Rust-Firmenregel-Scan |
| Wall-Clock-Budget für Firmenregeln | 50 ms | Rust-Firmenregel-Scan |
| Eingabe für Paste-Erkennung | 200.000 Zeichen | Background vor WASM |

Eingebaute Recognizer laufen weiterhin auf dem vollen Text unter dem 200.000-Zeichen-
Paste-Cap. Firmenregeln werden oberhalb des 1-MB-Byte-Caps übersprungen, damit Tausende
Regeln die Scan-Kosten nicht multiplizieren; für UTF-8-Text liegt der Paste-Cap unter
dem Firmenregel-Cap.

## Verhalten bei überlangem Paste

Der Background lehnt eine `DETECT_PII`-Anfrage über 200.000 Zeichen mit
`error: text-too-long` ab. Das Content Script meldet den Fehler und **fügt den Paste nicht ein**.
Das ist bewusst: Ein stilles Kürzen würde den ungescannten Rest in der Nachricht lassen,
und das Pasten des Originals würde die Prüfung umgehen.

## ReDoS-Korpus

Der Korpus liegt in:

- `crate/src/regex_recognizers.rs` — `(a+)+$`, `(a|aa)+$`, `(.*a){20}`,
  `^(a+)+$` gegen 50.000 `a`s plus ein fehlschlagendes Suffix; jedes muss deutlich
  unter 500 ms fertig sein.
- `native-messaging-host/regex_safety_test.go` — derselbe Korpus durch Go
  RE2, plus Assertions, dass Lookaround/Backreferences abgelehnt werden.
- `tests/shared/regex-safety.test.ts` — die JavaScript-Denylist und der 2.048-
  Zeichen-Cap.
- `tests/background/company-secrets-sync.test.ts` — Lookahead, Backreference
  und überlange Regeln werden als übersprungen gezählt und erreichen nie WASM.

`cargo test`, `go test ./...` und `npm test` führen diese in CI aus.

## Grenzen dieser Kontrolle

- Die JavaScript-Vorprüfung ist eine Denylist, kein vollständiger RE2-Parser. Die Rust- und Go-
  Engines bleiben maßgeblich; ein ungewöhnliches Konstrukt, das die Vorprüfung besteht,
  wird von der Engine abgelehnt.
- Das Wall-Clock-Budget wird zwischen Matches geprüft. Eine einzelne Match-Suche ist
  linear, kann aber nicht mitten im Aufruf unterbrochen werden; die Input- und Pattern-Caps begrenzen sie.
- Firmenregeln oberhalb des Scan-Caps werden auf diesen Paste nicht angewendet. Das ist
  dokumentiertes Verhalten, kein stilles teilweises Matchen innerhalb des Textes.
- Der 200.000-Zeichen-Paste-Cap ist eine Produktgrenze. Eine künftige UI könnte
  chunked Review für größere Dokumente anbieten.
