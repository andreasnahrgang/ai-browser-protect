# capability-truth-pass

Verify documentation capability claims against code. The skill harvests status
sentences, atomizes compound labels, runs read-only probes declared in a
claim-probe map, publishes a generated capability ledger, and installs a CI
guard against doc-code drift.

## Why it exists

One false sentence can travel further than any bug. In a real repository, a
status sentence saying "no typing or drag-and-drop interception" was copied
from one plan into nine documents — including a works-council briefing and a
partner sales overview — while the code already routed text drops through the
same review pipeline as paste. A later consolidation invented a "deliberate
boundary" that no ADR had ever decided and cited an enforcement-mode ADR as a
scope exclusion. No checker tested functional capability claims, so the
sentence survived review after review.

This skill makes that class of drift visible and repeatable:

- every claim has a single atom and expected truth value;
- every probe is a read-only file/dir/grep recipe;
- `unknown-audit` is a first-class verdict, never forced into pass/fail;
- top-layer docs reference the generated ledger instead of hand-writing status;
- the claim map itself is probed (R1 applies to the tooling too).

## Install as an OpenCode skill

Copy or symlink this directory into either skill location:

- **Project-specific:** `.opencode/skill/capability-truth-pass/`
- **Global:** `~/.config/opencode/skill/capability-truth-pass/`

The OpenCode skill loader reads `SKILL.md` (frontmatter `id`, `name`,
`description`). No dependencies are required for the checker (Node >= 18, ESM).

## Quick start

```sh
# 1. Copy the example map and point it at your repo
cp examples/privacy-guardrail-claim-probe-map.json claim-probe-map.json

# 2. Run the read-only probes
node scripts/check-capability-claims.mjs --map claim-probe-map.json --repo /path/to/repo

# 3. Write the drift report and the generated capability ledger
node scripts/check-capability-claims.mjs --map claim-probe-map.json --repo /path/to/repo \
  --report drift-report.md --matrix capability-matrix.md --doc-face evidence
```

Exit codes: `0` = no drift, `1` = drift found, `2` = structure/usage error.

### CLI options

| Option | Meaning |
|---|---|
| `--map <json>` | Claim-probe map (required). |
| `--repo <root>` | Repository root to probe read-only (required). |
| `--report <out.md>` | Write the Markdown drift report. |
| `--matrix <out.md>` | Write the generated capability ledger. |
| `--doc-face <face>` | Prepend `<!-- doc-face: <face> -->` to the matrix (for repos with a doc-face guard). |
| `--strict` | Also fail when a boolean claim lacks `evidence.verified: true`. |

`unknown-audit` claims always show as `AUDIT NEEDED` and never count as pass or
fail. `drift_docs` patterns must be absent after a fix; a match means the old
wrong claim is still present.

## Staging & publication

1. **Private in the repository.** Keep the skill under the repo's skill or
   tooling directory while the claim map is still repo-specific and the
   boundary wording is being reviewed.
2. **Partner handover via zip.** Share a versioned zip as an exclusive gift for
   critical testing (the "Vorstandsskill Variante C" model: a delivered skill
   that partners can run against their own code and return findings on). The
   archive contains the complete skill directory; nothing is published yet.
3. **Mature publication.** Once the schema and script are stable across more
   than one repo, move to a standalone public repository (Apache-2.0) and submit
   it to the OpenCode skill distribution. Do not publish before the probe
   vocabulary has survived partner feedback.

## Contributing

Partners extend the **claim vocabulary** (the probe maps), not the script:
send a PR with new claim entries, refined probe patterns, or fixed `drift_docs`
patterns. No code is needed. See [CONTRIBUTING.md](CONTRIBUTING.md) for the
recipe format and review rules. Every added claim must include primary evidence
with `verified: true` (or `expected: "unknown-audit"` with `verified: false`).

## Files

- `SKILL.md` — the eight rules and the six-step workflow (agent-facing).
- `schema/claim-probe-map.schema.json` — JSON Schema draft-07.
- `scripts/check-capability-claims.mjs` — Node >= 18, zero dependencies, read-only probe runner.
- `templates/` — capability matrix, drift report, retro ledger.
- `examples/` — 22-claim real-world map and the drag-and-drop retro-ledger case.

## Deutsche Kurzfassung

Dieser Skill prüft Fähigkeitsbehauptungen in der Dokumentation gegen den Code.
Er sammelt Statussätze aus Top-Layer-Dokumenten (Management-Zusammenfassungen,
README, Partner-/Rechts-/Betriebsratstexte), zerlegt Sammelbegriffe in atomare
Aussagen, führt ausschließlich lesende Proben aus einer deklarativen
Claim-Probe-Map aus, erzeugt ein generiertes Fähigkeits-Ledger und verankert
einen CI-Wächter gegen Doku-Code-Drift.

Ein realer Fall: Ein falscher Satz („kein Eintippen/Drag&Drop") wurde aus einem
Plan in neun Dokumente kopiert — darunter ein Betriebsrats-Briefing und eine
Partner-Vertriebsübersicht —, obwohl der Code Text-Drops längst durch dieselbe
Review-Pipeline wie Paste schickte. Eine spätere Konsolidierung erfand eine
„bewusste Grenze", die kein ADR je entschieden hatte, und zitierte ein
Enforcement-Modi-ADR als Scope-Ausschluss. Weil kein Checker Funktionsaussagen
prüfte, überlebte der Satz jede Review. Die acht Regeln (Primärbeweis,
Atomisierung, Schichten-Disziplin, Konsolidierungsverbot, Drift-Trigger,
Beweisformat, Evidenz-Quarantäne, eine Versionsquelle) machen diese Drift
sichtbar und wiederholbar.

**Installation:** als OpenCode-Skill in `.opencode/skill/capability-truth-pass/`
(projektbezogen) oder `~/.config/opencode/skill/capability-truth-pass/` (global)
ablegen. Der Checker braucht Node >= 18, ESM, keine Abhängigkeiten.

**Ablauf in drei Befehlen:** Map kopieren, Proben laufen lassen, Drift-Report
und generiertes Ledger schreiben (siehe Quick Start). Exit-Code `0` = kein
Drift, `1` = Drift gefunden, `2` = Struktur-/Aufruffehler. `unknown-audit`-Claims
erscheinen immer als `AUDIT NEEDED` und zählen weder als bestanden noch als
fehlgeschlagen; `drift_docs`-Muster müssen nach der Korrektur abwesend sein.

**Veröffentlichungsstufen:** (1) privat im Repo, (2) Partner-Übergabe per Zip
als exklusives Geschenk zum kritischen Testen (Modell „Vorstandsskill Variante
C"), (3) nach Reifung eigenständiges öffentliches Apache-2.0-Repo und
Einreichung in die OpenCode-Skill-Verteilung.

**Beitragen:** Partner erweitern die Claim-Vokabular-Maps (Probe-Rezepte) per
PR; Code-Kenntnisse sind nicht nötig. Siehe `CONTRIBUTING.md`.

## License

Apache License 2.0. See [LICENSE](LICENSE).
