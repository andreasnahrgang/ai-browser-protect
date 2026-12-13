<!-- doc-face: internal -->

# Gateway NER quality (OpenPII benchmark)

Measured 2026-12-10 against the V4 gateway detection service (`/v1/analyze`),
BardsAI model, CPU q4f16, `min_confidence` 0.5.

## Setup

- Corpus: `benchmarks/corpora/openpii-generated.jsonl` (500 examples, 326 de / 174 en,
  34 negative examples), built with `npm run benchmark:openpii:download` and
  `npm run benchmark:openpii:build`.
- Runner: `node scripts/gateway-ner-quality.cjs` (starts `dist-gateway` with
  `ner: 'transformers'`, scores byte-offset spans with the shared benchmark scorer).
- Raw result: `benchmarks/cache/gateway-ner-quality.json`.

## Headline

| Metric | Value |
|---|---|
| Span micro precision | 40.3 % |
| Span micro recall | 65.6 % |
| Span micro F1 | 49.9 % (TP 469, FP 695, FN 246) |
| Type accuracy on matched spans | 76.1 % (357/469) |
| Negative examples passed | 6/34 (17.6 %), 1.882 false positives per example |

By language: en F1 47.6 % (TP 194, FP 292, FN 135); de F1 51.7 % (TP 275, FP 403, FN 111).
By length: short 60.1 %, medium 52.2 %, long 46.2 %.

## Per entity

| Entity | TP | FP | FN | F1 |
|---|---|---|---|---|
| EMAIL | 134 | 8 | 5 | 95.4 % |
| CREDIT_CARD | 69 | 1 | 27 | 83.1 % |
| ADDRESS | 69 | 8 | 44 | 72.6 % |
| DATE | 112 | 4 | 115 | 65.3 % |
| LOCATION | 85 | 82 | 55 | 55.4 % |
| PERSON | 0 | 203 | 0 | 0.0 % |
| PHONE | 0 | 140 | 0 | 0.0 % |
| ORGANIZATION | 0 | 63 | 0 | 0.0 % |
| MISC | 0 | 171 | 0 | 0.0 % |
| PASSWORD | 0 | 7 | 0 | 0.0 % |
| BANK_ACCOUNT | 0 | 6 | 0 | 0.0 % |
| IP_ADDRESS | 0 | 1 | 0 | 0.0 % |
| USERNAME | 0 | 1 | 0 | 0.0 % |

## Interpretation

- The OpenPII corpus does not label PERSON, PHONE or ORGANIZATION. Rows with 0 TP and
  0 FN are therefore a type-space mismatch, not measured misses: our NER finds entities
  the corpus has no gold spans for, which counts as false positives.
- MISC gold spans cannot be matched by our type set at all; they dominate the negative
  examples and part of the false positives.
- The real measured weak spots are DATE recall (115 FN, many non-ISO formats like
  `17. Dezember 1991`) and LOCATION precision (82 FP).
- Latency during the run: avg 48 ms per example, p50 37 ms, p95 111 ms, max 872 ms
  (single process, no concurrency).

## Threshold sweep and in-repo labelled corpus (2026-12-13)

Threshold sweep with the real scorer:

| Entity | Result |
|---|---|
| EMAIL | 96.7 % @ 0.5 |
| CREDIT_CARD | 82.4 % @ 0.5 |
| ADDRESS | 74.4 % @ 0.6 |
| DATE | 69.9 % @ 0.5 (collapses at 0.7) |
| LOCATION | 58.5 % @ 0.8 |
| MISC | 24.7 % @ 0.5 |

Negative examples: 12/34 @ 0.8, 16/34 @ 0.9. Per-entity thresholds are recommended.

A small hand-labelled DE/EN corpus in the repository
(`conformance/ner-labelled-corpus.json`, not an external benchmark) gives PERSON F1
93.3 %, ORGANIZATION 80 %, LOCATION/PHONE 100 %. It is small and must not be quoted as
a field guarantee.

## Limits

One model/dtype; the headline run above predates the threshold sweep. No comparison with
the extension pipeline. OpenPII labels are auto-generated and noisy.

## Next steps

1. Map OpenPII gold labels to the PGE type set (or filter to the shared types) and re-run
   so precision is not distorted by unlabelled entity types.
2. Adopt per-entity thresholds from the sweep and validate them on a corpus with
   PERSON/ORG/PHONE labels.
3. Improve DATE recall and LOCATION precision, the weaknesses the sweep confirms.
4. Compare gateway and extension pipeline on the same corpus.
