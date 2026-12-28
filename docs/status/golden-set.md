<!-- doc-face: evidence -->
# Golden-Set-Verwaltung (Owner-Korpus)

Stand: 2026-12-28. Diese Seite dokumentiert die formale Behandlung des
Verzeichnisses `golden-set/` im Haupt-Checkout.

## Zweck im Repository-Kontext

Die Repository-Doku beschreibt das Gateway-Golden-Set als eingefrorenen
Konformitätskorpus für Partner-/Gateway-Workflows: `conformance/corpus.json`
(6 synthetische Texte), `gateway-service/conformance/gateway-ner-golden.json`
und `scripts/gateway-conformance.mjs` (Regex exakt, NER 4-Byte-Toleranz;
`docs/strategy/gateway-plugin-umsetzungsplan.md:336-366`). Der WP-18-Nachtrag
vom 2026-12-25 hält fest, dass der Gateway-Nightly-Lauf am Step „Conformance
against the frozen golden set“ zunächst wegen fehlendem WASM-Build rot war und
mit `npm run build:wasm` davor `npm run conformance:gateway` exit 0 meldet
(„6 texts match the golden set“; `docs/plans/master-weiterentwicklungsplan-umsetzung.md:17-18`).
Das Verzeichnis `golden-set/` selbst wird von keinem getrackten Skript und
keinem Test geladen; `tests/gateway-service/golden-set.test.ts` nutzt die inline
synthetischen `TEXTS` (`tests/gateway-service/golden-set.test.ts:20-30`).

## Ist-Inhalt (gemessen im Haupt-Checkout)

| Merkmal | Befund |
|---|---|
| Pfad | `/Users/andreasnahrgang/Github/privacy-guardrail-enterprise/golden-set/` |
| Inhalt | 1 Datei: `apple/agb.txt` |
| Größe | 74 KB (76K auf Platte), 478 Zeilen, 9.752 Wörter, 75.765 Bytes |
| Format | UTF-8, sehr lange Zeilen (bis 2035 Zeichen) |
| Inhalt | „Bedingungen der Apple Mediendienste“ (deutsche Apple-AGB), Stand 14. September 2026 |
| Herkunft/Lizenz | fremdlizenziertes Apple-Dokument; kein synthetischer Header, keine Lizenz-/Provenance-Angabe im Checkout |
| Git-Status | untracked (`?? golden-set/`) im Haupt-Checkout, bislang nicht ignoriert |

## Entscheidung

`golden-set/` wird **bewusst nicht ins Repository aufgenommen** und über
`.gitignore` (`golden-set/`) ausgeschlossen. Die Gateway-/Partner-Workflows
nutzen die versionierten synthetischen Korpora und eingefrorenen Goldens
(`conformance/corpus.json`, `gateway-service/conformance/gateway-ner-golden.json`);
Tests bleiben inline-synthetisch (`tests/gateway-service/golden-set.test.ts`).
Der fremdlizenzierte Apple-AGB-Text bleibt außerhalb des getrackten Repos im
Haupt-Checkout und wird nicht mutiert.
