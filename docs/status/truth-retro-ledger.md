<!-- doc-face: evidence -->
# Truth Retro Ledger

Append-only record of false capability statements that reached published or
decision-relevant documents. One row per incident; do not rewrite history,
correct forward. Template: `skills/capability-truth-pass/templates/retro-ledger.md`.

| date | what was wrong | where | root cause | correction | proof |
|---|---|---|---|---|---|
| 2026-12-22 | The status sentence "kein Eintippen/Drag&Drop" (and its variants: "typing and drag-and-drop remain outside", "getippter Text und per Drag-and-Drop gezogene Dateien sind bewusst nicht abgedeckt", "Typing / drag-and-drop interception \| Not implemented \| ADR 0003") bundled several atoms into one false claim. Primary probes show text drop runs through the same review pipeline as paste: `handleDrop` reads `text/plain`, calls `processPaste` and fails closed on unverified editable targets. Typing review exists in code as an opt-in pre-send gate (`ComposerObserver`/`SendGate`, ADR 0020, default off). Open are: file/image drops, structured tables in the drop path, autofill/dictation/programmatic inserts. | `docs/management/master-weiterentwicklungsplan.md:25`; `docs/management/executive-summary.md:93`; `docs/management/cto-technical-roadmap.md:46`; `docs/management/CTO-Bericht-Privacy-Guardrail.md:148,218`; `docs/adr/0023-channel-sequencing.md:115` (strand name only, no absence claim); `README.md:32-34,299`; `docs/security/betriebsrat-briefing.md:30-31`; `docs/release/partner-vertriebsuebersicht.md:31`; `docs/strategy/mcp-server-vs-plugin-evaluierung.md:201,496`; `docs/status/claim-matrix.md:56,66,117,129`; `docs/status/marketing-claim-matrix.md:69`; `docs/management/executive-summary-cto.md:165`; `docs/management/executive-summary-ceo.md:10`; `docs/security/operations.md:214,283`; `docs/release/managed-policy-test-plan.md:590` | (a) Status prose was copied plan-to-plan instead of generated from code; (b) a consolidation amplified one sentence into thirteen known documents; (c) no checker tested functional capability claims — the existing check chain checked links, versions and claim phrases, not code truth; (d) a "deliberate boundary" was invented without an ADR, and ADR 0003 (enforcement modes) was mis-cited as a scope exclusion. | Wave 0.1: replaced the compound boundary sentence with atomized truth in the nine documents (README table split into typing review / text drag-and-drop / file-image drop / structured paste), removed the ADR-0003 mis-citation, added `docs/status/capability-claims.json` and the `check-capability-claims` CI guard, generated `docs/status/capability-matrix.md`, changed ADR-0025 references to "offen, geführt in `docs/management/development-plans-open-limits.md` §6", fixed the master-plan version header to 0.7.0 and the dead Bifrost source, and recorded the SIEM/console state as audit-open (W0.4). | `node scripts/checks/check-capability-claims.js` exits 0; claim `drop-text-review` matches with `handleDrop`→`processPaste` evidence at `src/content/paste-interceptor.ts:288-318`; all `drift_docs` patterns are absent. |
| 2026-12-22 | Honest addendum: the original Principal review **discarded** the explorer subagent's **TRUE** claim ("S2 wired") because a code-index search returned 0 hits — without primary filesystem verification — and repeated the stale "typing not covered" sentence. Primary probes confirm the subagent was right (`content-script.ts:707,717,797`, ADR 0020; default off: `src/shared/constants.ts:126`). The failure was not trusting a subagent too much; it was **trusting an index over the object**. | Review notes / planning consolidation | A 0-hit index search was treated as evidence of absence; no primary file:line check ran before a true claim was rejected. | R1/R7 (primary evidence, evidence quarantine): verify verdict-relevant claims 100 % **at the object** (file:line, command+exit) — a fluent report is never adopted without proof, and never rejected on an index miss. Unverified items stay `unknown-audit`, never asserted (SIEM mTLS, W0.4). | `skills/capability-truth-pass/SKILL.md` R1+R7; claims `typing-composer`/`typing-sendgate` evidence refs; `siem-mtls-implemented` stays `AUDIT NEEDED` until W0.4. |

## Notes on the correction sentence

Corrected boundary wording used in the documents:

> Nicht abgedeckt sind: Datei-/Bild-Drag&Drop sowie strukturierte Tabellen im
> Drag&Drop-Pfad. Eintippen wird nur über die optionale Typing-Review abgedeckt
> (standardmäßig aus; ADR 0020). Vollständig geprüft und aktiv sind: Einfügen
> (Paste, text/plain) und Text-Drag&Drop. Strukturierte Tabellen im Paste-Pfad
> sind im Code vorhanden; ihr Release-Status wird derzeit geprüft (Audit offen).

The works-council briefing (`docs/security/betriebsrat-briefing.md`) is the
priority because it is legally relied upon; it keeps the same precision without
relativizing the gap.
