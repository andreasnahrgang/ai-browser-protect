# Gate Witness Table

A gate is only "erfüllt" with an external witness (LOI/NDA/conversion/CI run).
An owner declaration is `SELBSTDEKLARIERT`, not an external witness.

| gate | claimed state | witness type | evidence ref / date | self-declared? | verdict |
|---|---|---|---|---|---|
| G0 | erfüllt | Owner-Deklaration | `docs/adr/0019...:NN` (2026-12-12) | **SELBSTDEKLARIERT** | external witness open |
| GA2 | offen | E2E CI run (command + exit + artifact) | — | no | open |

## Kill checkpoints

Kill criteria without dates are gaps; proposed dates are recommendations only:

| stream | kill criterion (source) | calendar | proposed checkpoint |
|---|---|---|---|
| example | criterion `strategy.md:NN` | waived / open `adr.md:NN` | **Empfehlung, Owner-Entscheid offen:** YYYY-MM-DD |
