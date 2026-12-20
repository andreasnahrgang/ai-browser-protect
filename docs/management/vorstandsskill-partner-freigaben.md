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
| v1.0.0 | `c419e36` | 2026-12-20 | `70a9999ee808b1f0c16e45cd580399c9cab30cef11930bd0cd7dda5a02aa1dd0` | bereit zur Übergabe |

Ablage des Pakets: `~/Downloads/vorstandsskill-v1.0.0.tar.gz` (nicht Teil des
Repos). Inhalt: `vorstandsskill/` (SKILL.md, references, assets, evals,
scripts), `LICENSE`, `NOTICE`, `ANLEITUNG.md`, `SHA256SUMS` — alle 14 Dateien
durch `shasum -c` verifiziert.

## Konventionen

- Eine Zeile je Übergabe; Updates erhalten eine neue Zeile mit neuer
  Prüfsumme, die alte Zeile wird als „ersetzt" markiert.
- Widerruf: Datum und Art (Paketrücknahme, Rechteentzug bei Variante A/B)
  eintragen.
- Quittung: Name, Datum, bestätigte Prüfsumme.
