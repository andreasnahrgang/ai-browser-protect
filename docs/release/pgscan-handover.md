# pgscan handover package

This page is the handover sheet for the `pgscan` gate CLI: what it is, how to
install it, how to wire it into a hook with `PGSCAN_PATH`, and the smoke test
that proves the binary works. The MCP tarball does **not** contain `pgscan`
(ADR 0024 §4); the hook test at the partner works only after this binary is
handed over separately.

## What pgscan is

`pgscan` is the gate CLI of the Privacy Guardrail engine
(`crate/src/bin/pgscan.rs`, contract in `schemas/engine.contract.md`). It reads
text from `--stdin` or from files and prints findings as metadata only: type,
byte offsets, score, source, severity. The matched original text never appears
in the output.

It is the only gate implementation. The Claude hook, the Copilot hook and the
pre-commit template call it through `PGSCAN_PATH` and fail closed when the
variable is unset or not executable — an installation without the binary
produces an explicit error instead of a silent pass. There is no `PATH`
fallback. Exit codes: `0` = no findings, `2` = findings, `1` = error (also a
missing or unreadable input file).

Details on distribution and checksums:
[pgscan-distribution.md](pgscan-distribution.md).

## Package contents and build recipe

The binary is a local build output and is not committed to Git. Build it on the
target platform:

```bash
cargo build --release --bin pgscan --manifest-path crate/Cargo.toml
# → crate/target/release/pgscan (pgscan.exe on Windows)
```

Release packaging (`npm run package:release`) copies it to
`release/privacy-guardrail-pgscan-<version>-<platform>-<arch>` and writes
`<binary>.SHA256SUMS` next to it.

This handover was built and tested on 2026-12-22 (macOS `darwin`/`arm64`,
cargo 1.99.0, rustc 1.99.0):

| Field | Value |
|---|---|
| Built binary | `crate/target/release/pgscan` (1,697,696 bytes) |
| Release name | `privacy-guardrail-pgscan-0.7.0-darwin-arm64` |
| SHA-256 | `a85842ffb8772446ec6951db4005de1c6c5cab008e77830a10e4b624cefbe599` |

The checksum identifies this build on this platform and toolchain; a rebuild on
another platform or toolchain produces its own hash. Verify the received file
before use:

```bash
shasum -a 256 pgscan                                              # macOS: compare manually
shasum -a 256 -c privacy-guardrail-pgscan-0.7.0-darwin-arm64.SHA256SUMS   # if shipped with .SHA256SUMS
sha256sum -c privacy-guardrail-pgscan-0.7.0-darwin-arm64.SHA256SUMS       # Linux
```

Build evidence: `cargo build --release --bin pgscan --manifest-path
crate/Cargo.toml` → exit 0; `shasum -a 256 crate/target/release/pgscan` → exit
0, hash above. The binary is not signed by the CI `package` job (it signs the
extension ZIP and SBOM, not the Rust binary); see
[verifying-artifacts.md](verifying-artifacts.md). Checksum only for now.

## Install

Copy the binary to a stable location and make it executable:

```bash
mkdir -p "$HOME/.local/share/privacy-guardrail"
cp pgscan "$HOME/.local/share/privacy-guardrail/pgscan"
chmod +x "$HOME/.local/share/privacy-guardrail/pgscan"
export PGSCAN_PATH="$HOME/.local/share/privacy-guardrail/pgscan"
```

`PGSCAN_PATH` must be an **absolute** path to the executable (Windows:
`...\pgscan.exe`). Export it in the hook's environment; the hook reads it at
startup.

## Smoke test

Run these three checks after installation:

```bash
# 1. Clean input → exit 0
printf 'Hello world, nothing to see here.\n' | "$PGSCAN_PATH" --stdin
# {"exit_hint":"clean","files":[{"count":0,"findings":[],"max_severity":null,"ms":0,"path":"<stdin>"}],"total_count":0}
echo $?   # 0

# 2. Input with an email → exit 2 (finding is metadata only, no original value)
printf 'Kontakt: max.mustermann@example.com\n' | "$PGSCAN_PATH" --stdin
# {"exit_hint":"findings","files":[{"count":1,"findings":[{"end":35,"score":0.95,"source":"regex","start":9,"type":"EMAIL"}],"max_severity":null,"ms":0,"path":"<stdin>"}],"total_count":1}
echo $?   # 2

# 3. Missing file → exit 1
"$PGSCAN_PATH" /nonexistent/pgscan-smoke.txt
# pgscan: /nonexistent/pgscan-smoke.txt: No such file or directory (os error 2)
# {"exit_hint":"clean","files":[],"total_count":0}
echo $?   # 1
```

Measured on 2026-12-22 on the built binary above: exit codes `0`, `2`, `1` all
matched; the finding output contained no original email text. `pgscan --help`
also exits 0.

## Remaining open item

The physical handover of the binary and the trust-root/Sigstore decision for it
are owner decisions 🧭; this page and the checksum prepare the package, they do
not publish or sign it.
