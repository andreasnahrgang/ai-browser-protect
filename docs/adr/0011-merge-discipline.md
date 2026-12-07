<!-- doc-face: evidence -->
# Merge discipline on the free plan: the merge gate replaces branch protection

- **Status:** Accepted — 2026-12-01
- **Accepted with:** No paid plan before first revenue. `scripts/merge-gate.sh`
  is the binding merge path for every pull request into `main`.
- **Date:** 2026-12-01
- **Feature:** Repository process
- **Supersedes:** none

## Context

Branch protection with required status checks is paywalled on private
repositories; the free plan answers every protection API call with
"Upgrade to GitHub Pro or make this repository public." Public is not an
option for a repository that carries signed tenant rule packs.

The 2026-12-01 release night ran the whole merge chain without protection:
every merge waited for green checks **by procedure**, and two failure classes
were survived precisely because unprotected merges allowed informed repairs:

1. An Actions-budget outage (all checks die as billing cancellations).
2. A broken workflow file on `main` — every fix PR inherits the broken
   workflow in its merge ref, so no PR can pass its own checks.

## Decision

1. **Merges to `main` run through `scripts/merge-gate.sh <PR>`.** The gate
   merges (squash) only when the pull request is OPEN, no context reports
   FAILURE, and every required context is COMPLETED/SUCCESS. `--check`
   validates without merging.
2. **Required contexts:** the seven ci.yml PR-tier jobs on code pull
   requests; the Documentation guard on docs-only pull requests.
   Path-filtered workflows (the NMH Windows build) must not fail, but their
   absence is not blocking.
3. **Escape hatch, narrow and logged:** a direct push to `main` is allowed
   only for the two failure classes above (a broken workflow that blocks
   every PR, or a budget outage during an urgent repair). Every use records
   its reason in the commit message: `emergency merge-gate bypass: <reason>`.
4. **Upgrade trigger:** GitHub Pro is purchased when the first revenue
   arrives or the first external contributor joins. The protection
   configuration below then applies in one call and supersedes the gate.

## Consequences

- The discipline is mechanical through the tool, not enforced against a
  determined bypass: the tool is the contract, the escape hatch is honest.
- Required reviews stay off: a solo maintainer cannot approve their own
  pull requests, so protection would add nothing there.
- The nightly pattern becomes the free-tier replacement for auto-merge:
  an automation calls the gate; refused because checks are pending means
  reschedule; refused because a check FAILED means stop and report.
- [ci-minutes-budget.md](../status/ci-minutes-budget.md) names the gate in
  its push rules.

## Appendix: the protection configuration for the upgrade day

```bash
gh api -X PUT repos/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/branches/main/protection --input - <<'EOF'
{
  "required_status_checks": {
    "strict": false,
    "checks": [
      {"context": "Node, Rust, and build"},
      {"context": "Go native messaging host (ubuntu-latest)"},
      {"context": "Go native messaging host (windows-latest)"},
      {"context": "Dependency and secret scans"},
      {"context": "SAST (Semgrep)"},
      {"context": "DAST smoke (ubuntu-latest / chromium)"},
      {"context": "DAST smoke (windows-latest / chromium)"},
      {"context": "Documentation guard"}
    ]
  },
  "required_pull_request_reviews": null,
  "restrictions": null,
  "enforce_admins": false,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_linear_history": true
}
EOF
```

`enforce_admins` stays false: it is the documented escape hatch for the two
failure classes above. Rollback is
`gh api -X DELETE repos/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/branches/main/protection`.
