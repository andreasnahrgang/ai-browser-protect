<!-- doc-face: evidence -->
# Capacity Feeder — Privacy Guardrail Enterprise (measured 2026-12-22)

Feeder-Budget = gemessener Durchsatz aus der Git-Historie, keine Schätzung.
Messbasis: Commit `da3c688` (vor dem plan-truth-pass-Commit), 2026-12-22.

## Messung

```sh
git log da3c688 --since=2026-09-01 --oneline | wc -l                 # 254 commits
git log da3c688 --since=2026-09-01 --format=%cd --date=short | sort -u | wc -l  # 22 active days
git log da3c688 --since=2026-10-01 --oneline | wc -l                 # 223 commits (Q4)
git log da3c688 --since=2026-10-01 --format=%cd --date=short | sort -u | wc -l  # 18 active days (Q4)
git log da3c688 --since=2026-09-01 --numstat --format= | awk '{a+=$1; d+=$2} END {print a, d}'
# 143552 24818  (added / deleted lines since 2026-09-01)
```

Heuristik: 1 aktiver Tag = 1/5 PW (Solo-Maintainer-Arbeitstag, keine
Zeiterfassung). Aussagekraft bewusst begrenzt; die Größenordnung genügt für die
Ampel.

| Zeitraum | Commits | aktive Tage | PW-Schätzung (Tage/5) | Ampel |
|---|---|---|---|---|
| 2026-Q4 (01.10.–22.12.) | 223 | 18 | 3.6 PW | 🟢 gemessen |
| 2026-09-01–2026-12-22 (16 Wochen) | 254 | 22 | 4.4 PW | 🟢 gemessen |

**Feeder-Budget-Empfehlung: eine Welle ≤ 1 Quartal = ≤ 3.6 PW (Q4-Konservativwert;
4.4 PW über das 16-Wochen-Fenster).** Überschuss wird explizit zurückgestellt,
nicht still in die nächste Welle geschoben.

## Planvolumen vs. Feeder

| Bedarfsquelle | Volumen (Dokument) | in PW | Quelle | Ampel |
|---|---|---|---|---|
| Masterplan S2 (Typing/DnD, Rest 1.5–1.11) | Rest ≈ 7–10 PW | 7–10 PW | `docs/management/master-weiterentwicklungsplan.md:79` | 🟡 |
| Masterplan S3 (SIEM-mTLS) | 4–6 PW | 4–6 PW | `docs/management/master-weiterentwicklungsplan.md:100` | 🟢 |
| Masterplan S4 (Konsole) | 10–16 PW | 10–16 PW | `docs/management/master-weiterentwicklungsplan.md:106` | 🟡 |
| Masterplan §8 Kanäle (S0 + V2/V3/JetBrains) | 7–10 + 10–14 + 10–13 + 12–15 PW | 39–52 PW | `docs/management/master-weiterentwicklungsplan.md:118-129` | 🔴 |
| **Summe benannte Masterplan-Stränge/-Kanäle** | — | **60–84 PW** | Summe der Zeilen oben | 🔴 ≈ 16.7–23.3 Quartale |
| Nov-26 Enterprise-Plan | 104–141 PW / 9–12 Monate | 104–141 PW | `docs/plans/privacy-guardrail-enterprise-plan.md:1050-1063` | 🔴 ≈ 29–39 Quartale |
| Nov-26 AI-Chat-DLP/ISO-Plan | 206–330 PM / 24 Monate | ≈ 892–1429 PW (×4,33) | `docs/plans/AI-Chat-DLP-Integrations-und-ISO-Zertifizierungsplan.md:31-37` | 🔴 ≈ 248–397 Quartale |

Rechnung bei 3.6 PW/Quartal: 60–84 PW → 16.7–23.3 Quartale; 104–141 PW →
28.9–39.2 Quartale; 892–1429 PW → 247.8–396.9 Quartale. (Ohne W4/W5,
KI-Blocker, Reporting und Erkennungsqualität; das erhöht die Last nur.)

## Befund und Empfehlung

- **🔴 Die beiden Nov-26-Großpläne sind Fach-Backlogs, keine Kalender:** ihr
  Volumen liegt um Größenordnungen über dem gemessenen Feeder (das 16-Wochen-
  Fenster schaffte 4.4 PW bei 254 Commits und 143.552+/24.818− Zeilen).
- **🔴 Auch die benannten Masterplan-Stränge übersteigen den Feeder:** 60–84 PW
  entsprechen ≈ 16.7–23.3 Quartalen bei 3.6 PW/Quartal.
- **🟡 Einzelstränge S2/S4 passen nicht in eine einzige Quartalswelle** (S2-Rest 7–10 PW,
  S4 10–16 PW > 3.6 PW); sie müssen in Quartalsscheiben mit messbarem Ledger-Delta zerlegt
  werden. S3 (4–6 PW) liegt knapp darüber.
- **🔧 Empfehlung (P3):** genau eine Zeitachse (Masterplan-Wellen), Welle ≤ 1
  Quartal (Budget ≤ 3.6 PW), Überschuss explizit zurückstellen und im Register
  als Fach-Backlog führen. Jede Phasenzeile trägt Aufwand + Ledger-Delta
  (`docs/status/capability-matrix.md`).
