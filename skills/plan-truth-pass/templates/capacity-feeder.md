# Capacity Feeder

Feeder budget = measured throughput from git history, not estimates.

## Measurement (record commands and exits)

```sh
git log --since=YYYY-MM-DD --oneline | wc -l
git log --since=YYYY-MM-DD --format=%cd --date=short | sort -u | wc -l
git log --since=YYYY-MM-DD --numstat --format= | awk '{a+=$1; d+=$2} END {print a, d}'
```

Heuristic: 1 active day = 1/5 PW (single-maintainer working day; not a
timesheet). State the heuristic and its confidence explicitly.

| period | commits | active days | PW estimate (days/5) | ampel |
|---|---|---|---|---|
| YYYY-QN | N | N | N.N | 🟢/🟡/🔴 |

## Plan volume vs. feeder

| demand source | effort (measured from doc) | source |
|---|---|---|
| named waves / strands | X–Y PW | `master-plan.md:NN` |
| legacy big plans | X–Y PM/PW | `plan.md:NN` |

Recommendation: no wave larger than one quarter of the measured feeder; any
surplus is explicitly deferred (never silently queued).
