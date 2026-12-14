<!-- doc-face: evidence -->
# Validierung und Dry Run von Firmenregeln

Regel-Autoren müssen kaputte oder konfligierende Regeln finden, bevor ein Bundle einen
Tenant erreicht. Die Validierungs-CLI wendet dasselbe Schema und dieselbe RE2-Engine an wie
der Native Host und führt dann die aktivierten Regeln über einen synthetischen Korpus aus.

## Was geprüft wird

Die Validierung ist strikt und ganz-bündel-bezogen:

- Schema-Version 2, mit v1 (`0` oder fehlend) im Speicher migriert; neuere Versionen
  werden abgelehnt,
- höchstens 5.000 Regeln,
- Regel-IDs sind UUIDs und eindeutig,
- keine zwei Regeln teilen dasselbe Pattern und denselben Entity-Typ,
- Pattern ist vorhanden, höchstens 2.048 Bytes und kompiliert als RE2,
- Entity-Typ ist einer von `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`,
  `CUSTOM_SECRET`,
- Ersetzungs-Template ist vorhanden und höchstens 256 Bytes,
- Priorität ist 100–200,
- Quelle ist `intune`, Version mindestens 1,
- optionale `description` hat höchstens 500 Zeichen, `tags` höchstens 20 Strings
  à 64 Zeichen.

Deaktivierte Regeln werden ebenfalls validiert, damit das spätere Aktivieren keinen latenten
Fehler aufdeckt. Eine gültige deaktivierte Regel wird als deaktiviert gezählt, nicht angewendet.

## Dry Run und Konflikte

Die CLI führt jede aktivierte Regel über jeden Korpus-Text aus. Sie meldet:

| Befund | Severity | Bedeutung |
|---|---|---|
| `overlap-conflict` | error | Zwei Regeln gleicher Priorität überlappen und erzeugen unterschiedliche Entity-Typen oder Ersetzungen |
| `overlap-duplicate` | warning | Zwei Regeln überlappen und erzeugen denselben Entity-Typ und dieselbe Ersetzung |
| `overlap-priority` | warning | Zwei Regeln überlappen und die höhere Priorität gewinnt deterministisch |

Überlappungen werden einmal pro Regelpaar und Korpus-Text gemeldet. Gematchter Text, Pattern-
Inhalt und Korpus-Inhalt werden nie gedruckt; der Report enthält nur Regel-IDs,
Offsets, Korpus-Dateinamen und feste Metadaten.

Ein Konflikt ist nicht automatisch ein Bug. Eine breite Regel und eine spezifische Regel können
absichtlich überlappen; die Warnung macht die Präzedenz sichtbar. Regeln gleicher Priorität, die
sich widersprechen, sind Fehler, weil das Ergebnis von der Sortierreihenfolge statt von
einer expliziten Entscheidung abhängt.

## Nutzung

```bash
# aus dem Repository-Root
npm run rules:validate -- -in company-secrets.json

# aus native-messaging-host/
go run ./cmd/validate-rules -in company-secrets.json

# eigene Korpus-Datei oder eigenes Verzeichnis
go run ./cmd/validate-rules -in company-secrets.json -corpus testdata/dry-run-corpus
```

Flags:

| Flag | Standard | Bedeutung |
|---|---|---|
| `-in` | erforderlich | Pfad des Regel-Bundles |
| `-corpus` | `testdata/dry-run-corpus` | Eine `.txt`-Datei oder ein Verzeichnis mit `.txt`-Dateien |
| `-json` | aus | Maschinenlesbarer Report |
| `-strict` | aus | Warnungen als Fehler behandeln |
| `-max-conflicts` | 20 | Gemeldete Konflikte begrenzen |

Exit-Codes: `0` bestanden, `1` Validierungs- oder Konfliktfehler, `2` Nutzungs- oder I/O-
Fehler.

Der Repository-Korpus in `native-messaging-host/testdata/dry-run-corpus/` ist
synthetisch und passt zu den Beispielregeln. Ersetze ihn für einen echten Dry Run durch tenant-förmigen synthetischen
Text; committe nie echte Firmendaten oder echte personenbezogene Daten.

## JSON-Report

```json
{
  "input": "company-secrets.json",
  "schemaVersion": 2,
  "enabled": 4,
  "disabled": 0,
  "errors": [],
  "corpusTexts": 5,
  "matches": 8,
  "conflicts": [],
  "result": "pass"
}
```

`errors` und `conflicts` erklären ein `fail`-Ergebnis. Dieselbe Form ist stabil für
CI-Parsing.

## Grenzen

- **Keine Signaturverifikation.** Die CLI ist ein separates Binary und bettet den
  Public Key des Host nicht ein. Der Native Host verifiziert die Ed25519-Signatur
  beim Laden; signiere das Bundle mit `cmd/sign-rules`, bevor du veröffentlichst.
- **Der Korpus ist kein Benchmark.** Er beweist, dass Regeln kompilieren, und zeigt
  Überlappungen im gelieferten Text. Er schätzt keine False Positives oder False
  Negatives in der Produktion.
- **Dry-Run-Treffer nutzen Go's RE2-Engine**, dieselbe Engine-Familie wie
  der Rust-Matcher. Eine Regel, die in Go kompiliert, sollte in Rust kompilieren;
  der Host lehnt das ganze Bundle trotzdem ab, wenn Rust widerspricht.
- **Kein semantisches Review.** Eine Regel kann gültig sein und trotzdem das Falsche erkennen.

## Tests

- `native-messaging-host/rules/validation_test.go` — Schema-Migration, Grenzen,
  doppelte IDs und Detection-Keys, deaktivierte Regeln, Metadaten.
- `native-messaging-host/rules/conflicts_test.go` — Fehler, Duplikat, Priorität,
  keine Überlappung und Cap-Verhalten.
- `native-messaging-host/cmd/validate-rules/main_test.go` — Exit-Codes, Text-
  Ausgabe, Strict-Modus, JSON-Report.
- CI führt die CLI gegen `company-secrets.json` und den Repository-Korpus aus.
