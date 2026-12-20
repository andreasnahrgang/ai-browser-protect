<!-- doc-face: evidence -->

# Vorstandsskill – Zeiger auf Skill-Repo und Entwicklungsplan

Dieses Dokument verweist auf den quelloffenen Skill „Vorstandsskill", der aus
dem Vorgehen dieses Repos entstanden ist. Der Skill schreibt Management-Dokumente
(Executive Summaries, Vorstands- und CTO-Berichte, Varianten-Überblicke,
Partner-Leitfäden) in einfacher Sprache, belegt jede Aussage mit einer Quelle aus
dem Repository und hält die Produktnamen unverändert.

## Quellen

| Gegenstand | Ort |
|---|---|
| Skill-Repository (öffentlich) | https://github.com/andreasnahrgang/vorstandsskill |
| Skill-Definition | `skills/vorstandsskill/SKILL.md` im Skill-Repository |
| Entwicklungsplan (dieses Repo) | `docs/plans/vorstandsskill-entwicklungsplan.md` |
| Beispiel-Output (fiktives Produkt) | `skills/vorstandsskill/assets/beispiel-executive-summary.md` im Skill-Repository |
| Testfälle | `skills/vorstandsskill/evals/evals.json` im Skill-Repository |

## Installation (Nutzer- und Team-Setup)

Das Skill-Repo ist privat. Zugang wird je Partner auf Anfrage freigegeben; die
Übergabe an Geschäftspartner regelt der Plan
`docs/plans/vorstandsskill-partnerfreigabe.md`.

```bash
npx -y skills@latest add andreasnahrgang/vorstandsskill -g --skill 'vorstandsskill' -a codex claude-code github-copilot opencode -y
```

Manuelle Variante: Verzeichnis nach `~/.agents/skills/vorstandsskill` legen und
von dort nach `~/.claude/skills/` sowie `~/.config/opencode/skills/` verlinken.
Für Partner ohne Repo-Zugang: Paket mit Prüfsumme, Installationsanleitung in
`docs/management/vorstandsskill-partner-installationsanleitung.md`.

## Adapter für dieses Repository

| Bereich | Vorgabe |
|---|---|
| Faktenquellen | `docs/strategy/produktvarianten.md` (Wahrheit zu Varianten und Status), `docs/management/claim-matrix.md` (belegbare Aussagen), `docs/adr/` (Entscheidungen und Rangfolge), `README.md` + `IMPRESSUM.md` (Produkt und Urheber), Statusdokumente unter `docs/status/` |
| House-Style | Dokumentsprache Deutsch; jede Markdown-Datei beginnt mit doc-face-Marker (ADR 0013); Gate `node scripts/check-docs.js` muss grün sein; Ablage unter `docs/management/`; Produktnamen bleiben unverändert |
| Beispiel | `docs/management/executive-summary-einfach.md` als Haus-Beispiel |

Der Skill-Kern bleibt domänenneutral; dieser Adapter ist der dünne, repo-lokale Layer nach `references/agenten-portabilitaet.md` §5 des Skills.

## Abgrenzung

Der Skill ist domänenneutral: er enthält keine Produktnamen, keine Zahlen und
keine Aussagen über dieses Produkt. Das Beispiel-Asset nutzt ein erfundenes
Produkt, damit der Skill ohne Abhängigkeit von diesem Repository weiterverwendet
werden kann. Der Lizenz- und Namenshinweis des Skill-Repositories gilt für das
Skill-Repository, nicht für dieses Produkt.

## Stand

20. Dezember 2026. Skill-Version 1.0.0 (Tag auf Commit `c419e36`, Repo privat;
verschoben nach NOTICE-Korrektur und SVG-Fix der Beispiel-Grafik — kein Partner
hatte ein früheres Tag).
Neun Testfälle (drei adversarial neu: fehlende Fakten, widersprüchliche Quellen,
englischer Request). Grafik-Fähigkeit: eine erklärende SVG je Idee (Phase 4b) mit
Label-Check-Skript. Zweites optionales Skript `check-output.mjs` (verbotene
Werbe-/Sicherheitsaussagen, Quellen-Präsenz, Zeilen-Budget). Trigger-Eval-Set mit
20 Abfragen (automatischer Optimierungs-Loop optional). Mini-CI auf GitHub Actions
(3 Runs success). Iteration 3: 10 Läufe, Erwartungen 26/26 vs. 26/26, mechanisch
5/5 vs. 3/5 (Quellen-Disziplin als trennendes Signal). Benchmark und Review-HTML
im Workspace `~/Github/vorstandsskill-workspace/iteration-3/`.
