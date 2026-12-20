<!-- doc-face: internal -->

# Vorstandsskill — Plan: Trigger-Optimierung und Eval-Schärfung

Stand: 20. Dezember 2026 (aktualisiert) · Bezug: Skill-Repo `andreasnahrgang/vorstandsskill`
(privat), Version 1.0.0 auf Commit `c419e36`. Teil A ist umgesetzt (Commits
`ac64131`, `acd695a` im Skill-Repo, `c25faa2`/`afd9d1f` hier): Iteration 4
lief mit 23/23 vs. 23/23 Erwartungen — die Quellen-Erwartung trennt nicht,
sie sichert ab (Guardrail).

## 1. Ziel

1. Die Trigger-Zuverlässigkeit des Skills messbar machen: löst die Beschreibung
   den Skill bei den 20 Abfragen aus, bei denen er ausgelöst werden soll — und
   nicht bei den zehn, bei denen er nicht soll?
2. Die Quellen-Disziplin als
   explizite Erwartung in alle Testfälle heben — damit sie in jedem künftigen
   Lauf geprüft und gegraded wird, nicht nur vom Skript. Ergebnis aus
   Iteration 4: die Erwartung trennt nicht (auch Baselines liefern
   Quellenabschnitte), aber sie sichert künftig ab.

## 2. Teil A — „Quellen"-Erwartung in alle Testfälle

**Status (20.12.2026): erledigt** — Commits `ac64131`/`acd695a` (Skill-Repo),
Iteration 4 mit 23/23 vs. 23/23 bestanden, Benchmark 100 %/100 %; Regex-Lücken
des Skripts (`## Quellen (Liefervermerk)`, `## Liefervermerk`) in `ab82985`
behoben.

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

**B0 Voraussetzungen — entfallen (20.12.2026).** Der automatisierte Loop des
skill-creator braucht die `claude`-CLI. Diese wurde auf Eigentümeranweisung
vom Rechner entfernt (Anbieter wird nicht vertrauenswürdig eingeschätzt;
Claude wird nur über das Web-Konto zu Testzwecken genutzt). Der automatisierte
Loop entfällt damit dauerhaft; Claude Code gilt als ausdrücklich ungetestet
und bleibt ungetestet. Übrig bleibt die manuelle Messung nach B5; benötigt
werden nur OpenCode-Sessions und das Query-Set unter
`skills/vorstandsskill/evals/trigger-evals.json` (20 Abfragen: 10 soll, 10
soll nicht).

**B1 Query-Set abnehmen.** Eigentümer sieht die 20 Abfragen einmal durch
(realistisch? Treffer tatsächlich nah dran?). Nachbesserungen vor dem Lauf,
nicht danach — die Messung ist nur so gut wie das Set.

**B2/B3 Automatisierter Lauf und Übernahme — entfallen.** Der `run_loop`
(skill-creator, `claude -p`) ist ohne die entfernte CLI nicht ausführbar und
wird nicht wieder eingerichtet. Eine über den Loop optimierte Description
(`best_description`, Tag `v1.0.1` aus dem Loop) gibt es damit nicht.

**B5 Manuelle Messung (einzige verbleibende Option).** Je Abfrage eine
OpenCode-Session mit installiertem Skill und der Abfrage als Prompt;
notieren, ob der Skill konsultiert wurde; Tabelle soll/soll-nicht ×
ausgelöst; gleiche Schwellwerte wie B4. Description dann von Hand
nachgeschärft und als Version 1.0.1 übernommen. **Ausführung nur auf
Anweisung des Eigentümers.**

**B4 Done-Kriterien (für die manuelle Messung).** Trigger-Rate über alle 20
Abfragen: soll ≥ 9/10 und soll-nicht ≥ 8/10; ggf. nachgeschärfte Description
in SKILL.md übernommen; CI grün; Tag `v1.0.1`.

## 4. Reihenfolge und Aufwand

| Schritt | Aufwand | Status |
|---|---|---|
| A1+A2 | 30 Minuten | erledigt (20.12.2026) |
| A3 Iteration 4 | ca. 1 Stunde | erledigt (20.12.2026) |
| B1 Query-Set-Abnahme | 15 Minuten | vor B5, mit Eigentümer |
| B0/B2/B3 Loop | — | entfallen (claude-CLI entfernt) |
| B5 manuelle Messung | ca. 2 Stunden | nur auf Anweisung |

Teil A ist erledigt. Für Teil B bleibt nur die manuelle Messung (B5); ihr
geht die Query-Set-Abnahme (B1) voraus.

## 5. Risiken

- **Überanpassung der Description** an die 20 Abfragen → Test-Split plus
  Sichtprüfung vor Übernahme (B3).
- **Trigger-Verhalten hängt am Modell** → manuelle Messung in den tatsächlich
  genutzten OpenCode-Sessions; bei Modellwechsel später einmal nachmessen.
- **Alte Iterationen werden unvergleichbar** → Neuerungen nur in neue
  Iterationen (A2).

## 6. Was bewusst nicht geplant ist

- PDF-Bau als Teil des Loops (bleibt Umgebungs-Werkzeug, kein Skill-Bestandteil).
- Weitere Dokumenttypen ohne echten Anlass.
- Logo/Branding-Grafiken (der Skill liefert erklärende Grafiken, keine Deko).

## 7. Nächster Schritt

Teil A ist erledigt (20.12.2026). Teil B: Der automatisierte Loop entfällt
dauerhaft (claude-CLI auf Eigentümeranweisung deinstalliert; Claude Code
bleibt ausdrücklich ungetestet). Einzige Option ist die manuelle Messung
nach B5 — Ausführung nur auf Anweisung des Eigentümers.
