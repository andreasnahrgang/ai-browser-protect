<!-- doc-face: evidence -->
# Bypass-Resistenz

Durchsetzung ist nur sinnvoll, wenn auch die offensichtlichen Nicht-Paste-Pfade abgedeckt sind.
Diese Seite listet, was das Content Script abfängt, was es bewusst unberührt
lässt und wie warn/block-Modi gelten.

## Abgedeckte Pfade

| Pfad | Behandlung |
|---|---|
| Paste (Tastatur, Kontextmenü, programmatisches Paste-Event) | Der bestehende Capture-Phase-`paste`-Listener prüft den Text vor der Einfügung. |
| Drop | Ein Capture-Phase-`drop`-Listener nimmt `text/plain` und `text/html`, verhindert die Standard-Einfügung und führt denselben Review-Flow aus; strukturierte Tabellen laufen über denselben Tabellenpfad wie Paste. |
| IME-Komposition | Ein Capture-Phase-`beforeinput`-Listener sieht `insertCompositionText` / `insertFromComposition`. |
| Kontextmenü-Paste | Chrome löst ein normales `paste`-Event aus, daher läuft es durch denselben Listener. |

Alle geprüften Pfade teilen die Enforcement-Modi:

- `assistive`: prüfen, ersetzen oder das Original auf Anfrage pasten.
- `warn`: explizite Bestätigung vor dem Original verlangen.
- `block`: das Original verweigern; ersetzen oder abbrechen.

Ein Drop oder Paste ohne erkannte PII wird normal eingefügt. Ein Drop oder Paste mit
PII öffnet das Review-Overlay.

## IME-Verhalten

IME-Text ist kein Clipboard-Text und kann vor der Komposition nicht geprüft werden,
ohne die Eingabemethode zu brechen. Das Content Script setzt daher an der
`beforeinput`-Grenze durch:

| Modus | IME-Verhalten |
|---|---|
| `assistive` | Erlaubt, keine Warnung. |
| `warn` | Erlaubt, mit gedrosseltem Warn-Indikator (einmal pro 10 Sekunden) und einem Audit-Event. |
| `block` | Komposition in einen verifizierten/plausiblen Composer wird verhindert; der Nutzer wird angewiesen, stattdessen zu pasten und zu prüfen. |

Das Blockieren von IME ist bewusst grob. Es ist eine Policy-Kontrolle für hochsensible
Tenants, nicht die Aussage, dass aller getippte Text geprüft wird.

## Fail-closed

Mit aktivem `failClosed` wird ein Drop oder Paste in ein editierbares Ziel, das nicht
an eine verifizierte oder plausible Message-Box gebunden werden kann, blockiert, selbst wenn es
sonst ein verirrter Paste wäre. Der Seitenstatus meldet den blockierten Lookup.

## Strukturierte Pastes und Drops (Tabellen)

Ein Tabellen-Paste oder -Drop wird aus `text/html` als Zellmatrix gelesen und
zellweise geprüft (ADR 0012, Stufe A); Paste- und Drop-Pfad lesen `text/plain` und
`text/html`, und der Tabellenpfad ist aktiv, kein Feature-Flag (auditiert 2026-12-28:
`paste-interceptor.ts:238-253,288-339`; `check-structured-tables` exit 0; 33 synthetische
Fixtures; `node tools/clipboard-spike/parse-sample.mjs --self-check` exit 0; siehe
`docs/status/capability-matrix.md`). Die Grenzen bleiben:

- **Nur Clipboard:** Datei-Uploads, Datei-Drops und `.xlsx`/`.docx`/PDF-Inhalte werden
  nicht geparst und nicht redigiert; ein Datei-/Bild-Drop zeigt nur eine sichtbare Warnung.
- Caps: 2.000 Zeilen, 20.000 Zellen, 10.000 Zeichen pro Zelle, 200.000 Zeichen pro
  Tabelle. Eine Tabelle über einem Cap fällt sichtbar auf den Fließtextpfad zurück;
  es wird nie abgeschnitten.
- Der Zellmodus ist deterministisch (Built-in-Regex und Firmenregeln); NER läuft nicht
  pro Zelle.

Details: [ADR 0012](../adr/0012-structured-paste-detection.md).

## Audit

Metadata-only-Events:

| Grund | Bedeutung |
|---|---|
| `bypass-blocked-ime` | Block-Modus verweigerte die IME-Komposition; Severity `critical` |
| `bypass-warning-ime` | Warn-Modus erlaubte die IME-Komposition nach Warnung |
| `enforcement-block` | Block-Modus verweigerte einen Original-Paste |
| `review-paste-original` / `explicit-cancel-paste-original` | Original-Paste nach Review/Abbruch |

Kein Text, Kompositionspuffer oder gedroppter Payload gelangt ins Audit-Log.

## Was weiterhin nicht abgedeckt ist

- **Tippen**: normale Tastendrücke werden in der Default-Konfiguration nicht geprüft; die
  optionale Typing-Review (Standard: aus; ADR 0020) deckt Tippen nur bei aktivierter
  Einstellung ab. Alles Tippen zu blockieren würde das Produkt unbenutzbar machen und liegt
  außerhalb des Geltungsbereichs dieser Kontrolle.
- **Drag-and-Drop von Dateien/Bildern**: `text/plain`- und `text/html`-Tabellen-Drops werden
  geprüft. Datei-/Bild-Drops werden erkannt und sichtbar gewarnt, aber weder gescannt noch
  blockiert; Datei-Drops und Datei-Uploads bleiben außerhalb des Geltungsbereichs (ADR 0012).
- **Andere Apps/Browser, andere Profile, deaktivierte Extension**: clientseitige
  Kontrollen können das nicht verhindern.
- **Page-Scripts, die Text direkt** in den Composer einfügen, ohne ein
  Paste/Drop/beforeinput-Event.
- **Browser-Autofill, Spellcheck-Ersetzungen oder Diktat**, die die abgefangenen Events nicht
  erzeugen.
- **Rich-Editoren, die den `beforeinput`-Abbruch ignorieren**, können IME-
  Text trotzdem annehmen; der Status-Chip und die Audit-Warnung machen diesen Text nicht zu geprüftem Text.

Das Produkt bleibt assistiv. Diese Kontrollen reduzieren versehentliche Bypässe; sie
machen den Client nicht unumgehbar.

## Tests

- `tests/content/paste-interceptor.test.ts`, `tests/content/drop-table-parity.test.ts` — Paste-Hold, Drop-Review, Tabellen-Drop-Parität über 33 Fixtures, IME-Block
  und -Warnung, fail-closed Drop, Composer-Zielbehandlung.
- `tests/shared/enforcement.test.ts` — Modus- und per-Site-Auflösung.
- `tests/ui/overlay-cancel.test.ts` — Overlay-Keep-open/Close-Verhalten, wenn der
  Original-Paste verweigert oder erlaubt wird.
- `tests/content/table-parser.test.ts`, `tests/content/table-redaction.test.ts` —
  Zellparser, Caps, sichtbarer Fallback, TSV-Round-Trip inkl. partial/skipped-Marker;
  die A1-Fixtures prüft `node tools/clipboard-spike/parse-sample.mjs --self-check`;
  die WASM-Zellscans deckt `crate/src/regex_recognizers.rs` ab.
- `docs/security/enforcement-modes.md` — Modus-Semantik und Policy-Locking.
