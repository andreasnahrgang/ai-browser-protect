<!-- doc-face: external -->
# Distributing the pgscan gate CLI

`pgscan` is the gate CLI of the Privacy Guardrail engine (`crate/src/bin/pgscan.rs`, contract in
`schemas/engine.contract.md`). It reads text from `--stdin` or from files and prints findings as
metadata only: type, byte offsets, score, source, severity. The matched original text is never part
of the output.

It is the only gate implementation. The Claude hook, the Copilot hook and the pre-commit template
call it through `PGSCAN_PATH` and fail closed when the variable is unset, so an installation without
the binary produces an error instead of a silent pass.

## What a release ships

`npm run package:release` builds and copies the binary into `release/`:

| File | Contents |
|---|---|
| `release/privacy-guardrail-pgscan-<version>-<platform>-<arch>` | The binary (`pgscan.exe` on Windows) |
| `release/<binary>.SHA256SUMS` | SHA-256 of that binary |

`<version>` is the release version from `package.json`, `<platform>` is `darwin`, `linux` or `win32`,
and `<arch>` is the Node architecture (`arm64`, `x64`). The step runs
`cargo build --release --bin pgscan --manifest-path crate/Cargo.toml`, so every machine produces the
binary for its own platform; release binaries for other platforms are built on a machine of that
platform.

`npm run package:dry-run` does not build or copy anything; it reports the source path and the release
name that the real run would use. `npm run package:release -- --skip-build` reuses an existing
`crate/target/release/pgscan` and warns instead of failing when the binary is absent.

The checksum file is named `.SHA256SUMS` rather than `.sha256` on purpose: `scripts/version.js`
accepts only `privacy-guardrail-<x.y.z>.sha256` for `.sha256` files in `release/`, and the pgscan
artifacts carry a platform suffix.

## Verify a downloaded binary

```bash
shasum -a 256 -c privacy-guardrail-pgscan-<version>-<platform>-<arch>.SHA256SUMS   # macOS
sha256sum -c privacy-guardrail-pgscan-<version>-<platform>-<arch>.SHA256SUMS       # Linux
```

Signatures use the same keyless Sigstore flow as the extension ZIP and the SBOM. When the release
publishes a `<binary>.sigstore.json` bundle, `cosign verify-blob` checks it; the command and the
expected workflow identity are in [verifying-artifacts.md](verifying-artifacts.md).

## Wire it into a hook

```bash
export PGSCAN_PATH="$HOME/.local/share/privacy-guardrail/pgscan"
chmod +x "$PGSCAN_PATH"
```

`PGSCAN_PATH` must be an absolute path; there is no `PATH` fallback, because a different `pgscan` on
`PATH` could invert the exit codes. Exit codes are `0` for no findings, `2` for findings and `1` for
an error (`1` also covers a missing or unreadable input file).

## SBOM

`sbom.cyclonedx.json` lists `pgscan` as an application component with the crate version from
`crate/Cargo.toml`. The CI SBOM (Syft) covers the Cargo graph; `npm run sbom` appends the component
to the local npm SBOM.

## Open items

- The CI `package` job signs the extension ZIP and the SBOM, not the Rust binary: it does not build
  `pgscan`. Until that job builds or downloads the binary, a released `pgscan` carries a checksum but
  no Sigstore bundle.
- Binaries are produced per platform on that platform; there is no cross-compilation matrix yet.
