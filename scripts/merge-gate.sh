#!/usr/bin/env bash
# Merge gate for the free plan (ADR 0011).
#
# Branch protection with required status checks is paywalled on private
# repositories. This script is the mechanical substitute: a pull request
# merges only when it is OPEN, no check reports FAILURE, and every required
# context is COMPLETED/SUCCESS.
#
# Usage:
#   scripts/merge-gate.sh <PR-number>          gate and, when green, squash-merge
#   scripts/merge-gate.sh <PR-number> --check  validate only; exit 0 means green
#
# Required contexts:
#   - code pull requests: the seven ci.yml PR-tier jobs
#   - docs-only pull requests: the Documentation guard
#   - path-filtered workflows (NMH build) must not fail, but their absence is
#     not blocking
set -euo pipefail

REPO="${REPO:-$(git remote get-url origin 2>/dev/null | sed -E 's#.*github\.com[:/]([^/]+/[^/]+).*#\1#; s#\.git$##')}"
if [[ -z "$REPO" ]]; then
  echo "cannot determine GitHub repo (no origin remote); set REPO=<owner/name>" >&2
  exit 2
fi

if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo "usage: scripts/merge-gate.sh <PR-number> [--check]" >&2
  exit 2
fi
PR="$1"
MODE="${2:-merge}"

CI_CONTEXTS=(
  "Node, Rust, and build"
  "Go native messaging host (ubuntu-latest)"
  "Go native messaging host (windows-latest)"
  "Dependency and secret scans"
  "SAST (Semgrep)"
  "DAST smoke (ubuntu-latest / chromium)"
  "DAST smoke (windows-latest / chromium)"
)
DOCS_CONTEXT="Documentation guard"

fail() { echo "merge-gate: $1" >&2; exit 1; }

STATE=$(gh pr view "$PR" -R "$REPO" --json state -q '.state') || exit 2
[[ "$STATE" == "OPEN" ]] || fail "PR #$PR is $STATE, not OPEN."

# Portable collection (macOS ships Bash 3.2; mapfile needs 4+).
ROWS=()
while IFS= read -r row; do
  ROWS+=("$row")
done < <(gh pr view "$PR" -R "$REPO" --json statusCheckRollup \
  -q '.statusCheckRollup[]? | "\(.name)\t\(.status)\t\(.conclusion // "")"')

row_of() {
  local wanted="$1" row name status conclusion
  for row in "${ROWS[@]}"; do
    IFS=$'\t' read -r name status conclusion <<<"$row"
    if [[ "$name" == "$wanted" ]]; then
      printf '%s\t%s\t%s\n' "$name" "$status" "$conclusion"
      return 0
    fi
  done
  return 1
}

# No context at all means no validation happened (for example a billing
# outage swallowed every run). That is a refuse, not a pass.
if [[ ${#ROWS[@]} -eq 0 ]]; then
  fail "no check has reported on PR #$PR. Nothing to validate."
fi

for row in "${ROWS[@]}"; do
  IFS=$'\t' read -r name _status conclusion <<<"$row"
  if [[ "$conclusion" == "FAILURE" ]]; then
    fail "check '$name' FAILED. Pull the log: gh run view <id> -R $REPO --log-failed"
  fi
done

has_ci=false
for ctx in "${CI_CONTEXTS[@]}"; do
  if row_of "$ctx" >/dev/null; then has_ci=true; fi
done

if $has_ci; then
  for ctx in "${CI_CONTEXTS[@]}"; do
    if ! row_of "$ctx" >/dev/null; then
      fail "required check '$ctx' has not reported yet. Wait, then rerun."
    fi
    IFS=$'\t' read -r _name status conclusion < <(row_of "$ctx")
    [[ "$status" == "COMPLETED" && "$conclusion" == "SUCCESS" ]] \
      || fail "required check '$ctx' is $status/${conclusion:-pending}."
  done
else
  if ! row_of "$DOCS_CONTEXT" >/dev/null; then
    fail "neither the CI contexts nor the Documentation guard are present on PR #$PR."
  fi
  IFS=$'\t' read -r _name status conclusion < <(row_of "$DOCS_CONTEXT")
  [[ "$status" == "COMPLETED" && "$conclusion" == "SUCCESS" ]] \
    || fail "required check '$DOCS_CONTEXT' is $status/${conclusion:-pending}."
fi

echo "merge-gate: all required checks green on PR #$PR."

if [[ "$MODE" == "--check" ]]; then
  exit 0
fi

gh pr merge "$PR" -R "$REPO" --squash
echo "merge-gate: PR #$PR merged (squash)."
