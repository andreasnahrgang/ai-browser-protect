<!-- doc-face: generated -->
# SBOM component inventory

> **Generated file — do not edit by hand.** Regenerate with `npm run sbom:report`.
> The workflow `.github/workflows/sbom-report.yml` checks this list on dependency changes and pull requests, runs weekly, and commits a refreshed list on `main` when lockfiles change.

This is the human-readable, Git-tracked SBOM component list for the repository. The machine-readable CycloneDX SBOM is produced as the signed `ai-browser-protect-sbom` CI artifact (`sbom.cyclonedx.json` plus `.sha256` and `.sigstore.json`; see [verifying-artifacts.md](verifying-artifacts.md)). The local `npm run sbom` command writes an npm-only CycloneDX file that is intentionally Git-ignored.

It is a supply-chain transparency inventory, not a legal certification and not a guarantee that every transitive or build-time component is complete. See [Known limits](#known-limits).

## Product and runtime components

| Component | Version / revision | License | Evidence / note |
| --- | --- | --- | --- |
| ai browser protect Enterprise browser extension | 0.7.0 | Apache-2.0 | Root `package.json`; CWS release artifact; keyless manifest |
| privacy-guardrail-wasm (Rust/WASM detection core) | 0.1.0 | Apache-2.0 | `crate/Cargo.toml`, `crate/Cargo.lock` |
| pgscan (Rust gate CLI) | 0.1.0 | Apache-2.0 | `crate/src/bin/pgscan.rs`; separate release binary |
| Local NER model: `bardsai/eu-pii-anonimization-multilang` (BardsAI EU multilingual) | HF revision `6de9f686549277a3dd4233ebce14d8117ffbe128`; packaged `model_q4f16` | Apache-2.0 | `docs/developer/model-assets.md`, `THIRD_PARTY_NOTICES.md`; prepared model files are release artifacts |
| `@huggingface/transformers` | 4.2.0 | Apache-2.0 | Root production dependency; `THIRD_PARTY_NOTICES.md` |
| `onnxruntime-web` | 1.26.0-dev.20260416-b7804b056c | MIT | Packaged WebGPU/asyncify and CPU/WASM runtime assets; `THIRD_PARTY_NOTICES.md` |
| Native messaging host (Go) | module `privacyguardrail/native-messaging-host` | Apache-2.0 | `native-messaging-host/go.mod`; standard library only (0 external modules) |
| Browser WebExtension permissions / hosts | see `manifest.enterprise.json` | n/a | Four chat host origins for three applications: `chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com` |

## SBOM artifacts and update process

- **Machine-readable release SBOM:** `sbom.cyclonedx.json` generated in CI with Syft over the checkout, checksummed, signed keyless with cosign (`.sigstore.json`) and uploaded as `ai-browser-protect-sbom`. Retention is 14 days; download and archive it with each release.
- **Local npm baseline:** `npm run sbom` runs `scripts/generate-sbom.js` (`npm sbom --package-lock-only --omit=dev --sbom-format=cyclonedx`) and appends the local `pgscan` component. Output `sbom.cyclonedx.json` is Git-ignored.
- **This tracked list:** `npm run sbom:report` runs `scripts/generate-sbom-report.js`; `npm run sbom:report:check` fails if this file is stale.
- **Automation:** `.github/workflows/sbom-report.yml` runs on dependency-manifest pushes, pull requests, weekly schedule, and `workflow_dispatch`. On `main` it commits a refreshed `docs/release/sbom.md`; on pull requests it fails on stale output.

## Root production npm packages (163 in lockfile; 170 production of 814 total)

Source: `package-lock.json` (`lockfileVersion` 3), omitting `dev: true`. Direct means declared in root `package.json` `dependencies`.

| Package | Version | Direct | License (lockfile) |
| --- | --- | --- | --- |
| @emnapi/runtime | 1.10.0 | no | MIT |
| @hono/node-server | 2.1.11 | no | MIT |
| @huggingface/jinja | 0.5.8 | no | MIT |
| @huggingface/tokenizers | 0.1.3 | no | Apache-2.0 |
| @huggingface/transformers | 4.2.0 | yes | Apache-2.0 |
| @img/colour | 1.1.0 | no | MIT |
| @img/sharp-darwin-arm64 | 0.34.5 | no | Apache-2.0 |
| @img/sharp-darwin-x64 | 0.34.5 | no | Apache-2.0 |
| @img/sharp-libvips-darwin-arm64 | 1.2.4 | no | LGPL-3.0-or-later |
| @img/sharp-libvips-darwin-x64 | 1.2.4 | no | LGPL-3.0-or-later |
| @img/sharp-libvips-linux-arm | 1.2.4 | no | LGPL-3.0-or-later |
| @img/sharp-libvips-linux-arm64 | 1.2.4 | no | LGPL-3.0-or-later |
| @img/sharp-libvips-linux-ppc64 | 1.2.4 | no | LGPL-3.0-or-later |
| @img/sharp-libvips-linux-riscv64 | 1.2.4 | no | LGPL-3.0-or-later |
| @img/sharp-libvips-linux-s390x | 1.2.4 | no | LGPL-3.0-or-later |
| @img/sharp-libvips-linux-x64 | 1.2.4 | no | LGPL-3.0-or-later |
| @img/sharp-libvips-linuxmusl-arm64 | 1.2.4 | no | LGPL-3.0-or-later |
| @img/sharp-libvips-linuxmusl-x64 | 1.2.4 | no | LGPL-3.0-or-later |
| @img/sharp-linux-arm | 0.34.5 | no | Apache-2.0 |
| @img/sharp-linux-arm64 | 0.34.5 | no | Apache-2.0 |
| @img/sharp-linux-ppc64 | 0.34.5 | no | Apache-2.0 |
| @img/sharp-linux-riscv64 | 0.34.5 | no | Apache-2.0 |
| @img/sharp-linux-s390x | 0.34.5 | no | Apache-2.0 |
| @img/sharp-linux-x64 | 0.34.5 | no | Apache-2.0 |
| @img/sharp-linuxmusl-arm64 | 0.34.5 | no | Apache-2.0 |
| @img/sharp-linuxmusl-x64 | 0.34.5 | no | Apache-2.0 |
| @img/sharp-wasm32 | 0.34.5 | no | Apache-2.0 AND LGPL-3.0-or-later AND MIT |
| @img/sharp-win32-arm64 | 0.34.5 | no | Apache-2.0 AND LGPL-3.0-or-later |
| @img/sharp-win32-ia32 | 0.34.5 | no | Apache-2.0 AND LGPL-3.0-or-later |
| @img/sharp-win32-x64 | 0.34.5 | no | Apache-2.0 AND LGPL-3.0-or-later |
| @modelcontextprotocol/sdk | 1.32.2 | yes | MIT |
| @protobufjs/aspromise | 1.1.2 | no | BSD-3-Clause |
| @protobufjs/base64 | 1.1.2 | no | BSD-3-Clause |
| @protobufjs/codegen | 2.0.5 | no | BSD-3-Clause |
| @protobufjs/eventemitter | 1.1.1 | no | BSD-3-Clause |
| @protobufjs/fetch | 1.1.1 | no | BSD-3-Clause |
| @protobufjs/float | 1.0.2 | no | BSD-3-Clause |
| @protobufjs/path | 1.1.2 | no | BSD-3-Clause |
| @protobufjs/pool | 1.1.0 | no | BSD-3-Clause |
| @protobufjs/utf8 | 1.1.1 | no | BSD-3-Clause |
| @types/node | 18.19.130 | no | MIT |
| accepts | 2.0.0 | no | MIT |
| adm-zip | 0.5.18 | no | MIT |
| ajv | 8.20.0 | no | MIT |
| ajv-formats | 3.0.1 | no | MIT |
| body-parser | 2.4.0 | no | MIT |
| boolean | 3.2.0 | no | MIT |
| bytes | 3.1.2 | no | MIT |
| call-bind-apply-helpers | 1.0.2 | no | MIT |
| call-bound | 1.0.4 | no | MIT |
| content-disposition | 2.0.1 | no | MIT |
| content-type | 1.0.5 | no | MIT |
| content-type | 2.1.0 | no | MIT |
| cookie | 0.7.2 | no | MIT |
| cookie-signature | 1.2.2 | no | MIT |
| cors | 2.8.6 | no | MIT |
| cross-spawn | 7.1.2 | no | MIT |
| debug | 4.4.3 | no | MIT |
| define-data-property | 1.1.4 | no | MIT |
| define-properties | 1.2.1 | no | MIT |
| depd | 2.0.0 | no | MIT |
| detect-libc | 2.1.2 | no | Apache-2.0 |
| detect-node | 2.1.0 | no | MIT |
| dunder-proto | 1.0.1 | no | MIT |
| ee-first | 1.1.1 | no | MIT |
| encodeurl | 2.0.3 | no | MIT |
| es-define-property | 1.0.1 | no | MIT |
| es-errors | 1.3.0 | no | MIT |
| es-object-atoms | 1.1.2 | no | MIT |
| es6-error | 4.1.1 | no | MIT |
| escape-html | 1.0.3 | no | MIT |
| escape-string-regexp | 4.0.0 | no | MIT |
| etag | 1.8.1 | no | MIT |
| eventsource | 3.0.7 | no | MIT |
| eventsource-parser | 3.1.1 | no | MIT |
| express | 5.3.0 | no | MIT |
| express-rate-limit | 8.7.6 | no | MIT |
| fast-deep-equal | 3.1.3 | no | MIT |
| fast-uri | 3.1.2 | no | BSD-3-Clause |
| finalhandler | 2.1.1 | no | MIT |
| flatbuffers | 25.9.23 | no | Apache-2.0 |
| forwarded | 0.2.0 | no | MIT |
| fresh | 2.0.0 | no | MIT |
| function-bind | 1.1.2 | no | MIT |
| get-intrinsic | 1.3.0 | no | MIT |
| get-proto | 1.0.1 | no | MIT |
| global-agent | 3.0.0 | no | BSD-3-Clause |
| globalthis | 1.0.4 | no | MIT |
| gopd | 1.2.0 | no | MIT |
| guid-typescript | 1.0.9 | no | ISC |
| has-property-descriptors | 1.0.2 | no | MIT |
| has-symbols | 1.1.0 | no | MIT |
| hasown | 2.0.2 | no | MIT |
| hono | 4.13.24 | no | MIT |
| http-errors | 2.0.1 | no | MIT |
| iconv-lite | 0.7.3 | no | MIT |
| inherits | 2.0.4 | no | ISC |
| ip-address | 10.7.7 | no | MIT |
| ipaddr.js | 1.9.1 | no | MIT |
| is-promise | 4.0.0 | no | MIT |
| isexe | 2.0.0 | no | ISC |
| jose | 6.3.1 | no | MIT |
| json-schema-traverse | 1.0.0 | no | MIT |
| json-schema-typed | 8.0.2 | no | BSD-2-Clause |
| json-stringify-safe | 5.0.1 | no | ISC |
| long | 5.3.2 | no | Apache-2.0 |
| matcher | 3.0.0 | no | MIT |
| math-intrinsics | 1.1.0 | no | MIT |
| media-typer | 1.1.1 | no | MIT |
| merge-descriptors | 2.0.0 | no | MIT |
| mime-db | 1.54.0 | no | MIT |
| mime-types | 3.0.2 | no | MIT |
| ms | 2.1.3 | no | MIT |
| negotiator | 1.1.0 | no | MIT |
| object-assign | 4.1.1 | no | MIT |
| object-inspect | 1.14.0 | no | MIT |
| object-keys | 1.1.1 | no | MIT |
| on-finished | 2.4.2 | no | MIT |
| once | 1.4.0 | no | ISC |
| onnxruntime-common | 1.24.0-dev.20251116-b39e144322 | no | MIT |
| onnxruntime-common | 1.24.3 | no | MIT |
| onnxruntime-node | 1.24.3 | no | MIT |
| onnxruntime-web | 1.26.0-dev.20260416-b7804b056c | no | MIT |
| parseurl | 1.3.3 | no | MIT |
| path-key | 3.1.1 | no | MIT |
| path-to-regexp | 8.4.2 | no | MIT |
| pkce-challenge | 5.0.2 | no | MIT |
| platform | 1.3.6 | no | MIT |
| protobufjs | 7.6.4 | no | BSD-3-Clause |
| proxy-addr | 2.0.8 | no | MIT |
| qs | 6.17.2 | no | BSD-3-Clause |
| range-parser | 1.3.0 | no | MIT |
| raw-body | 3.0.2 | no | MIT |
| require-from-string | 2.0.2 | no | MIT |
| roarr | 2.15.4 | no | BSD-3-Clause |
| router | 2.3.0 | no | MIT |
| safer-buffer | 2.1.2 | no | MIT |
| semver | 7.8.4 | no | ISC |
| semver-compare | 1.0.0 | no | MIT |
| send | 1.2.1 | no | MIT |
| serialize-error | 7.0.1 | no | MIT |
| serve-static | 2.2.1 | no | MIT |
| setprototypeof | 1.2.0 | no | ISC |
| sharp | 0.34.5 | no | Apache-2.0 |
| shebang-command | 2.0.0 | no | MIT |
| shebang-regex | 3.0.0 | no | MIT |
| side-channel | 1.1.1 | no | MIT |
| side-channel-list | 1.0.1 | no | MIT |
| side-channel-map | 1.0.1 | no | MIT |
| side-channel-weakmap | 1.0.2 | no | MIT |
| sprintf-js | 1.1.3 | no | BSD-3-Clause |
| statuses | 2.0.2 | no | MIT |
| toidentifier | 1.0.1 | no | MIT |
| tslib | 2.8.1 | no | 0BSD |
| type-fest | 0.13.1 | no | (MIT OR CC0-1.0) |
| type-is | 2.1.0 | no | MIT |
| undici-types | 5.26.5 | no | MIT |
| unpipe | 1.0.0 | no | MIT |
| vary | 1.1.2 | no | MIT |
| which | 2.0.2 | no | ISC |
| wrappy | 1.0.2 | no | ISC |
| zod | 4.6.7 | yes | MIT |
| zod-to-json-schema | 3.25.2 | no | ISC |

### Root npm production license summary

| License | Packages |
| --- | ---: |
| MIT | 105 |
| Apache-2.0 | 16 |
| BSD-3-Clause | 15 |
| ISC | 10 |
| LGPL-3.0-or-later | 10 |
| Apache-2.0 AND LGPL-3.0-or-later | 3 |
| (MIT OR CC0-1.0) | 1 |
| 0BSD | 1 |
| Apache-2.0 AND LGPL-3.0-or-later AND MIT | 1 |
| BSD-2-Clause | 1 |

## Workspace npm lockfiles

| Workspace | Lockfile | Production packages | Total packages |
| --- | --- | ---: | ---: |
| Administration console (`console-web`) | `console-web/package-lock.json` | 0 | 90 |
| VS Code extension (`vs-plugin`) | `vs-plugin/package-lock.json` | 95 | 95 |
| Bifrost UI (`.bifrost/ui`) | `.bifrost/ui/package-lock.json` | 0 | 0 |

### Administration console (`console-web`) — production npm packages (0)

No production packages are flagged in `console-web/package-lock.json` (90 total packages are marked development/build tooling in the lockfile).

### VS Code extension (`vs-plugin`) — production npm packages (92)

<details>
<summary>Show 92 packages</summary>

| Package | Version | Direct | License (lockfile) |
| --- | --- | --- | --- |
| @hono/node-server | 2.1.11 | no | MIT |
| @modelcontextprotocol/sdk | 1.32.2 | yes | MIT |
| accepts | 2.0.0 | no | MIT |
| ajv | 8.20.0 | no | MIT |
| ajv-formats | 3.0.1 | no | MIT |
| body-parser | 2.4.0 | no | MIT |
| bytes | 3.1.2 | no | MIT |
| call-bind-apply-helpers | 1.0.2 | no | MIT |
| call-bound | 1.0.4 | no | MIT |
| content-disposition | 2.0.1 | no | MIT |
| content-type | 1.0.5 | no | MIT |
| content-type | 2.1.0 | no | MIT |
| cookie | 0.7.2 | no | MIT |
| cookie-signature | 1.2.2 | no | MIT |
| cors | 2.8.6 | no | MIT |
| cross-spawn | 7.1.2 | no | MIT |
| debug | 4.4.3 | no | MIT |
| depd | 2.0.0 | no | MIT |
| dunder-proto | 1.0.1 | no | MIT |
| ee-first | 1.1.1 | no | MIT |
| encodeurl | 2.0.3 | no | MIT |
| es-define-property | 1.0.1 | no | MIT |
| es-errors | 1.3.0 | no | MIT |
| es-object-atoms | 1.1.2 | no | MIT |
| escape-html | 1.0.3 | no | MIT |
| etag | 1.8.1 | no | MIT |
| eventsource | 3.0.7 | no | MIT |
| eventsource-parser | 3.1.1 | no | MIT |
| express | 5.3.0 | no | MIT |
| express-rate-limit | 8.7.6 | no | MIT |
| fast-deep-equal | 3.1.3 | no | MIT |
| fast-uri | 3.1.9 | no | BSD-3-Clause |
| finalhandler | 2.1.1 | no | MIT |
| forwarded | 0.2.0 | no | MIT |
| fresh | 2.0.0 | no | MIT |
| function-bind | 1.1.2 | no | MIT |
| get-intrinsic | 1.3.0 | no | MIT |
| get-proto | 1.0.1 | no | MIT |
| gopd | 1.2.0 | no | MIT |
| has-symbols | 1.1.0 | no | MIT |
| hasown | 2.0.4 | no | MIT |
| hono | 4.13.24 | no | MIT |
| http-errors | 2.0.1 | no | MIT |
| iconv-lite | 0.7.3 | no | MIT |
| inherits | 2.0.4 | no | ISC |
| ip-address | 10.7.7 | no | MIT |
| ipaddr.js | 1.9.1 | no | MIT |
| is-promise | 4.0.0 | no | MIT |
| isexe | 2.0.0 | no | ISC |
| jose | 6.3.1 | no | MIT |
| json-schema-traverse | 1.0.0 | no | MIT |
| json-schema-typed | 8.0.2 | no | BSD-2-Clause |
| math-intrinsics | 1.1.0 | no | MIT |
| media-typer | 1.1.1 | no | MIT |
| merge-descriptors | 2.0.0 | no | MIT |
| mime-db | 1.54.0 | no | MIT |
| mime-types | 3.0.2 | no | MIT |
| ms | 2.1.3 | no | MIT |
| negotiator | 1.1.0 | no | MIT |
| object-assign | 4.1.1 | no | MIT |
| object-inspect | 1.14.0 | no | MIT |
| on-finished | 2.4.2 | no | MIT |
| once | 1.4.0 | no | ISC |
| parseurl | 1.3.3 | no | MIT |
| path-key | 3.1.1 | no | MIT |
| path-to-regexp | 8.4.2 | no | MIT |
| pkce-challenge | 5.0.2 | no | MIT |
| proxy-addr | 2.0.8 | no | MIT |
| qs | 6.17.2 | no | BSD-3-Clause |
| range-parser | 1.3.0 | no | MIT |
| raw-body | 3.0.2 | no | MIT |
| require-from-string | 2.0.2 | no | MIT |
| router | 2.3.0 | no | MIT |
| safer-buffer | 2.1.2 | no | MIT |
| send | 1.2.1 | no | MIT |
| serve-static | 2.2.1 | no | MIT |
| setprototypeof | 1.2.0 | no | ISC |
| shebang-command | 2.0.0 | no | MIT |
| shebang-regex | 3.0.0 | no | MIT |
| side-channel | 1.1.1 | no | MIT |
| side-channel-list | 1.0.1 | no | MIT |
| side-channel-map | 1.0.1 | no | MIT |
| side-channel-weakmap | 1.0.2 | no | MIT |
| statuses | 2.0.2 | no | MIT |
| toidentifier | 1.0.1 | no | MIT |
| type-is | 2.1.0 | no | MIT |
| unpipe | 1.0.0 | no | MIT |
| vary | 1.1.2 | no | MIT |
| which | 2.0.2 | no | ISC |
| wrappy | 1.0.2 | no | ISC |
| zod | 4.6.7 | yes | MIT |
| zod-to-json-schema | 3.25.2 | no | ISC |

</details>

### Bifrost UI (`.bifrost/ui`) — production npm packages (0)

Lockfile not present in this checkout.

## Rust crates (`crate/Cargo.lock`: 52 packages)

| Crate | Version | Source |
| --- | --- | --- |
| aho-corasick | 1.1.4 | registry+https://github.com/rust-lang/crates.io-index |
| async-trait | 0.1.89 | registry+https://github.com/rust-lang/crates.io-index |
| autocfg | 1.5.0 | registry+https://github.com/rust-lang/crates.io-index |
| bumpalo | 3.20.2 | registry+https://github.com/rust-lang/crates.io-index |
| cast | 0.3.0 | registry+https://github.com/rust-lang/crates.io-index |
| cc | 1.2.58 | registry+https://github.com/rust-lang/crates.io-index |
| cfg-if | 1.0.4 | registry+https://github.com/rust-lang/crates.io-index |
| find-msvc-tools | 0.1.9 | registry+https://github.com/rust-lang/crates.io-index |
| futures-core | 0.3.32 | registry+https://github.com/rust-lang/crates.io-index |
| futures-task | 0.3.32 | registry+https://github.com/rust-lang/crates.io-index |
| futures-util | 0.3.32 | registry+https://github.com/rust-lang/crates.io-index |
| itoa | 1.0.18 | registry+https://github.com/rust-lang/crates.io-index |
| js-sys | 0.3.106 | registry+https://github.com/rust-lang/crates.io-index |
| libm | 0.2.16 | registry+https://github.com/rust-lang/crates.io-index |
| memchr | 2.8.0 | registry+https://github.com/rust-lang/crates.io-index |
| minicov | 0.3.8 | registry+https://github.com/rust-lang/crates.io-index |
| nu-ansi-term | 0.50.3 | registry+https://github.com/rust-lang/crates.io-index |
| num-traits | 0.2.19 | registry+https://github.com/rust-lang/crates.io-index |
| once_cell | 1.21.4 | registry+https://github.com/rust-lang/crates.io-index |
| oorandom | 11.1.5 | registry+https://github.com/rust-lang/crates.io-index |
| pin-project-lite | 0.2.17 | registry+https://github.com/rust-lang/crates.io-index |
| privacy-guardrail-wasm | 0.1.0 | local |
| proc-macro2 | 1.0.106 | registry+https://github.com/rust-lang/crates.io-index |
| quote | 1.0.45 | registry+https://github.com/rust-lang/crates.io-index |
| regex | 1.12.3 | registry+https://github.com/rust-lang/crates.io-index |
| regex-automata | 0.4.14 | registry+https://github.com/rust-lang/crates.io-index |
| regex-syntax | 0.8.10 | registry+https://github.com/rust-lang/crates.io-index |
| rustversion | 1.0.22 | registry+https://github.com/rust-lang/crates.io-index |
| same-file | 1.0.6 | registry+https://github.com/rust-lang/crates.io-index |
| serde | 1.0.228 | registry+https://github.com/rust-lang/crates.io-index |
| serde_core | 1.0.228 | registry+https://github.com/rust-lang/crates.io-index |
| serde_derive | 1.0.228 | registry+https://github.com/rust-lang/crates.io-index |
| serde_json | 1.0.149 | registry+https://github.com/rust-lang/crates.io-index |
| shlex | 1.3.0 | registry+https://github.com/rust-lang/crates.io-index |
| slab | 0.4.12 | registry+https://github.com/rust-lang/crates.io-index |
| syn | 2.0.117 | registry+https://github.com/rust-lang/crates.io-index |
| syn | 3.0.8 | registry+https://github.com/rust-lang/crates.io-index |
| tokio | 1.53.2 | registry+https://github.com/rust-lang/crates.io-index |
| unicode-ident | 1.0.24 | registry+https://github.com/rust-lang/crates.io-index |
| walkdir | 2.5.0 | registry+https://github.com/rust-lang/crates.io-index |
| wasm-bindgen | 0.2.129 | registry+https://github.com/rust-lang/crates.io-index |
| wasm-bindgen-futures | 0.4.79 | registry+https://github.com/rust-lang/crates.io-index |
| wasm-bindgen-macro | 0.2.129 | registry+https://github.com/rust-lang/crates.io-index |
| wasm-bindgen-macro-support | 0.2.129 | registry+https://github.com/rust-lang/crates.io-index |
| wasm-bindgen-shared | 0.2.129 | registry+https://github.com/rust-lang/crates.io-index |
| wasm-bindgen-test | 0.3.79 | registry+https://github.com/rust-lang/crates.io-index |
| wasm-bindgen-test-macro | 0.3.79 | registry+https://github.com/rust-lang/crates.io-index |
| wasm-bindgen-test-shared | 0.2.129 | registry+https://github.com/rust-lang/crates.io-index |
| winapi-util | 0.1.11 | registry+https://github.com/rust-lang/crates.io-index |
| windows-link | 0.2.1 | registry+https://github.com/rust-lang/crates.io-index |
| windows-sys | 0.61.2 | registry+https://github.com/rust-lang/crates.io-index |
| zmij | 1.0.21 | registry+https://github.com/rust-lang/crates.io-index |

## Go modules

| Module root | Go requirements | Note |
| --- | ---: | --- |
| `native-messaging-host/go.mod` | 0 | Native messaging host (shipped separately) |
| `bifrost-plugin/go.mod` | 25 | Bifrost plugin (repository component) |
| `.bifrost/cli/go.mod (missing)` | 0 | Bifrost CLI (`.bifrost` submodule tree) |
| `.bifrost/core/go.mod (missing)` | 0 | Bifrost core (`.bifrost` submodule tree) |
| `.bifrost/framework/go.mod (missing)` | 0 | Bifrost framework (`.bifrost` submodule tree) |
| `.bifrost/transports/go.mod (missing)` | 0 | Bifrost transports (`.bifrost` submodule tree) |

### Native messaging host (shipped separately) — `native-messaging-host/go.mod` (0)

No external modules declared (Go standard library only).

### Bifrost plugin (repository component) — `bifrost-plugin/go.mod` (25)

<details>
<summary>Show 25 requirements</summary>

| Module | Version | Indirect |
| --- | --- | --- |
| github.com/bytedance/gopkg | v0.1.3 | yes |
| github.com/bytedance/sonic | v1.15.3-0.20260730064818-2a36d6da63e2 | yes |
| github.com/bytedance/sonic/loader | v0.5.2 | yes |
| github.com/cloudwego/base64x | v0.1.6 | yes |
| github.com/google/jsonschema-go | v0.4.3 | yes |
| github.com/google/uuid | v1.6.0 | yes |
| github.com/klauspost/compress | v1.20.3 | yes |
| github.com/klauspost/cpuid/v2 | v2.3.0 | yes |
| github.com/mark3labs/mcp-go | v1.5.0 | yes |
| github.com/maximhq/bifrost/core | v0.0.0 | no |
| github.com/molecule-man/go-brrr | v1.0.1 | yes |
| github.com/santhosh-tekuri/jsonschema/v6 | v6.0.2 | yes |
| github.com/spf13/cast | v1.10.0 | yes |
| github.com/tidwall/gjson | v1.18.0 | yes |
| github.com/tidwall/match | v1.1.1 | yes |
| github.com/tidwall/pretty | v1.2.1 | yes |
| github.com/tidwall/sjson | v1.2.5 | yes |
| github.com/twitchyliquid64/golang-asm | v0.15.1 | yes |
| github.com/valyala/bytebufferpool | v1.0.0 | yes |
| github.com/valyala/fasthttp | v1.74.0 | yes |
| github.com/yosida95/uritemplate/v3 | v3.0.2 | yes |
| golang.org/x/arch | v0.23.0 | yes |
| golang.org/x/net | v0.62.0 | yes |
| golang.org/x/sys | v0.49.0 | yes |
| golang.org/x/text | v0.43.0 | yes |

</details>

### Bifrost CLI (`.bifrost` submodule tree) — `.bifrost/cli/go.mod` (0)

go.mod not present in this checkout.

### Bifrost core (`.bifrost` submodule tree) — `.bifrost/core/go.mod` (0)

go.mod not present in this checkout.

### Bifrost framework (`.bifrost` submodule tree) — `.bifrost/framework/go.mod` (0)

go.mod not present in this checkout.

### Bifrost transports (`.bifrost` submodule tree) — `.bifrost/transports/go.mod` (0)

go.mod not present in this checkout.

## Update and verification

```bash
npm run sbom:report          # regenerate docs/release/sbom.md
npm run sbom:report:check    # fail if docs/release/sbom.md is stale
npm run sbom                 # local npm-only CycloneDX baseline (gitignored)
```

For a release, download the signed `ai-browser-protect-sbom` artifact from the matching GitHub Actions run, verify its SHA-256 and Sigstore bundle as described in [verifying-artifacts.md](verifying-artifacts.md), and archive it with the release ZIP and this inventory.

## Known limits

- This tracked Markdown inventory is generated from committed lockfiles and manifests; it does not query the network for newer versions or vulnerabilities, and it is not a vulnerability database.
- Root and workspace npm tables include packages that lockfiles mark as production (`dev !== true`). Build-only/dev dependencies remain visible in the lockfiles and in the Syft repository-wide SBOM when present in the checkout.
- Go `go.sum` transitive closure, indirect platform modules, and build-image/toolchain packages are not enumerated here; `go.mod` requirements and the repository-wide Syft SBOM cover the module graph present at build time.
- Prepared local model files (`models/ner/...`) and built WASM binaries are release artifacts ignored by Git; this file records their source revision and license but not binary hashes. Release checksums and signatures live in `verifying-artifacts.md` and the release artifact directory.
- A license string in `package-lock.json` is the lockfile declaration; review `THIRD_PARTY_NOTICES.md` and upstream license files for authoritative terms.
- No statement here is a legal opinion or a KRITIS/CRA/NIS2 conformity certification. See [kritis-package/README.md](kritis-package/README.md) for the separate KRITIS evidence package and open gaps.
