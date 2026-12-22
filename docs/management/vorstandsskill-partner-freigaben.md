<!-- doc-face: internal -->

# Vorstandsskill — Freigabeliste für Geschäftspartner

Diese Liste ist der Nachweis, wer welche Version des Vorstandsskills erhalten
hat. Sie wird bei jeder Übergabe fortgeschrieben (Plan
`docs/plans/vorstandsskill-partnerfreigabe.md`, Abschnitt 7).

## Übersicht

| Partner | Person | Variante | Version | Prüfsumme | Übergabedatum | Quittung | Widerruf |
|---|---|---|---|---|---|---|---|
| – | – | – | – | – | – | – | – |

Noch keine Übergabe erfolgt. Das Partnerpaket v1.0.0 ist gebaut und geprüft
(2026-12-20) und wartet auf die Partnerliste und die NDA-Freigabe (Schritt S1,
Eigentümerentscheidung D2).

## Gebaute Pakete

| Version | Tag/Commit | Datum | Prüfsumme (tar.gz) | Status |
|---|---|---|---|---|
| v1.0.0 | `c419e36` | 2026-12-20 | `70a9999ee808b1f0c16e45cd580399c9cab30cef11930bd0cd7dda5a02aa1dd0` | ersetzt am 2026-12-22 |
| v1.0.0 (neu verpackt) | `c419e36` | 2026-12-22 | `cd66b26df6786faaf2a6bcb4a3d34136fb6fdf3a7584101769ab5cf34824e748` | bereit zur Übergabe |

Ablage der Pakete (nicht Teil des Repos):
`~/Downloads/vorstandsskill-v1.0.0.tar.gz` und
`~/Downloads/vorstandsskill-v1.0.0.zip` (Prüfsumme
`48de77f2c1aa82ea7f27424d3a842189df39aab59afec36c40e889f0c5b85d38`). Inhalt:
`vorstandsskill/` (SKILL.md, references, assets, evals, scripts), `LICENSE`,
`NOTICE`, `ANLEITUNG.md`, `SHA256SUMS` — alle 14 Dateien durch `shasum -c`
verifiziert. Beide Archive wurden am 2026-12-22 nach versehentlicher Löschung
aus dem unveränderten Quellstand neu verpackt; der Inhalt ist identisch
(SHA256SUMS 14/14 in beiden Archiven geprüft).

## Konventionen

- Eine Zeile je Übergabe; Updates erhalten eine neue Zeile mit neuer
  Prüfsumme, die alte Zeile wird als „ersetzt" markiert.
- Widerruf: Datum und Art (Paketrücknahme, Rechteentzug bei Variante A/B)
  eintragen.
- Quittung: Name, Datum, bestätigte Prüfsumme.
