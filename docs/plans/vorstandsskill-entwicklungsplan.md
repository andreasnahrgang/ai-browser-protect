<!-- doc-face: internal -->
> Interner Arbeitsplan — beschreibt Ziele und Schritte, nicht den Ist-Zustand des Produkts.
# Vorstandsskill — Entwicklungsplan

Stand: 17.12.2026 · Verfasser: Principal Reviewer · Status: **Entwurf zur Freigabe**

## 1. Ziel in einem Satz

Ein Skill, der aus belegten Fakten eines Repos ein Management-Dokument in einfacher Sprache
erzeugt (Executive Summary, Varianten-Übersicht, Company-Secrets-Erklärung, Partner- und
Vertriebsunterlagen) und dabei weder Behauptungen erfindet noch Fachjargon stehen lässt —
portabel für OpenCode, Claude Code, Codex, GitHub Copilot und jeden Agenten, der
`SKILL.md` versteht.

## 2. Ausgangslage (belegt)

| Beleg | Was er zeigt |
|---|---|
| `docs/management/executive-summary.md` | Tiefenreferenz: Aufbau, Belegdisziplin, Zahlen, Grenzen |
| `docs/management/executive-summary-einfach.md` | **Musterfall** des Ziels: Laien-/12-Jährigen-Sprache, fünf Produktnamen, Company Secrets, Offline-Begründung |
| `docs/management/executive-summary-ceo.md`, `-cto.md` | Varianten desselben Inhalts für andere Adressaten |
| `docs/management/company-secrets-faq.md`, `-partner-guide.md`, `-worksheet.md`, `-workshop.md` | Weitere Dokumenttypen derselben Familie |
| `docs/strategy/produktvarianten.md` | Kanonische Variantenliste (V1–V4 + KI Blocker) mit Status und Zielgruppe |
| `docs/adr/0013-doc-face-declaration.md` | Pflicht zur Zweckdeklaration in Zeile 1 jedes Doku-Files (`internal` / `external` / `evidence`) |
| `docs/adr/0017-produktfamilie-gateway-variante.md` | Produktfamilie statt Einzelprodukt — Grundlogik des Skill-Inhalts |
| `scripts/check-docs.js` | CI-Gate: doc-face-Pflicht, Link-Regeln, Wort-Guard für `external`-Dokumente |
| `IMPRESSUM.md` | Urheber und Projektleitung (DFKI, DSA, Prof. Dr. Sebastian Vollmer) — Quelle für „wer hat es geschrieben" |
| `docs/adr/0009-license-apache-2.md` | Open-Source-Entscheidung: öffentlicher Kern Apache-2.0, Enterprise-Schicht separat |
| `~/.agents/skills/skill-creator/SKILL.md` | Format- und Prozessstandard für Skills (Frontmatter, `references/`, `evals/`, Iteration) |
| `~/.agents/skills/mir-skills-install/SKILL.md` | Verteilungsweg in die Community: `npx -y skills@latest add <repo> -g --skill '*' -a codex claude-code github-copilot opencode -y` |

## 3. Der Skill: welche Fähigkeiten

| ID | Fähigkeit | Ergebnis |
|---|---|---|
| C1 | Executive Summary in einfacher Sprache | Ein Markdown-Dokument, das ein Zwölfjähriger ohne Vorwissen versteht |
| C2 | Varianten-Übersicht | Je Variante: was sie tut, welcher Vorteil entsteht, wer sie nutzt |
| C3 | Company Secrets / geistiges Eigentum | Das Herzstück als roter Faden, nicht als Nebenabschnitt |
| C4 | Nutzer- und Vorteilsbegründung | Welche Unternehmen warum — Datenschutz-Risiko als Kaufkriterium |
| C5 | Vertraulichkeit / Offline | Lokal statt zentral; Betriebsrat, Gewerkschaft, Audit |
| C6 | Belegprüfung | Jede Zahl, jede Datumsangabe, jede Zustandsaussage zeigt auf eine Quelle im Repo |
| C7 | Varianten-Ausgabe | Auf Wunsch PDF/DOCX aus dem Markdown (offen: Werkzeug) |

## 4. Dokumenttypen-Matrix

| Dokument | Adressat | Sprache | Länge | Belegtiefe |
|---|---|---|---|---|
| Executive Summary (einfach) | Laien, Kunden, Gremien | 12-Jährigen-Niveau | 2–4 Seiten | jede Behauptung mit Quelle |
| Executive Summary (CEO) | Geschäftsführung | Management-Sprache | 3–5 Seiten | Zahlen + Beleg |
| Executive Summary (CTO) | Technische Leitung | Fachsprache erlaubt | 5–8 Seiten | Code/Test/ADR |
| Varianten-Übersicht | Vertrieb, Partner | einfach | 1–2 Seiten | Produktnamen + Status |
| Partner-Leitfaden | Partner | einfach + Arbeitsschritte | 3–6 Seiten | Schritte + Prüfpunkte |
| Worksheet / Workshop | Interne Umsetzung | Arbeitsanweisung | 2–4 Seiten | Fragen + erwartete Antworten |

Regel: Ein Dokumenttyp = ein Adressat = eine Sprechtiefe. Mischen von Fachbegriffen ohne
Erklärung ist der häufigste Fehler und wird im Selbsttest abgewiesen.

## 5. Schritt-für-Schritt-Umsetzung

| # | Schritt | Ergebnis | Prüfung nach dem Schritt |
|---|---|---|---|
| 1 | **Skelett anlegen**: Verzeichnis `vorstandsskill/` mit `SKILL.md`, `references/`, `assets/`, `evals/`; Name und Slug festlegen | Skill-Gerüst existiert | `SKILL.md` wird von einem Agenten geladen und angezeigt |
| 2 | **Frontmatter schreiben**: `name`, `description` (pushy formuliert, mit Auslösephrasen: „Executive Summary", „Vorstandsbericht", „einfache Sprache", „Partner-Leitfaden", „Was kann das Produkt" und Varianten der Formulierung) | Skill wird zuverlässig ausgelöst | Trigger-Test mit 8–10 realistischen Prompts (siehe 7.) |
| 3 | **`references/sprachregeln.md`**: Wortverbot außer Produktnamen, Satzlänge, „Vorteil"-Satzformat, keine Disclaimer-Sprache, Metaphern-Set (Sicherheitsmann, Tresor) | Sprachregeln schriftlich | 3 Textproben werden von einem Leser ohne Kontext verstanden |
| 4 | **`references/belegregeln.md`**: Quellenhierarchie (Code/ADR/Claim-Matrix vor Doku vor Aussage), Regeln zu Zahlen, Daten, Status, Variantennamen, Umgang mit unbelegten Angaben (nicht raten, „nicht belegt" markieren) | Belegregeln schriftlich | Gegencheck am Musterdokument: jede Zahl auffindbar |
| 5 | **`references/dokumenttypen.md`**: Bauplan je Dokumenttyp aus Abschnitt 4 inkl. Überschriftenfolge | Baupläne schriftlich | Bauplan gegen das Musterdokument geprüft |
| 6 | **`SKILL.md`-Workflow**: (1) Fakten sammeln → (2) Adressat und Dokumenttyp wählen → (3) Struktur aus Bauplan → (4) in einfacher Sprache formulieren → (5) Beleg- und Jargon-Selbsttest → (6) Ausgabe schreiben | Nutzbarer Skill | End-to-End-Lauf erzeugt ein vollständiges Dokument ohne Nacharbeit |
| 7 | **`references/agenten-portabilitaet.md`**: Ablageorte, Frontmatter-Regeln, Agenten-spezifische Eigenheiten, Fallback wenn nur `AGENTS.md` gelesen wird | Portabilitäts-Anleitung | Installation in OpenCode, Claude Code, Codex getestet (siehe 6.) |
| 8 | **`assets/`**: Vorlage Executive Summary (einfach) mit Platzhaltern | Kopierbare Vorlage | Vorlage erzeugt ohne Skill-Text eine brauchbare, wenn auch rohe Fassung |
| 9 | **`evals/evals.json`**: 4–5 Testprompts + Assertions, Baseline-Lauf ohne Skill | Messbare Abnahme | Benchmark: Passrate, Tokens, Dauer (Skill vs. ohne Skill) |
| 10 | **Community-Veröffentlichung**: eigenes öffentliches Repo mit `README.md`, `LICENSE` (Apache-2.0), `SKILL.md`, `references/`, `evals/`; Installationsanleitung je Agent | Verteilbares Paket | `npx -y skills@latest add <repo> -g --skill '*' -a codex claude-code github-copilot opencode -y` läuft durch |
| 11 | **Iteration**: Feedback aus der Prüfung einarbeiten, Description optimieren, Version 1.0 veröffentlichen | Freigegebene Version | Abnahmekriterien aus 8. vollständig erfüllt |

Reihenfolge-Folgerung: Schritt 1–2 ohne 3–5 nicht testbar (der Skill wüsste nicht, was „einfache
Sprache" heißt). Schritt 10 setzt Schritt 9 voraus, weil eine Community-Version ohne Testevidenz
nicht verteidigbar ist.

## 6. Ablage und Portabilität

| Agent | Ablage | Beleg |
|---|---|---|
| Kanonisch (Quelle der Wahrheit) | `~/.agents/skills/vorstandsskill/` | belegt: `~/.claude/skills/incur` → `../../.agents/skills/incur` |
| OpenCode (global) | `~/.config/opencode/skills/vorstandsskill/` | belegt: vorhandene Skills dort mit `SKILL.md` |
| OpenCode (projektlokal) | `.opencode/skills/vorstandsskill/` | im Source der App noch zu verifizieren |
| Claude Code | `~/.claude/skills/vorstandsskill/` (Symlink auf `~/.agents/skills/`) | belegt: Symlink-Muster vorhanden |
| Codex / Copilot | via `npx skills add … -a codex github-copilot` | belegt: `mir-skills-install` |
| Generisch | `SKILL.md` mit `name` + `description` | Format ist agentenübergreifend Standard |

Regel: Formatkonformität entsteht durch das `SKILL.md`-Format selbst (Frontmatter `name`,
`description`, Body, `references/`, `assets/`, `evals/`). Kein Agenten-Sondercode, keine
proprietären Verzeichnisse, keine Plugin-API.

## 7. Testfälle (Schritt 9)

| # | Prompt (sinngemäß) | Erwartung | Assertions (prüfbar) |
|---|---|---|---|
| T1 | „Schreibe eine Executive Summary für unsere Geschäftsführung in einfacher Sprache, die ein 12-Jähriger versteht. Erkläre die Produktvarianten und Company Secrets." | Ein Dokument mit Varianten, Company Secrets, Vorteil je Variante | 5 Produktnamen vorhanden · je Variante ein Vorteil-Satz · kein unerklärter Fachbegriff · Company Secrets als Herzstück vorhanden |
| T2 | „Erkläre unserem Kunden, was das Produkt kann und welcher Betriebsrat-/Datenschutz-Einwand entsteht." | Kundentext mit Offline-Begründung | lokale Verarbeitung erklärt · kein Datenabfluss an Dritte · Audit nachprüfbar |
| T3 | „Fasse den aktuellen Stand für die CEO zusammen." | CEO-Fassung mit Zahlen | jede Zahl mit Quelle · keine Behauptung ohne Beleg · Status korrekt (kein „fertig" für Unfertiges) |
| T4 | „Mach eine Übersicht, welche unserer Produkte was können." | Varianten-Übersicht | Tabelle oder Liste je Variante · Vorteil je Variante · Zielgruppe |
| T5 | „Schreibe einen Partner-Leitfaden zum Ausrollen." | Arbeitsanleitung | Schrittfolge · Prüfpunkt je Schritt · keine internen Zahlen ohne Beleg |

Baseline: derselbe Prompt ohne Skill. Auswertung: Passrate, Tokens, Dauer — plus menschliche
Bewertung „versteht ein Zwölfjähriger das?" (vier-Augen: eine fachkundige Person, eine Person
ohne Vorwissen).

## 8. Abnahmekriterien (Definition of Done)

1. Der Skill erzeugt aus einem Repo ohne Nacharbeit ein vollständiges Dokument aus Abschnitt 4.
2. Kein unerklärter Fachbegriff außer den Produktnamen (Selbsttest im Workflow, Schritt 5).
3. Jede Zahl, jedes Datum, jede Zustandsaussage ist auf eine Quelle zurückführbar.
4. Der Auslöser greift bei realistischen Phrasen und greift nicht bei Nachbartreffen (z. B. „poste einen Tweet").
5. Installation und Aufruf funktionieren in OpenCode, Claude Code und Codex.
6. `node scripts/check-docs.js` bleibt im Produkt-Repo grün; keine externe Datei verlinkt auf interne.
7. README mit Zweck, Beispielaufruf, Installation je Agent, Lizenz.

## 9. Risiken und Gegenmaßnahmen

| Risiko | Gegenmaßnahme |
|---|---|
| **Wahrheitskonflikt**: „ohne Disclaimer" vs. belegte, nicht überzogene Aussagen | Entschieden (F4): keine Grenzen-Sätze im Fließtext, aber Belegpflicht und die Unterscheidung „fertig / in Arbeit" bleiben. Der Skill erzwingt Wahrheit über die Belegprüfung, nicht über Disclaimer-Sätze. |
| **Fachjargon sickert ein** (z. B. „Laplace", „Hash-Kette") | Wort-Gate im Selbsttest; Beispiele statt Definitionen; Produktnamen ausgenommen |
| **Überanpassung auf ein konkretes Produkt-Repo** | Entschieden (F1): Skill-Kern bleibt domänenneutral, Produkt-Repo-Dokumente nur als Beispiel-Datei |
| **Falsche Behauptungen durch Halluzination** | Quellenzwang + „nicht belegt"-Markierung statt Raten |
| **Pflegeaufwand der Community-Version** | Referenzen getrennt von `SKILL.md`; Versionierung; Beitragshinweise im README |

## 10. Entscheidungen und offene Punkte

**Entschieden am 17.12.2026:**

| # | Frage | Entscheidung | Folge für den Bau |
|---|---|---|---|
| **F1** | Geltungsbereich | **Domänenneutral + Muster aus dem Produkt-Repo als Beispiel** | `references/` enthält keine Produktnamen; die Beispiel-Dokumente aus dem Produkt-Repo liegen als Beispiel-Datei (`assets/beispiel-executive-summary.md`) und im Repo, nicht im Skill-Kern |
| **F4** | „Ohne Disclaimer" | **Keine Grenzen-Sätze im Text, Belegpflicht bleibt** | Der Workflow verbietet Einschränkungs-, Rechts- und Marketing-Disclaimer im Fließtext; Wahrheitsregeln (fertig vs. in Arbeit, belegte Zahlen) bleiben Pflicht und werden über die Belegprüfung erzwungen, nicht über Fließtext-Sätze |

**Noch offen:** keine — alle Entscheidungen sind am 17.12.2026 gefallen.

| # | Frage | Entscheidung | Folge für den Bau |
|---|---|---|---|
| **F2** | Slug des Skills | **`vorstandsskill`** (Slug = `name` im Frontmatter; Anzeigename „Vorstandsskill") | Kein Slug-Wechsel nötig; die `description` trägt deutsche und englische Auslösewörter für die Community-Discovery |
| **F3** | Ausgabeumfang | **Nur Markdown in v1.0**; PDF/DOCX nicht bündeln | C7 fliegt aus v1.0 raus; der SKILL.md nennt nur, dass die Umgebung ihren vorhandenen Konverter nutzt. Gebündelte PDF-Strecke (z. B. pandoc) als v1.1 mit dokumentierter Tool-Voraussetzung |
| **F5** | Community-Trennung | **Öffentliche Version ohne DFKI-Zahlen, -Namen und -Logo**; das reale Beispiel-Dokument bleibt intern im Produkt-Repo | Beispiel-Asset mit erfundenem Produkt und Beispiel-Quellpfaden; kein „Privacy Guardrail" im öffentlichen Beispiel (`NOTICE`: Name und Logo nicht unter Apache-2.0) |
| **F6** | Ablage | **Quelle ist ein eigenes öffentliches Repo**; Installation nach `~/.agents/skills/` plus Symlink nach `~/.claude/skills/` und `~/.config/opencode/skills/`. Im Produkt-Repo bleiben nur der Plan und ein Zeiger | Kein Skill-Code im release-gekoppelten Produkt-Repo (SBOM, signierte Artefakte, Claim-Matrix-Gate) |

## 11. Aufwand

- Schritte 1–9 (Skill bauen und messen): rund 1–2 Stunden Agent-Zeit plus eine Review-Runde
  mit dem Eigentümer; der menschliche Aufwand ist die inhaltliche Abnahme der Beispieldokumente.
- Schritt 10 (Community): rund 30–60 Minuten für Repo, README und Lizenz.
- Fortlaufend: Pflege von `references/` bei Produktänderungen; das ist der einzige wiederkehrende Aufwand.

## 12. Ergebnis Iteration 1 (Eval-Lauf, 17. Dezember 2026)

Setup: vier Testfälle (T1, T2, T4, T5) mit je einem Lauf mit und ohne Skill, also acht
Läufe; jeder Lauf wurde gegen die Erwartungsliste aus `evals.json` bewertet.
Ablage: `~/Github/vorstandsskill-workspace/iteration-1/` mit `benchmark.json`,
`benchmark.md` und der Review-Ansicht `review.html`.

| Testfall | mit Skill | ohne Skill |
|---|---|---|
| T1 Executive Summary | 9/9 (1,00) · 205 Zeilen | 9/9 (1,00) · 82 Zeilen |
| T2 Kunde und Betriebsrat | 5/5 (1,00) · 67 Zeilen | 5/5 (1,00) · 60 Zeilen |
| T4 Vertriebsübersicht | 5/5 (1,00) · 90 Zeilen | 5/5 (1,00) · 35 Zeilen |
| T5 Partner-Leitfaden | 5/5 (1,00) · 203 Zeilen | 5/5 (1,00) · 163 Zeilen |
| Gesamt | 24/24 | 24/24 |

Befunde:

1. Die Erwartungslisten trennen nicht. Beide Konfigurationen bestehen alle Prüfpunkte.
   Gemessen wird damit nur formale Erfüllung, nicht die Wirkung des Skills.
2. Der Unterschied liegt in Vollständigkeit und Struktur: mit Skill liefern alle Läufe
   je Variante „Was + Vorteil + Wer nutzt sie", einen Quellenanhang und einen
   Ablieferungsvermerk; ohne Skill fehlen diese Teile (T1: 82 statt 205 Zeilen).
3. Offener Punkt: T4 verlangt „eine halbe Seite", das Dokument mit Skill hatte 90 Zeilen
   und dreifach redundante Darstellung (Tabelle, Einzelabschnitte, Zuordnungsliste).

Maßnahmen daraus:

- Umgesetzt: Längen-Disziplin in `references/dokumenttypen.md` (benannte Länge ist ein
  Budget: eine Seite rund 40 Zeilen bzw. 350 Wörter; Tabelleninhalt wird nicht in
  Prosa wiederholt) und ein zusätzlicher Punkt im Structure-Check von `SKILL.md`.
- Umgesetzt: Testfixtures in `evals.json` ohne DFKI-Namen und -Zahlen (Entscheidung F5)
  sowie der Hinweis, dass die Pfadnamen Bezeichner des Beispiel-Repositories sind.
- Geplant (nächste Iteration): Prüfpunkte, die Wirkung messen (Länge, Vollständigkeit,
  Belegtiefe), Blindvergleich nach `agents/comparator.md`, Testfall T3 (CEO-Stand).

Nicht gemessen: Token- und Laufzeitvergleich; das Harness liefert pro Subagent-Lauf
keine Token- und Zeitdaten. Die Längenwerte oben sind Zeilenzahlen der erzeugten
Markdown-Dateien.

### 12.1 Iteration 2 (Längen-Regel)

Kontrolllauf für Testfall T4 mit der neuen Längen-Disziplin, gleiche Erwartungsliste:

| Testfall | mit Skill (Iteration 1) | mit Skill (Iteration 2) | ohne Skill |
|---|---|---|---|
| T4 Vertriebsübersicht | 5/5 · 90 Zeilen | 5/5 · 27 Zeilen | 5/5 · 35 Zeilen |

Ergebnis: Die Längen-Regel greift. Statt Tabelle, Einzelabschnitten und Zuordnungsliste
dreifach nebeneinander enthält das Dokument Tabelle und Zuordnungszeilen mit
Quellenhinweis — 27 Zeilen für die verlangte halbe Seite. Die Erwartungen bleiben
vollständig erfüllt (5/5). Der Skill-Stand ist im Skill-Repo unter `d24ecba`
veröffentlicht.

## 13. Abschluss 2026-12-20 (P1–P3)

| Befund | Status |
|---|---|
| P1 (1) Selbstbeschreibung/Widerspruch | erledigt: `SKILL.md`/README/`agenten-portabilitaet`: Kern ohne Tools, zwei optionale Node-Skripte, ohne Node überspringen |
| P1 (2) Versionierung | erledigt: README-Changelog 0.2.0 + 1.0.0, C7-Zeile, Layout-Baum, „nine prompts“ |
| P1 (3) Versions-Tag | erledigt: `v1.0.0` auf `c419e36` (nach NOTICE- und SVG-Fix verschoben), Plan D3 angepasst |
| P1 (4) Doku-Zeiger veraltet | erledigt: Stand 2026-12-20 |
| P2 (5) Iteration 3 | erledigt: 10 Läufe |
| P2 (6) scriptbare Checks | erledigt: `check-output.mjs`: Forbidden Claims, Quellen-Präsenz, Zeilen-Budget; dient als mechanischer Guardrail (die Iteration-3-Diskriminanz entpuppte sich teils als Skript-Artefakt, siehe unten) |
| P2 (7) Timing | nicht messbar: Host liefert keine Metriken; dokumentiert |
| P2 (8) adversariale Evals | erledigt: Evals 7–9 (fehlende Fakten, widersprüchliche Quellen, englischer Request); alle bestanden, Eval 9 nach Regel-Fix im Kontrolllauf 6/6 |
| P2 (9) Skript-Blindflecken | erledigt: tspan-Support, shortcut-Kommentar, Fixture `beispiel-grafik.svg` |
| P3 (10) Grafik-Trigger | erledigt: Description ergänzt, `trigger-evals.json` mit 20 Queries angelegt; automatischer Trigger-Loop optional später |
| P3 (11) Projekt-Adapter | erledigt: Abschnitt in `docs/management/vorstandsskill.md` |
| P3 (12) englische Jargon-Tabelle | erledigt |
| P3 (13) PDF-Lieferweg | erledigt: Phase-6-Bullet „Umgebungs-PDF-Tool nutzen, sonst Markdown“ |
| P3 (14) Entscheidungsvorlage | erledigt: 8. Dokumenttyp, §2.8 |
| P3 (15) Mini-CI | erledigt: `.github/workflows/check.yml`; 3 Runs success |

**Iteration 3 im Detail.** 10 Läufe (5 Evals × mit/ohne Skill). Erwartungen mit Skill
26/26 (nach Kontrolllauf), ohne Skill 26/26. Mechanisch: mit Skill 5× bestanden, ohne
Skill sind eval-4 und eval-6 ohne Quellenangabe durchgefallen. eval-9 im ersten Lauf
5/6 (Abkürzungen/Lizenznamen nicht bei Erstnennung erklärt), nach Regel-Fix
(`3b35f84`) Kontrolllauf 6/6. Lernsatz: Erwartungslisten trennen schwach, die
Quellen-Disziplin des Skills trennt stark.

**Iteration 4 (Quellen-Erwartung, nach Freigabe von Teil A).** Die Erwartung
„Quellen bzw. ein Liefervermerk sind vorhanden“ steht jetzt wortgleich in allen
neun Testfällen (Evals 7/8 trugen sie bereits; Commits `ac64131`, `acd695a`).
Stichprobe Evals 1, 5, 9 × mit/ohne Skill = 6 Läufe. Ergebnis nach fairem
Grading: mit Skill 23/23 Erwartungen, ohne Skill 23/23 — die Erwartung trennt
in dieser Runde nicht, weil auch die Baselines Quellenabschnitte liefern.
Wichtige Korrektur: Die beiden Iteration-3-Baseline-Funde („keine Quellen“,
Exit 1) waren ein Skript-Artefakt — die Abschnitte „## Quellen
(Liefervermerk)“ und „## Liefervermerk“ wurden von `check-output.mjs` nicht
erkannt. Regex-Fix in `ab82985` (Präfix-Matching statt End-Anker,
„Liefervermerk“ als Stichwort, Bullet-mit-Bold-Muster); danach bestanden alle
sechs Iteration-4-Outputs den mechanischen Check, Negative-Tests blieben
Exit 1. Ehrliches Fazit: Die Quellen-Erwartung ist ein Guardrail (sichert
disziplinierte Läufe ab), kein Trennmesser auf diesen Läufen; sichtbare
Qualitätsunterschiede bleiben Struktur, Vollständigkeit und Grafik-Disziplin
(z. B. eval-1 mit Skill: zwei erklärende SVGs, ohne Skill: keine).


**Begriffskorrektur:** K1–K4 erledigt. K3 wurde am 20.12.2026 entschieden
(Copyright-Inhaber: Andreas Nahrgang; umgesetzt im Skill-Repo), siehe Bericht
`docs/management/bericht-begriffsklaerung-dfki-repo.md`. **Offen (Eigentümerentscheidung):**
nur noch D1/D2 (Partnerliste und Übergabevariante; Empfehlung in
`docs/plans/vorstandsskill-partnerfreigabe.md`). **Folgeplan:**
`docs/plans/vorstandsskill-trigger-evals-plan.md` (Teil A Quellen-Erwartung,
Teil B Trigger-Loop) angelegt; Umsetzung nach Freigabe.

**Release:** v1.0.0 (Tag auf Commit `c419e36`; nach NOTICE-Korrektur und SVG-Fix verschoben — kein Partner hatte ein früheres Tag), Skill-Repo privat.
