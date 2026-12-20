<!-- doc-face: internal -->

# Vorstandsskill — Plan: Trigger-Optimierung und Eval-Schärfung

Stand: 20. Dezember 2026 · Bezug: Skill-Repo `andreasnahrgang/vorstandsskill`
(privat), Version 1.0.0 auf Commit `9edcd21`; Iteration 3 abgeschlossen
(Erwartungen 26/26 vs. 26/26; mechanisch 5/5 vs. 3/5 — Quellen-Disziplin ist das
trennende Signal).

## 1. Ziel

1. Die Trigger-Zuverlässigkeit des Skills messbar machen: löst die Beschreibung
   den Skill bei den 20 Abfragen aus, bei denen er ausgelöst werden soll — und
   nicht bei den zehn, bei denen er nicht soll?
2. Die Quellen-Disziplin, die in Iteration 3 nur mechanisch sichtbar wurde, als
   explizite Erwartung in alle Testfälle heben — damit sie in jedem künftigen
   Lauf geprüft und gegraded wird, nicht nur vom Skript.

## 2. Teil A — „Quellen"-Erwartung in alle Testfälle

**A1 Erwartung ergänzen.** In `skills/vorstandsskill/evals/evals.json` erhält
jedes der neun Evals eine explizite Erwartung (wortgleich, damit sie zählbar
ist): „Quellen bzw. ein Liefervermerk sind vorhanden." Ausnahmen in der
Formulierung, nicht im Wesen: Eval 6 (Grafik): „Das Dokument nennt seine
Faktenquellen (z. B. im Lieferhinweis)." Eval 9 (englisch): „A Sources or
Delivery note section is present." Vorher prüfen, welche Evals die Erwartung
bereits tragen (Eval 7 und 8 haben sie bereits; bei Eval 4 ist sie nur implizit
über den Lieferhinweis enthalten, Eval 9 nur als Inhaltsregel).

**A2 Vergleichbarkeit sichern.** Contributing-Regel im Skill-Repo ergänzen:
Neue Erwartungen gelten ab der nächsten Iteration; abgeschlossene Iterationen
im Workspace werden nicht zurückportiert. Sonst sind alte und neue Läufe nicht
mehr vergleichbar.

**A3 Iteration 4 als Stichprobe.** Drei Evals (1, 5, 9) × mit/ohne Skill =
sechs Läufe, gleiche Abläufe wie Iteration 3 (doc-writer-Subagenten, Grading
per Erwartung + mechanischem Check). Misst, ob die neue Erwartung mit Skill
zuverlässig erfüllt wird und wie die Baselines darauf reagieren.

**A4 Done-Kriterien.** Alle neun Evals tragen die Erwartung; JSON valide; CI
grün; Iteration-4-Bericht mit Pass-Raten je Konfiguration liegt im Workspace.

## 3. Teil B — Automatischer Trigger-Loop

**B0 Voraussetzungen prüfen.** Der Loop des skill-creator braucht die
`claude`-CLI (`claude -p`). Prüfen: `which claude`. Fehlt sie, greift der
manuelle Fallback B5. Außerdem nötig: python3, skill-creator unter
`~/.agents/skills/skill-creator`, Query-Set liegt unter
`skills/vorstandsskill/evals/trigger-evals.json` (20 Abfragen: 10 soll, 10
soll nicht).

**B1 Query-Set abnehmen.** Eigentümer sieht die 20 Abfragen einmal durch
(realistisch? Treffer tatsächlich nah dran?). Nachbesserungen vor dem Lauf,
nicht danach — die Messung ist nur so gut wie das Set.

**B2 Lauf.**

```bash
cd ~/.agents/skills/skill-creator
python3 -m scripts.run_loop \
  --eval-set ~/Github/vorstandsskill/skills/vorstandsskill/evals/trigger-evals.json \
  --skill-path ~/Github/vorstandsskill/skills/vorstandsskill \
  --model <Primärmodell der eigenen Sessions> \
  --max-iterations 5 --verbose
```

Im Hintergrund laufen lassen (1–2 Stunden). Der Loop teilt das Set 60/40 in
Trainings- und Test-Split, misst je Abfrage drei Läufe, verbessert die
Beschreibung bis zu fünf Mal und wählt die beste per Test-Score (Schutz vor
Überanpassung). Ergebnis: `best_description` plus HTML-Report.

**B3 Übernehmen.** `best_description` in die SKILL.md-Frontmatter; Sichtprüfung
der vorgeschlagenen Beschreibung (kein Trigger-Wortsalat, keine heraufgesetzten
Versprechen); Changelog-Eintrag 1.0.1; CI grün; Tag `v1.0.1`; Stand-Zeile in
`docs/management/vorstandsskill.md` nachziehen.

**B5 Fallback ohne claude-CLI.** Manuelle Messung: je Abfrage eine Session mit
installiertem Skill und der Abfrage als Prompt; notieren, ob der Skill
konsultiert wurde; Tabelle soll/soll-nicht × ausgelöst; gleiche Schwellwerte
wie B4. Beschreibung dann von Hand nachgeschärft.

**B4 Done-Kriterien.** Trigger-Rate auf dem Test-Split: soll ≥ 9/10 und
soll-nicht ≥ 8/10; Beschreibung in SKILL.md übernommen; CI grün; Tag `v1.0.1`.

## 4. Reihenfolge und Aufwand

| Schritt | Aufwand | Wann |
|---|---|---|
| A1+A2 | 30 Minuten | sofort |
| A3 Iteration 4 | ca. 1 Stunde | direkt danach |
| B0+B1 | 15 Minuten | nach Freigabe |
| B2 Loop | 1–2 Stunden Laufzeit | danach, Hintergrund |
| B3 | 30 Minuten | nach Loop-Ende |

Teil A zuerst: billig, sofort wirksam, unabhängig vom Loop. Teil B danach —
die Messung hat nur Sinn mit der finalen Description-Grundlage.

## 5. Risiken

- **Überanpassung der Description** an die 20 Abfragen → Test-Split plus
  Sichtprüfung vor Übernahme (B3).
- **Trigger-Verhalten hängt am Modell** → mit dem Primärmodell messen, das die
  Sessions tatsächlich nutzen; bei Modellwechsel später einmal nachmessen.
- **Alte Iterationen werden unvergleichbar** → Neuerungen nur in neue
  Iterationen (A2).

## 6. Was bewusst nicht geplant ist

- PDF-Bau als Teil des Loops (bleibt Umgebungs-Werkzeug, kein Skill-Bestandteil).
- Weitere Dokumenttypen ohne echten Anlass.
- Logo/Branding-Grafiken (der Skill liefert erklärende Grafiken, keine Deko).

## 7. Nächster Schritt

Teil A (A1–A3) freigeben — Umsetzung autonom in einer Stunde. Teil B (B0–B3)
nach separater Freigabe wegen Laufzeit.
