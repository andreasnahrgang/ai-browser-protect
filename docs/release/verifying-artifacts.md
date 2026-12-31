# Verifying release artifacts

The CI `package` job runs on `main` and produces:

| File | Contents |
|---|---|
| `ai-browser-protect-build-<sha>.zip` | The `dist/` extension build |
| `ai-browser-protect-build-<sha>.zip.sha256` | SHA-256 of the ZIP |
| `ai-browser-protect-build-<sha>.zip.sigstore.json` | Sigstore bundle for the ZIP |
| `sbom.cyclonedx.json` | Repository-wide CycloneDX SBOM (Syft) |
| `sbom.cyclonedx.json.sha256` | SHA-256 of the SBOM |
| `sbom.cyclonedx.json.sigstore.json` | Sigstore bundle for the SBOM |

All files are uploaded as the `ai-browser-protect-build` and `ai-browser-protect-sbom` workflow
artifacts.

The manual release packaging (`npm run package:release`) adds the gate CLI; details in
[pgscan-distribution.md](pgscan-distribution.md):

| File | Contents |
|---|---|
| `release/privacy-guardrail-pgscan-<version>-<platform>-<arch>` | `pgscan` gate CLI binary |
| `release/<pgscan binary>.SHA256SUMS` | SHA-256 of the pgscan binary |

For the Chrome Web Store Enterprise upload, every release ZIP is keyless by
construction: `scripts/package-release.js` strips `key` from `manifest.json`
in the default and `--cws` archives and hard-fails if any packaged manifest
still contains `key`. `npm run package:release:enterprise` and
`npm run package:cws:enterprise` therefore both produce upload-safe archives
(the `-cws` filename is retained as an alias):

| File | Contents |
| --- | --- |
| `release/ai-browser-protect-enterprise-<version>.zip` | Enterprise extension ZIP; `manifest.json` has no `key` |
| `release/ai-browser-protect-enterprise-<version>-cws.zip` | Same keyless Enterprise ZIP (alias name) |
| `release/<name>.sha256` | SHA-256 of the matching ZIP |

The current single-file upload is
`release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` (SHA-256
`939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`, 267
entries, manifest no `key`); that folder holds only the ZIP, its `.sha256` and
`README.txt`. The old rejected keyed ZIP is quarantined in
moved out of `release/` to a local backup. The store rejects a manifest `key` field
and assigns its own item ID (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm`).
After upload, add that store-assigned origin to the native messaging host
allowlist with `install.ps1 -CwsExtensionId <CWS_ITEM_ID>` or
`PG_CWS_EXTENSION_ID` (MSI: `build-msi.ps1 -CwsExtensionId <CWS_ITEM_ID>`)
before relying on Enterprise native-messaging features from a CWS-installed
copy; `kbjpjdaankeccmhcpkcleimcmhlahhlk` is only the legacy keyed
local/development ID retained in existing reference defaults.

## 1. Verify the checksum

```bash
sha256sum -c ai-browser-protect-build-<sha>.zip.sha256
sha256sum -c sbom.cyclonedx.json.sha256
```

On macOS: `shasum -a 256 -c <file>.sha256`.

## 2. Verify the Sigstore signature

Install [cosign](https://docs.sigstore.dev/cosign/installation/) and run:

```bash
IDENTITY="https://github.com/andreasnahrgang/ai-browser-protect/.github/workflows/ci.yml@refs/heads/main"

cosign verify-blob \
  --bundle ai-browser-protect-build-<sha>.zip.sigstore.json \
  --certificate-identity "$IDENTITY" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  ai-browser-protect-build-<sha>.zip

cosign verify-blob \
  --bundle sbom.cyclonedx.json.sigstore.json \
  --certificate-identity "$IDENTITY" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  sbom.cyclonedx.json
```

The identity is the GitHub Actions workflow that ran on `main`. A signature from a fork, a pull
request, or another workflow fails this check.

The signature is keyless: GitHub OIDC identifies the workflow, Fulcio issues a short-lived
certificate, and Rekor records the signature in the public transparency log. There is no long-lived
signing key to steal. The artifact hash is public through Rekor; the artifact contents are not.

## 3. Verify the pgscan gate CLI

`npm run package:release` builds `cargo build --release --bin pgscan`, copies
`crate/target/release/pgscan` to
`release/privacy-guardrail-pgscan-<version>-<platform>-<arch>` and writes
`release/<binary>.SHA256SUMS` next to it. The binary is the only gate CLI (ADR 0024 §4); the Node
shim no longer exists. Distribution and `PGSCAN_PATH` wiring are described in
[pgscan-distribution.md](pgscan-distribution.md).

```bash
shasum -a 256 -c privacy-guardrail-pgscan-<version>-<platform>-<arch>.SHA256SUMS   # macOS
sha256sum -c privacy-guardrail-pgscan-<version>-<platform>-<arch>.SHA256SUMS       # Linux
```

The CI `package` job signs the ZIP and the SBOM, not the Rust binary. When a release publishes a
`.sigstore.json` bundle for the binary, verify it exactly like the other artifacts:

```bash
cosign verify-blob \
  --bundle privacy-guardrail-pgscan-<version>-<platform>-<arch>.sigstore.json \
  --certificate-identity "$IDENTITY" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  privacy-guardrail-pgscan-<version>-<platform>-<arch>
```

Use the same `IDENTITY` as for the ZIP and the SBOM. A binary from an ad-hoc local build never has a
bundle, so absence of a bundle is not a verification failure — it means the signature step did not
run for that binary.

## 4. Inspect the SBOM

`sbom.cyclonedx.json` is generated with Syft over the repository. It covers the npm, Rust/Cargo, and
Go module graphs that are present in the checkout and the downloaded `dist/`. The `pgscan` binary is
listed as an application component; locally, `npm run sbom` appends the same component to the
npm-only SBOM.

The tracked, human-readable component inventory is [`sbom.md`](sbom.md). It is
regenerated from the committed lockfiles and manifests by `npm run sbom:report`;
`npm run sbom:report:check` fails when it is stale. The workflow
[`.github/workflows/sbom-report.yml`](../../.github/workflows/sbom-report.yml)
runs on dependency-manifest pushes, pull requests, a weekly schedule and
`workflow_dispatch`, and commits a refreshed list on `main` when lockfiles
change. For the KRITIS/NIS2/CRA evidence context see
[`kritis-package/README.md`](kritis-package/README.md).

For a quick local production-npm SBOM, run:

```bash
npm run sbom
npm run sbom:report
```

That local CycloneDX file is ignored by Git; the tracked list in `docs/release/sbom.md`
is versioned with the repository. The signed CI SBOM is the authoritative release
artifact; download and archive it with each release.

## What the signature proves — and what it does not

It proves that the ZIP and SBOM were produced by the named GitHub Actions workflow at a specific
commit on `main`, and that they have not changed since signing.

It does **not** prove that the build contains no vulnerabilities, that the Chrome Web Store listing
is the same file, or that a customer's policy is correct. It is provenance, not a security audit.

## Chrome Web Store and self-hosted CRX

The Chrome Web Store signs the CRX it distributes. The GitHub ZIP is the reviewed build artifact,
not a CRX. A self-hosted CRX must be signed with the extension private key described in
[extension-id.md](extension-id.md); that is a separate operation from this Sigstore signature.

## Reproducibility

The build is not yet bit-for-bit reproducible. The signature binds the exact artifact that this
workflow produced; it does not allow an independent rebuild to prove byte equality. Reproducible
builds remain a separate improvement.

## Supply-chain invariants (K6)

`npm run check:supply-chain` (also part of `check:docs`) verifies automatically:

- the SBOM script and the release packaging script exist,
- CI signs and verifies the release ZIP and the SBOM with Sigstore (cosign),
- the Sigstore bundles are uploaded as artifacts,
- the native host protocol keeps the anti-downgrade rollback counter,
- no credential or private-key files are tracked.

What it does not prove: that a published artifact was built from this commit (the Sigstore
identity attests the CI workflow), that the SBOM is complete (Syft output is dependency-level), or
that a customer verified a signature. Per-variant status: the V1 extension ZIP is signed in CI;
the V2 tarball and the V3 VSIX are distributed through the partner channel without a signature
today; V4 container images are not signed in this repository; the `pgscan` binary is packaged with
a SHA-256 checksum, and its Sigstore signature is still open (the CI package job does not build the
Rust binary yet). Treat those as open items, not as claims.
