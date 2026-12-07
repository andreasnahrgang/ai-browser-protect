<!-- doc-face: evidence -->
# CI minutes budget

| Field | Value |
|---|---|
| Purpose | Keep GitHub Actions usage inside the included 2,000 minutes per billing cycle across all projects |
| Status | Active since 2026-12-01 |
| Scope | This repository is private; every runner minute is billed, with multipliers (Linux 1x, Windows 2x, macOS 10x) |

## Cost facts

- Branch pushes cost nothing: `ci.yml` triggers only on pushes to `main` and
  on pull requests. Pushing a feature branch alone starts no run.
- A pull request runs the pipeline against its merge ref; every force-push to
  an open PR re-runs its tier. Force-pushes and micro-commit pushes are the
  main source of waste.
- `concurrency` with `cancel-in-progress` cancels superseded runs per ref.

## Tiers

| Tier | When | Jobs | Estimate (billed minutes) |
|---|---|---|---|
| Docs-only PR | PR touches only `**.md` or `docs/**` | `docs` gate ([docs.yml](../../.github/workflows/docs.yml)) | ~1 |
| PR | any code change | `validate`, `go` (Linux, Windows), `scans`, `sast`, `dast` (Linux, Windows) | ~90-110 |
| main push / dispatch | merge to `main`, manual run | full tier plus the signed `package` job | ~120-140 |
| NMH workflow | PR or main push touching `native-messaging-host/**` | Windows installer and uninstall integration ([build-company-secrets.yml](../../.github/workflows/build-company-secrets.yml)) | ~30-40 |

Estimates, measured against the 2,000 included minutes per cycle.

## Decisions

1. macOS legs are removed from the `go` and `dast` matrices. The developer
   machine is macOS, so `go test ./...` and the extension harness run locally
   before every push; a CI macOS leg billed at 10x would duplicate that
   coverage.
2. The `dast` legs run Linux and Windows on every tier. A job-level `if`
   cannot reference the `matrix` context (the rejected expression in the
   first #244 cut), and an expression workaround is not worth hiding a leg:
   the Windows leg bills at 2x and keeps DPAPI-era behaviour visible early.
3. Windows stays in the `go` matrix on pull requests because the DPAPI code
   only compiles on Windows.
4. Docs-only pull requests run the docs gate instead of the full matrix;
   `check:docs` also runs locally in every case (`npm run check:docs`).
5. `wasm-bindgen-cli` installs as a pinned binary (`taiki-e/install-action`)
   instead of `cargo install`, saving several minutes per run.

## Rules for pushing

- Push feature branches freely; open the pull request once, when local
  verification is green (`npm run validate:ci`).
- Do not force-push an open PR for cosmetics; each force-push re-runs the tier.
- Merges run through `scripts/merge-gate.sh <PR>` — the free-plan substitute
  for branch protection ([ADR 0011](../adr/0011-merge-discipline.md)).
- Squash-merge so `main` gets one run per feature, not one per commit.
- Other private projects: same rules, plus drop macOS runners and prefer
  Linux runners wherever the coverage already exists locally.

## Reproduce

The estimates assume the workflow files in `.github/workflows/ci.yml` and
`.github/workflows/build-company-secrets.yml` as of this document. The
coverage consequences are recorded in
[browser-os-matrix.md](browser-os-matrix.md) and
[test-strategy.md](test-strategy.md).
