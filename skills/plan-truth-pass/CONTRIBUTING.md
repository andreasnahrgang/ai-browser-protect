# Contributing

Contributions are register/gate recipes and measured evidence, not code.
No script changes are needed to add a plan document, a witness or a kill
checkpoint.

## Contribution classes

1. **Register regeneration** — after adding, moving or retiring a plan document,
   regenerate `docs/plan-register.md` (and the example register) instead of
   maintaining rows by hand: re-measure every date
   (`git log -1 --format=%cs -- <path>`) and emit the full table with path, type,
   status (`aktiv` / `archiviert` / `superseded`), measured date and source. A
   superseded plan carries a banner in the document itself; never delete a row.
2. **Gate witness** — add one row to the witness table with gate name, claimed
   state, witness type (LOI/NDA/conversion/CI run), evidence ref + date and a
   `SELBSTDEKLARIERT` marker when the source is only an owner declaration. A
   self-declaration is never promoted to an external witness.
3. **Kill checkpoint** — quote the kill criterion with file:line, state the
   calendar status (active/waived/open) and add a proposed checkpoint date only
   as `Empfehlung, Owner-Entscheid offen`.
4. **Asset row** — for `templates/delivery-inventory.mjs` add the artifact path
   to the inventory; do not mark an absent artifact as delivered.

## Measurement rules

- Every number needs a reproducible command and its exit code; no numbers from
  memory. Record the date of the measurement.
- Throughput uses measured git history (`git log --since=... --oneline | wc -l`
  and active days via `--format=%cd --date=short | sort -u | wc -l`); state the
  heuristic explicitly (1 active day = 1/5 PW for a solo maintainer).
- Product capability state comes only from `docs/status/capability-matrix.md`
  and `docs/status/capability-claims.json` (P0 interlock); never invent a
  capability claim.
- Owner decisions (ISO certificate, price/license model, checkpoint dates,
  partner commitments) are 🧭 "Owner-Entscheid offen": the question only, never
  an answer.
- Plan-phase labels for future work stay "geplant"; only the Ist state of
  existing code is corrected.

## Pattern and evidence hygiene

Regex-like recipes (probe or witness patterns) follow the same rules as
`capability-truth-pass`: linear/static only, no backreferences, no nested
quantifiers — no regex timeout, ReDoS avoided. Evidence lines carry
`source + file:line` or `command + exit`; a fluent report without a primary
measurement is never a finding.

## Review checklist

- [ ] Every claim has a measured date and a command/file:line reference.
- [ ] No invented owner decision; 🧭 fields contain only the question.
- [ ] Register status and timeline mapping agree; exactly one calendar.
- [ ] Delivery inventory is checked before adding a new feature wave.
- [ ] `node scripts/checks/check-capability-claims.js` and `npm run check:docs`
      stay green after documentation edits.

## License

By contributing you agree that your contribution is licensed under
Apache-2.0 (see `LICENSE`).
