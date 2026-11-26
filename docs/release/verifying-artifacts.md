# Verifying release artifacts

The CI `package` job runs on `main` and produces:

| File | Contents |
|---|---|
| `privacy-guardrail-build-<sha>.zip` | The `dist/` extension build |
| `privacy-guardrail-build-<sha>.zip.sha256` | SHA-256 of the ZIP |
| `privacy-guardrail-build-<sha>.zip.sigstore.json` | Sigstore bundle for the ZIP |
| `sbom.cyclonedx.json` | Repository-wide CycloneDX SBOM (Syft) |
| `sbom.cyclonedx.json.sha256` | SHA-256 of the SBOM |
| `sbom.cyclonedx.json.sigstore.json` | Sigstore bundle for the SBOM |

All files are uploaded as the `privacy-guardrail-build` and `privacy-guardrail-sbom` workflow
artifacts.

## 1. Verify the checksum

```bash
sha256sum -c privacy-guardrail-build-<sha>.zip.sha256
sha256sum -c sbom.cyclonedx.json.sha256
```

On macOS: `shasum -a 256 -c <file>.sha256`.

## 2. Verify the Sigstore signature

Install [cosign](https://docs.sigstore.dev/cosign/installation/) and run:

```bash
IDENTITY="https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/.github/workflows/ci.yml@refs/heads/main"

cosign verify-blob \
  --bundle privacy-guardrail-build-<sha>.zip.sigstore.json \
  --certificate-identity "$IDENTITY" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  privacy-guardrail-build-<sha>.zip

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

## 3. Inspect the SBOM

`sbom.cyclonedx.json` is generated with Syft over the repository. It covers the npm, Rust/Cargo, and
Go module graphs that are present in the checkout and the downloaded `dist/`.

For a quick local production-npm SBOM, run:

```bash
npm run sbom
```

That local file is ignored by Git. The signed CI SBOM is the authoritative release artifact.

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
