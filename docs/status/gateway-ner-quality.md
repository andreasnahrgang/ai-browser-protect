<!-- doc-face: internal -->

# Gateway-NER-Qualität (OpenPII-Benchmark)

Gemessen am 2026-12-10 gegen den V4-Gateway-Detektionsdienst (`/v1/analyze`),
BardsAI-Modell, CPU q4f16, `min_confidence` 0,5.

## Setup

- Korpus: `benchmarks/corpora/openpii-generated.jsonl` (500 Beispiele, 326 de / 174 en,
  34 Negativbeispiele), gebaut mit `npm run benchmark:openpii:download` und
  `npm run benchmark:openpii:build`.
- Runner: `node scripts/gateway-ner-quality.cjs` (startet `dist-gateway` mit
  `ner: 'transformers'`, bewertet Byte-Offset-Spans mit dem geteilten Benchmark-Scorer).
- Rohes Ergebnis: `benchmarks/cache/gateway-ner-quality.json`.

## Kennzahlen

| Metrik | Wert |
|---|---|
| Span-Micro-Precision | 40,3 % |
| Span-Micro-Recall | 65,6 % |
| Span-Micro-F1 | 49,9 % (TP 469, FP 695, FN 246) |
| Typgenauigkeit auf gematchten Spans | 76,1 % (357/469) |
| Bestandene Negativbeispiele | 6/34 (17,6 %), 1,882 False Positives pro Beispiel |

Nach Sprache: en F1 47,6 % (TP 194, FP 292, FN 135); de F1 51,7 % (TP 275, FP 403, FN 111).
Nach Länge: kurz 60,1 %, mittel 52,2 %, lang 46,2 %.

## Pro Entity

| Entity | TP | FP | FN | F1 |
|---|---|---|---|---|
| EMAIL | 134 | 8 | 5 | 95,4 % |
| CREDIT_CARD | 69 | 1 | 27 | 83,1 % |
| ADDRESS | 69 | 8 | 44 | 72,6 % |
| DATE | 112 | 4 | 115 | 65,3 % |
| LOCATION | 85 | 82 | 55 | 55,4 % |
| PERSON | 0 | 203 | 0 | 0,0 % |
| PHONE | 0 | 140 | 0 | 0,0 % |
| ORGANIZATION | 0 | 63 | 0 | 0,0 % |
| MISC | 0 | 171 | 0 | 0,0 % |
| PASSWORD | 0 | 7 | 0 | 0,0 % |
| BANK_ACCOUNT | 0 | 6 | 0 | 0,0 % |
| IP_ADDRESS | 0 | 1 | 0 | 0,0 % |
| USERNAME | 0 | 1 | 0 | 0,0 % |

## Interpretation

- Der OpenPII-Korpus labelt PERSON, PHONE und ORGANIZATION nicht. Zeilen mit 0 TP und
  0 FN sind daher ein Type-Space-Mismatch, keine gemessenen Fehltreffer: Unser NER findet Entities,
  für die der Korpus keine Gold-Spans hat, was als False Positive zählt.
- MISC-Gold-Spans können von unserem Typ-Set überhaupt nicht gematcht werden; sie dominieren die Negativ-
  beispiele und einen Teil der False Positives.
- Die real gemessenen Schwachstellen sind DATE-Recall (115 FN, viele Nicht-ISO-Formate wie
  `17. Dezember 1991`) und LOCATION-Precision (82 FP).
- Latenz während des Laufs: avg 48 ms pro Beispiel, p50 37 ms, p95 111 ms, max 872 ms
  (einzelner Prozess, keine Nebenläufigkeit).

## Threshold-Sweep und im Repo gelabelter Korpus (2026-12-13)

Threshold-Sweep mit dem echten Scorer:

| Entity | Ergebnis |
|---|---|
| EMAIL | 96,7 % @ 0,5 |
| CREDIT_CARD | 82,4 % @ 0,5 |
| ADDRESS | 74,4 % @ 0,6 |
| DATE | 69,9 % @ 0,5 (bricht bei 0,7 ein) |
| LOCATION | 58,5 % @ 0,8 |
| MISC | 24,7 % @ 0,5 |

Negativbeispiele: 12/34 @ 0,8, 16/34 @ 0,9. Per-Entity-Thresholds werden empfohlen.

Ein kleiner handgelabelter DE/EN-Korpus im Repository
(`conformance/ner-labelled-corpus.json`, kein externer Benchmark) ergibt PERSON F1
93,3 %, ORGANIZATION 80 %, LOCATION/PHONE 100 %. Er ist klein und darf nicht als
Feldgarantie zitiert werden.

## Grenzen

Ein Modell/Dtype; der oben genannte Kennzahlen-Lauf ist älter als der Threshold-Sweep. Kein Vergleich mit
der Extension-Pipeline. OpenPII-Labels sind automatisch generiert und verrauscht.

## Nächste Schritte

1. OpenPII-Gold-Labels auf das PGE-Typ-Set abbilden (oder auf die geteilten Typen filtern) und erneut laufen lassen,
   damit die Precision nicht durch ungelabelte Entity-Typen verzerrt wird.
2. Per-Entity-Thresholds aus dem Sweep übernehmen und auf einem Korpus mit
   PERSON/ORG/PHONE-Labels validieren.
3. DATE-Recall und LOCATION-Precision verbessern, die Schwächen, die der Sweep bestätigt.
4. Gateway und Extension-Pipeline auf demselben Korpus vergleichen.
