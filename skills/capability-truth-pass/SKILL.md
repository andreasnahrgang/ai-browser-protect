---
id: capability-truth-pass
name: Capability Truth Pass
description: Verify documentation capability claims against code: build a generated capability ledger, atomize compound labels, quarantine secondary evidence (AI reports, ADRs, plans), and install a CI guard against doc-code drift. Use when reviewing or writing docs that state what software does, auditing claim drift, consolidating plans, or before publishing claims to management, partners, or the public.
version: 0.1.0
---

# Capability Truth Pass

Documentation drifts from code silently, especially when a status sentence is
copied from one plan into another. This skill turns "what does the software
actually do?" into a declarative, repeatable pass: harvest the claims, atomize
them, probe the code read-only, publish a generated ledger, and prevent the
next drift with a CI guard.

The map itself is not exempt. Verify every claim, including the ones you wrote
yesterday, against primary evidence before you publish it.

## Rules

- **R1 Primary evidence** — No status sentence without own primary proof (file:line, command+exit). Secondary sources (AI/subagent reports, ADRs, plans, READMEs) are hypotheses, never findings. A document repeating a claim does not make it true.
- **R2 Atomization** — Decompose compound labels (strand names, feature IDs) into atomic capability claims; verify each atom; if atoms diverge, the label is wrong, not the code. One claim must describe exactly one capability so a partial truth cannot hide behind a bundled "✖".
- **R3 Layer discipline** — Top-layer docs (management summaries, README, legal/partner/works-council docs) contain zero hand-written status sentences; they reference the generated ledger. A CI guard enforces it, because hand-written status in the top layer is where drift becomes expensive.
- **R4 Consolidation ban** — Consolidations copy only verified atoms; they never invent rationales (e.g., a "deliberate boundary" no ADR ever decided). An invented rationale turns a bug into a policy and makes the fix harder to argue for.
- **R5 Drift trigger** — Any merge that changes a capability must update the ledger in the same PR. A ledger that is updated "later" is already stale and will be quoted as truth.
- **R6 Proof format** — Every "done/implemented" claim = command + exit code + artifact — in prose, not just in gates. Readers outside CI need the same evidence; a status sentence without a reproducible check is an assertion.
- **R7 Evidence quarantine** — AI/subagent reports are quarantined evidence: verdict-relevant claims get 100 % primary verification, the rest sampled; unverified items are listed as such, never asserted. A fluent report can be wrong with high confidence; quarantine keeps its errors from becoming your findings.
- **R8 One version source** — All docs reference exactly one version source (e.g., package.json); no doc hard-codes its own version status. Duplicate version badges are independently edited and diverge first.

## Workflow

1. **Harvest** status sentences from top-layer docs (management summaries, README, partner/legal/works-council briefings, status tables). Record file and line.
2. **Atomize** each sentence: every claim = one capability, one sentence, expected truth value (`true`, `false` or `unknown-audit`).
3. **Define probes** in a declarative claim-probe map (JSON): claim → file/grep/dir probes. Prefer the smallest read-only probe that would fail if the claim were false; add `drift_docs` patterns that must disappear after the fix.
4. **Run probes** with the read-only script (`scripts/check-capability-claims.mjs`). Missing targets and mismatches are output, never silently fixed.
5. **Drift table** (claim × doc × reality × evidence): compare claim, expected, measured probes, affected docs and required action.
6. **Emit fixes**: correct wrong docs, generate the capability ledger, install the CI guard, and add a retro-ledger entry explaining the root cause and the proof.

## Proof format (R6)

State the capability, then the exact command, its exit code, and the artifact it
produces or reads. Example:

> Paste review is implemented: `node scripts/checks/check-capability-claims.js`
> exits 0 with claim `paste-plain-review` matched; evidence
> `src/content/paste-interceptor.ts:185-265`.

A sentence like "paste review is implemented" without file:line or
command+exit is not a finding and cannot enter the ledger.

## Evidence quarantine (R7)

Treat AI/subagent reports as **quarantined**:

1. Split them into verdict-relevant claims (anything a status sentence, release
   decision, management statement or external claim depends on) and
   non-verdict-relevant context.
2. Verify 100 % of verdict-relevant claims against primary evidence (file:line,
   command+exit) yourself. Sample the rest.
3. List unverified items as `unknown-audit` with the source they came from.
   Never restate them as findings, and never let them satisfy a probe.
4. Keep the quarantine record (source, date, what was checked) in the claim's
   `evidence` block.

## Files in this skill

| Path | Purpose |
|---|---|
| `scripts/check-capability-claims.mjs` | Read-only probe runner; exits 0 clean, 1 drift, 2 error. |
| `schema/claim-probe-map.schema.json` | JSON Schema (draft-07) for claim-probe maps. |
| `examples/privacy-guardrail-claim-probe-map.json` | 22-claim worked example from a real repo. |
| `examples/retro-ledger-example.md` | Filled retro ledger for the drag-and-drop drift case. |
| `templates/capability-matrix.md` | Generated capability ledger. |
| `templates/drift-report.md` | Claim × expected × measured × docs × action. |
| `templates/retro-ledger.md` | Date, wrong claim, location, root cause, correction, proof. |

## Quick use

```sh
node scripts/check-capability-claims.mjs \
  --map examples/privacy-guardrail-claim-probe-map.json \
  --repo /path/to/repo \
  --report drift-report.md
```

Use `--strict` to fail when a boolean claim lacks `evidence.verified: true`,
`--matrix <out.md>` to write the generated capability ledger, and `--doc-face`
to prepend a documentation-face comment in repos that require one.
