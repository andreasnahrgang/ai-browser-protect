<!-- doc-face: internal -->

# Presidio-Kompatibilität des Gateway-Detektionsdienstes (V4)

Stand 2026-12-13 (Spike). Gilt für `gateway-service`; die native API (`/v1/*`)
ist nicht Teil dieser Matrix. Hintergrund:
[gateway-plugin-umsetzungsplan.md](../strategy/gateway-plugin-umsetzungsplan.md).

## Behauptung

Der Dienst ist Presidio-kompatibel **für die unten gelistete Oberfläche** – nicht
für Presidio als Ganzes. Alles, was nicht „unterstützt" ist, wird entweder
ignoriert oder auf ein dokumentiertes Standardverhalten abgebildet.

## Matrix

| Feld / Feature | Status | Verhalten |
|---|---|---|
| `POST /analyze` | unterstützt | liefert `[{entity_type, start, end, score}]` |
| `text` | unterstützt | Pflicht; fehlt es, 400 `{error}` |
| `language` | akzeptiert, ignoriert | Sprachwahl ist derzeit engine-seitig, nicht request-seitig |
| `entities` | unterstützt | Allowlist in Presidio-Namen (`EMAIL_ADDRESS`, `PHONE_NUMBER`, `US_SSN`, `IBAN_CODE`, `DATE_TIME`, …) |
| `score_threshold` | unterstützt | Default 0 |
| `allow_list` | unterstützt | filtert Funde, deren Originaltext-Slice exakt einem Eintrag entspricht |
| `POST /anonymize` | unterstützt | liefert `{text, items}` |
| `analyzer_results` | unterstützt | ungültige Werte (negativ, umgekehrt, außerhalb, `end <= start`) werden ignoriert; bei Overlap gewinnt der später startende Fund |
| `anonymizers.DEFAULT` / `anonymizers.<ENTITY>` | unterstützt | Entity-Konfiguration hat Vorrang vor `DEFAULT` |
| Operator `replace` | unterstützt | ersetzt durch `<ENTITY_TYPE>` |
| Operator `mask` | unterstützt | `masking_char` per Entity oder Default (`*`) |
| Operator `redact` | unterstützt | entfernt den Fund |
| andere Operatoren (`hash`, `encrypt`, `keep`, custom) | nicht unterstützt | fallen auf `replace` zurück |
| `recognizers`, `ad_hoc_recognizers`, `context` | nicht unterstützt | werden ignoriert |
| Presidio-Fehlercodes / HTTP-Status-Format | nicht nachgebildet | unser Format: `{error: string}` mit 400/401/413/429/504 |
| sprachspezifische Modelle | nicht unterstützt | hängt an der Sprachabdeckung der Engine |

## Offset-Semantik

Presidio/Python zählt Zeichen in **Unicode-Codepoints**. Der Dienst gibt für die
Presidio-Fassade Codepoint-Offsets aus und erwartet sie auch bei `/anonymize`;
intern wird in UTF-16-Codeeinheiten gerechnet. Beispiel: Vor einem Emoji
(`😀`, ein Codepoint, zwei UTF-16-Einheiten) unterscheiden sich beide Zählungen
um eins – die Contract-Tests decken genau diesen Fall ab.

## Fixtures und Grenzen

Die Contract-Tests in `tests/gateway-service/presidio-contract.test.ts` bilden
den dokumentierten Presidio-Vertrag ab (Shapes, Offsets, Operatoren,
`allow_list`, Overlap-Verhalten).

## Live-Abgleich und Benchmark (2026-12-13)

- Live-Vergleich auf drei Texten: identische Offsets und Antwortform; Presidio
  liefert zusätzlich überlappende Detektionen.
- Benchmark-Suite `scripts/presidio-compat-benchmark.py` auf dem 6-Text-Korpus:
  exakt 9, unsere 10, Presidio 15 → Präzision gegenüber Presidio 90 %, Recall 60 %.
  Deutsche Texte laufen durch Presidios englisches Modell (Presidio-Limitation).
- Keine Vollparität-Aussage: die Matrix gilt für die gelistete Oberfläche, nichts
  darüber hinaus.
