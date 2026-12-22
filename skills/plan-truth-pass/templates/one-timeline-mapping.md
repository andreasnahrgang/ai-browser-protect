# One Timeline Mapping

One calendar only: `docs/management/master-weiterentwicklungsplan.md` (or the
repository's declared master plan). Every other plan is a domain backlog without
a calendar.

| timeline entry (wave / phase) | source | effort | ledger delta (P0) | domain backlog pointer | gate / exit |
|---|---|---|---|---|---|
| W1 | `master-plan.md:NN` | X–Y PW | `docs/status/capability-matrix.md:NN` | `docs/plan-register.md` | witness + checkpoint |

Rules: every row has effort and a ledger delta; rows without a measured ledger
state are open, not done; parallel timelines are rejected.
