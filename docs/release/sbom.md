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
| Bifrost UI (`.bifrost/ui`) | `.bifrost/ui/package-lock.json` | 435 | 683 |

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

### Bifrost UI (`.bifrost/ui`) — production npm packages (433)

<details>
<summary>Show 433 packages</summary>

| Package | Version | Direct | License (lockfile) |
| --- | --- | --- | --- |
| @babel/code-frame | 7.29.7 | no | MIT |
| @babel/generator | 7.29.7 | no | MIT |
| @babel/helper-globals | 7.29.7 | no | MIT |
| @babel/helper-module-imports | 7.29.7 | no | MIT |
| @babel/helper-string-parser | 7.29.7 | no | MIT |
| @babel/helper-validator-identifier | 7.29.7 | no | MIT |
| @babel/parser | 7.29.7 | no | MIT |
| @babel/runtime | 7.29.7 | no | MIT |
| @babel/template | 7.29.7 | no | MIT |
| @babel/traverse | 7.29.7 | no | MIT |
| @babel/types | 7.29.7 | no | MIT |
| @bprogress/core | 1.3.4 | yes | MIT |
| @dagrejs/dagre | 3.0.0 | yes | MIT |
| @dagrejs/graphlib | 4.0.1 | no | MIT |
| @date-fns/tz | 1.5.0 | yes | MIT |
| @dnd-kit/abstract | 0.3.2 | no | MIT |
| @dnd-kit/collision | 0.3.2 | no | MIT |
| @dnd-kit/dom | 0.3.2 | no | MIT |
| @dnd-kit/geometry | 0.3.2 | no | MIT |
| @dnd-kit/react | 0.3.2 | yes | MIT |
| @dnd-kit/state | 0.3.2 | no | MIT |
| @emotion/babel-plugin | 11.13.5 | no | MIT |
| @emotion/cache | 11.14.0 | no | MIT |
| @emotion/hash | 0.9.2 | no | MIT |
| @emotion/memoize | 0.9.0 | no | MIT |
| @emotion/react | 11.14.0 | no | MIT |
| @emotion/serialize | 1.3.3 | no | MIT |
| @emotion/sheet | 1.4.0 | no | MIT |
| @emotion/unitless | 0.10.0 | no | MIT |
| @emotion/use-insertion-effect-with-fallbacks | 1.2.0 | no | MIT |
| @emotion/utils | 1.4.2 | no | MIT |
| @emotion/weak-memoize | 0.4.0 | no | MIT |
| @floating-ui/core | 1.7.5 | no | MIT |
| @floating-ui/dom | 1.7.6 | no | MIT |
| @floating-ui/react-dom | 2.1.8 | no | MIT |
| @floating-ui/utils | 0.2.11 | no | MIT |
| @hookform/resolvers | 5.2.1 | yes | MIT |
| @jridgewell/gen-mapping | 0.3.13 | no | MIT |
| @jridgewell/resolve-uri | 3.1.2 | no | MIT |
| @jridgewell/sourcemap-codec | 1.5.5 | no | MIT |
| @jridgewell/trace-mapping | 0.3.31 | no | MIT |
| @monaco-editor/loader | 1.7.0 | no | MIT |
| @monaco-editor/react | 4.7.0 | yes | MIT |
| @number-flow/react | 0.6.0 | yes | MIT |
| @phosphor-icons/react | 2.1.9 | yes | MIT |
| @preact/signals-core | 1.14.2 | no | MIT |
| @radix-ui/number | 1.1.1 | no | MIT |
| @radix-ui/primitive | 1.1.3 | no | MIT |
| @radix-ui/react-accordion | 1.2.12 | yes | MIT |
| @radix-ui/react-alert-dialog | 1.1.15 | yes | MIT |
| @radix-ui/react-arrow | 1.1.7 | no | MIT |
| @radix-ui/react-aspect-ratio | 1.1.7 | yes | MIT |
| @radix-ui/react-avatar | 1.1.10 | yes | MIT |
| @radix-ui/react-checkbox | 1.3.3 | yes | MIT |
| @radix-ui/react-collapsible | 1.1.12 | yes | MIT |
| @radix-ui/react-collection | 1.1.7 | no | MIT |
| @radix-ui/react-compose-refs | 1.1.2 | no | MIT |
| @radix-ui/react-context | 1.1.2 | no | MIT |
| @radix-ui/react-dialog | 1.1.15 | yes | MIT |
| @radix-ui/react-direction | 1.1.1 | no | MIT |
| @radix-ui/react-dismissable-layer | 1.1.11 | no | MIT |
| @radix-ui/react-dropdown-menu | 2.1.16 | yes | MIT |
| @radix-ui/react-focus-guards | 1.1.3 | no | MIT |
| @radix-ui/react-focus-scope | 1.1.7 | no | MIT |
| @radix-ui/react-hover-card | 1.1.15 | yes | MIT |
| @radix-ui/react-id | 1.1.1 | no | MIT |
| @radix-ui/react-label | 2.1.7 | yes | MIT |
| @radix-ui/react-menu | 2.1.16 | no | MIT |
| @radix-ui/react-popover | 1.1.15 | yes | MIT |
| @radix-ui/react-popper | 1.2.8 | no | MIT |
| @radix-ui/react-portal | 1.1.9 | no | MIT |
| @radix-ui/react-presence | 1.1.5 | no | MIT |
| @radix-ui/react-primitive | 2.1.3 | no | MIT |
| @radix-ui/react-progress | 1.1.7 | yes | MIT |
| @radix-ui/react-roving-focus | 1.1.11 | no | MIT |
| @radix-ui/react-scroll-area | 1.2.10 | yes | MIT |
| @radix-ui/react-select | 2.2.6 | yes | MIT |
| @radix-ui/react-separator | 1.1.7 | yes | MIT |
| @radix-ui/react-slider | 1.3.6 | yes | MIT |
| @radix-ui/react-slot | 1.2.3 | yes | MIT |
| @radix-ui/react-switch | 1.2.6 | yes | MIT |
| @radix-ui/react-tabs | 1.1.13 | yes | MIT |
| @radix-ui/react-tooltip | 1.2.8 | yes | MIT |
| @radix-ui/react-use-callback-ref | 1.1.1 | no | MIT |
| @radix-ui/react-use-controllable-state | 1.2.2 | no | MIT |
| @radix-ui/react-use-effect-event | 0.0.2 | no | MIT |
| @radix-ui/react-use-escape-keydown | 1.1.1 | no | MIT |
| @radix-ui/react-use-is-hydrated | 0.1.0 | no | MIT |
| @radix-ui/react-use-layout-effect | 1.1.1 | no | MIT |
| @radix-ui/react-use-previous | 1.1.1 | no | MIT |
| @radix-ui/react-use-rect | 1.1.1 | no | MIT |
| @radix-ui/react-use-size | 1.1.1 | no | MIT |
| @radix-ui/react-visually-hidden | 1.2.3 | no | MIT |
| @radix-ui/rect | 1.1.1 | no | MIT |
| @react-querybuilder/core | 8.16.1 | no | MIT |
| @reduxjs/toolkit | 2.12.0 | no | MIT |
| @reduxjs/toolkit | 2.8.2 | yes | MIT |
| @shikijs/core | 3.23.0 | no | MIT |
| @shikijs/engine-javascript | 3.23.0 | no | MIT |
| @shikijs/engine-oniguruma | 3.23.0 | no | MIT |
| @shikijs/langs | 3.23.0 | no | MIT |
| @shikijs/themes | 3.23.0 | no | MIT |
| @shikijs/types | 3.23.0 | no | MIT |
| @shikijs/vscode-textmate | 10.0.2 | no | MIT |
| @standard-schema/spec | 1.0.0 | no | MIT |
| @standard-schema/spec | 1.1.0 | no | MIT |
| @standard-schema/utils | 0.3.0 | no | MIT |
| @tanstack/history | 1.162.0 | no | MIT |
| @tanstack/react-router | 1.170.5 | yes | MIT |
| @tanstack/react-store | 0.9.3 | no | MIT |
| @tanstack/react-table | 8.21.3 | yes | MIT |
| @tanstack/router-core | 1.171.3 | no | MIT |
| @tanstack/store | 0.9.3 | no | MIT |
| @tanstack/table-core | 8.21.3 | no | MIT |
| @ts-jison/common | 0.4.1-alpha.1 | no | MIT |
| @ts-jison/lexer | 0.4.1-alpha.1 | no | MIT |
| @ts-jison/parser | 0.4.1-alpha.1 | no | MIT |
| @types/d3-array | 3.2.2 | no | MIT |
| @types/d3-color | 3.1.3 | no | MIT |
| @types/d3-drag | 3.0.7 | no | MIT |
| @types/d3-ease | 3.0.2 | no | MIT |
| @types/d3-interpolate | 3.0.4 | no | MIT |
| @types/d3-path | 3.1.1 | no | MIT |
| @types/d3-scale | 4.0.9 | no | MIT |
| @types/d3-selection | 3.0.11 | no | MIT |
| @types/d3-shape | 3.1.8 | no | MIT |
| @types/d3-time | 3.0.4 | no | MIT |
| @types/d3-timer | 3.0.2 | no | MIT |
| @types/d3-transition | 3.0.9 | no | MIT |
| @types/d3-zoom | 3.0.8 | no | MIT |
| @types/debug | 4.1.13 | no | MIT |
| @types/estree | 1.0.9 | no | MIT |
| @types/estree-jsx | 1.0.5 | no | MIT |
| @types/hast | 3.0.4 | no | MIT |
| @types/hoist-non-react-statics | 3.3.7 | no | MIT |
| @types/mdast | 4.0.4 | no | MIT |
| @types/ms | 2.1.0 | no | MIT |
| @types/pako | 2.0.4 | no | MIT |
| @types/parse-json | 4.0.2 | no | MIT |
| @types/raf | 3.4.3 | no | MIT |
| @types/react | 19.2.7 | no | MIT |
| @types/react-dom | 19.2.3 | no | MIT |
| @types/react-transition-group | 4.4.12 | no | MIT |
| @types/trusted-types | 2.0.7 | no | MIT |
| @types/unist | 2.0.11 | no | MIT |
| @types/unist | 3.0.3 | no | MIT |
| @types/use-sync-external-store | 0.0.6 | no | MIT |
| @ungap/structured-clone | 1.3.1 | no | ISC |
| @xyflow/react | 12.10.1 | yes | MIT |
| @xyflow/system | 0.0.75 | no | MIT |
| agent-base | 6.0.2 | no | MIT |
| aria-hidden | 1.2.6 | no | MIT |
| asynckit | 0.4.0 | no | MIT |
| axios | 1.20.0 | yes | MIT |
| babel-plugin-macros | 3.1.0 | no | MIT |
| bail | 2.0.2 | no | MIT |
| base64-arraybuffer | 1.0.2 | no | MIT |
| call-bind-apply-helpers | 1.0.2 | no | MIT |
| callsites | 3.1.0 | no | MIT |
| canvas-confetti | 1.9.3 | yes | ISC |
| canvg | 3.0.11 | no | MIT |
| ccount | 2.0.1 | no | MIT |
| character-entities | 2.0.2 | no | MIT |
| character-entities-html4 | 2.1.0 | no | MIT |
| character-entities-legacy | 3.0.0 | no | MIT |
| character-reference-invalid | 2.0.1 | no | MIT |
| class-variance-authority | 0.7.1 | yes | Apache-2.0 |
| classcat | 5.0.5 | no | MIT |
| clsx | 2.1.1 | yes | MIT |
| cmdk | 1.1.1 | yes | MIT |
| combined-stream | 1.0.8 | no | MIT |
| comma-separated-tokens | 2.0.3 | no | MIT |
| convert-source-map | 1.9.0 | no | MIT |
| cookie | 1.1.1 | no | MIT |
| cookie-es | 3.1.1 | no | MIT |
| core-js | 3.49.0 | no | MIT |
| cosmiconfig | 7.1.0 | no | MIT |
| css-line-break | 2.1.0 | no | MIT |
| csstype | 3.2.3 | no | MIT |
| d3-array | 3.2.4 | no | ISC |
| d3-color | 3.1.0 | no | ISC |
| d3-dispatch | 3.0.1 | no | ISC |
| d3-drag | 3.0.0 | no | ISC |
| d3-ease | 3.0.1 | no | BSD-3-Clause |
| d3-format | 3.1.2 | no | ISC |
| d3-interpolate | 3.0.1 | no | ISC |
| d3-path | 3.1.0 | no | ISC |
| d3-scale | 4.0.2 | no | ISC |
| d3-selection | 3.0.0 | no | ISC |
| d3-shape | 3.2.0 | no | ISC |
| d3-time | 3.1.0 | no | ISC |
| d3-time-format | 4.1.0 | no | ISC |
| d3-timer | 3.0.1 | no | ISC |
| d3-transition | 3.0.1 | no | ISC |
| d3-zoom | 3.0.0 | no | ISC |
| date-fns | 4.1.0 | yes | MIT |
| date-fns-jalali | 4.1.0-0 | no | MIT |
| debug | 4.4.3 | no | MIT |
| decimal.js-light | 2.5.1 | no | MIT |
| decode-named-character-reference | 1.3.0 | no | MIT |
| delayed-stream | 1.0.0 | no | MIT |
| dequal | 2.0.3 | no | MIT |
| detect-node-es | 1.1.0 | no | MIT |
| devlop | 1.1.0 | no | MIT |
| dom-helpers | 5.2.1 | no | MIT |
| dompurify | 3.4.17 | no | (MPL-2.0 OR Apache-2.0) |
| dunder-proto | 1.0.1 | no | MIT |
| entities | 6.0.1 | no | BSD-2-Clause |
| error-ex | 1.3.4 | no | MIT |
| es-define-property | 1.0.1 | no | MIT |
| es-errors | 1.3.0 | no | MIT |
| es-object-atoms | 1.1.2 | no | MIT |
| es-set-tostringtag | 2.1.0 | no | MIT |
| es-toolkit | 1.45.1 | no | MIT |
| escape-string-regexp | 4.0.0 | no | MIT |
| escape-string-regexp | 5.0.0 | no | MIT |
| esm-env | 1.2.2 | no | MIT |
| estree-util-is-identifier-name | 3.0.0 | no | MIT |
| eventemitter3 | 5.0.4 | no | MIT |
| extend | 3.0.2 | no | MIT |
| fast-png | 6.4.0 | no | MIT |
| fflate | 0.8.3 | no | MIT |
| find-root | 1.1.0 | no | MIT |
| follow-redirects | 1.16.2 | no | MIT |
| form-data | 4.0.6 | no | MIT |
| function-bind | 1.1.2 | no | MIT |
| get-intrinsic | 1.3.0 | no | MIT |
| get-nonce | 1.0.1 | no | MIT |
| get-proto | 1.0.1 | no | MIT |
| gopd | 1.2.0 | no | MIT |
| has-symbols | 1.1.0 | no | MIT |
| has-tostringtag | 1.0.2 | no | MIT |
| hasown | 2.0.4 | no | MIT |
| hast-util-from-parse5 | 8.0.3 | no | MIT |
| hast-util-parse-selector | 4.0.0 | no | MIT |
| hast-util-raw | 9.1.0 | no | MIT |
| hast-util-sanitize | 5.0.2 | no | MIT |
| hast-util-to-html | 9.0.5 | no | MIT |
| hast-util-to-jsx-runtime | 2.3.6 | no | MIT |
| hast-util-to-parse5 | 8.0.1 | no | MIT |
| hast-util-whitespace | 3.0.0 | no | MIT |
| hastscript | 9.0.1 | no | MIT |
| hoist-non-react-statics | 3.3.2 | no | BSD-3-Clause |
| html-parse-stringify | 4.0.1 | no | MIT |
| html-url-attributes | 3.0.1 | no | MIT |
| html-void-elements | 3.0.0 | no | MIT |
| html2canvas | 1.4.1 | no | MIT |
| html2canvas-pro | 2.0.2 | yes | MIT |
| https-proxy-agent | 5.0.1 | no | MIT |
| i18next | 26.4.1 | yes | MIT |
| i18next-browser-languagedetector | 8.2.1 | yes | MIT |
| immer | 10.2.0 | no | MIT |
| immer | 11.1.8 | no | MIT |
| import-fresh | 3.3.1 | no | MIT |
| inline-style-parser | 0.2.7 | no | MIT |
| internmap | 2.0.3 | no | ISC |
| iobuffer | 5.4.0 | no | MIT |
| is-alphabetical | 2.0.1 | no | MIT |
| is-alphanumerical | 2.0.1 | no | MIT |
| is-arrayish | 0.2.1 | no | MIT |
| is-core-module | 2.16.2 | no | MIT |
| is-decimal | 2.0.1 | no | MIT |
| is-hexadecimal | 2.0.1 | no | MIT |
| is-plain-obj | 4.1.0 | no | MIT |
| isbot | 5.1.40 | no | Unlicense |
| js-tokens | 4.0.0 | no | MIT |
| jsesc | 3.1.0 | no | MIT |
| json-parse-even-better-errors | 2.3.1 | no | MIT |
| jspdf | 4.2.1 | yes | MIT |
| lines-and-columns | 1.2.4 | no | MIT |
| lodash.isequal | 4.5.0 | yes | MIT |
| longest-streak | 3.1.0 | no | MIT |
| loose-envify | 1.4.0 | no | MIT |
| lucide-react | 0.552.0 | yes | ISC |
| markdown-table | 3.0.4 | no | MIT |
| marked | 17.0.6 | no | MIT |
| math-intrinsics | 1.1.0 | no | MIT |
| mdast-util-find-and-replace | 3.0.2 | no | MIT |
| mdast-util-from-markdown | 2.0.3 | no | MIT |
| mdast-util-gfm | 3.1.0 | no | MIT |
| mdast-util-gfm-autolink-literal | 2.0.1 | no | MIT |
| mdast-util-gfm-footnote | 2.1.0 | no | MIT |
| mdast-util-gfm-strikethrough | 2.0.0 | no | MIT |
| mdast-util-gfm-table | 2.0.0 | no | MIT |
| mdast-util-gfm-task-list-item | 2.0.0 | no | MIT |
| mdast-util-mdx-expression | 2.0.1 | no | MIT |
| mdast-util-mdx-jsx | 3.2.0 | no | MIT |
| mdast-util-mdxjs-esm | 2.0.1 | no | MIT |
| mdast-util-phrasing | 4.1.0 | no | MIT |
| mdast-util-to-hast | 13.2.1 | no | MIT |
| mdast-util-to-markdown | 2.1.2 | no | MIT |
| mdast-util-to-string | 4.0.0 | no | MIT |
| memoize-one | 6.0.0 | no | MIT |
| micromark | 4.0.2 | no | MIT |
| micromark-core-commonmark | 2.0.3 | no | MIT |
| micromark-extension-gfm | 3.0.0 | no | MIT |
| micromark-extension-gfm-autolink-literal | 2.1.0 | no | MIT |
| micromark-extension-gfm-footnote | 2.1.0 | no | MIT |
| micromark-extension-gfm-strikethrough | 2.1.0 | no | MIT |
| micromark-extension-gfm-table | 2.1.1 | no | MIT |
| micromark-extension-gfm-tagfilter | 2.0.0 | no | MIT |
| micromark-extension-gfm-task-list-item | 2.1.0 | no | MIT |
| micromark-factory-destination | 2.0.1 | no | MIT |
| micromark-factory-label | 2.0.1 | no | MIT |
| micromark-factory-space | 2.0.1 | no | MIT |
| micromark-factory-title | 2.0.1 | no | MIT |
| micromark-factory-whitespace | 2.0.1 | no | MIT |
| micromark-util-character | 2.1.1 | no | MIT |
| micromark-util-chunked | 2.0.1 | no | MIT |
| micromark-util-classify-character | 2.0.1 | no | MIT |
| micromark-util-combine-extensions | 2.0.1 | no | MIT |
| micromark-util-decode-numeric-character-reference | 2.0.2 | no | MIT |
| micromark-util-decode-string | 2.0.1 | no | MIT |
| micromark-util-encode | 2.0.1 | no | MIT |
| micromark-util-html-tag-name | 2.0.1 | no | MIT |
| micromark-util-normalize-identifier | 2.0.1 | no | MIT |
| micromark-util-resolve-all | 2.0.1 | no | MIT |
| micromark-util-sanitize-uri | 2.0.1 | no | MIT |
| micromark-util-subtokenize | 2.1.0 | no | MIT |
| micromark-util-symbol | 2.0.1 | no | MIT |
| micromark-util-types | 2.0.2 | no | MIT |
| mime-db | 1.52.0 | no | MIT |
| mime-types | 2.1.35 | no | MIT |
| monaco-editor | 0.52.2 | yes | MIT |
| ms | 2.1.3 | no | MIT |
| next-themes | 0.4.6 | yes | MIT |
| number-flow | 0.6.0 | no | MIT |
| numeric-quantity | 3.2.1 | no | MIT |
| nuqs | 2.8.8 | yes | MIT |
| object-assign | 4.1.1 | no | MIT |
| oniguruma-parser | 0.12.2 | no | MIT |
| oniguruma-to-es | 4.3.6 | no | MIT |
| pako | 2.1.0 | no | (MIT AND Zlib) |
| parent-module | 1.0.1 | no | MIT |
| parse-entities | 4.0.2 | no | MIT |
| parse-json | 5.2.0 | no | MIT |
| parse5 | 7.3.0 | no | MIT |
| path-parse | 1.0.7 | no | MIT |
| path-type | 4.0.0 | no | MIT |
| performance-now | 2.1.0 | no | MIT |
| picocolors | 1.1.1 | no | ISC |
| prop-types | 15.8.1 | no | MIT |
| property-information | 7.1.0 | no | MIT |
| proxy-from-env | 2.1.0 | no | MIT |
| raf | 3.4.1 | no | MIT |
| react | 19.2.3 | yes | MIT |
| react-cookie | 8.0.1 | yes | MIT |
| react-day-picker | 9.11.1 | yes | MIT |
| react-dom | 19.2.3 | yes | MIT |
| react-hook-form | 7.62.0 | yes | MIT |
| react-hotkeys-hook | 5.2.4 | yes | MIT |
| react-i18next | 17.0.13 | yes | MIT |
| react-is | 16.13.1 | no | MIT |
| react-is | 19.2.6 | no | MIT |
| react-querybuilder | 8.11.1 | yes | MIT |
| react-redux | 9.3.0 | no | MIT |
| react-remove-scroll | 2.7.2 | no | MIT |
| react-remove-scroll-bar | 2.3.8 | no | MIT |
| react-resizable-panels | 4.5.3 | yes | MIT |
| react-select | 5.10.2 | yes | MIT |
| react-style-singleton | 2.2.3 | no | MIT |
| react-textarea-autosize | 8.5.9 | yes | MIT |
| react-transition-group | 4.4.5 | no | BSD-3-Clause |
| recharts | 3.8.1 | yes | MIT |
| redux | 5.0.1 | no | MIT |
| redux-thunk | 3.1.0 | no | MIT |
| regenerator-runtime | 0.13.11 | no | MIT |
| regex | 6.1.0 | no | MIT |
| regex-recursion | 6.0.2 | no | MIT |
| regex-utilities | 2.3.0 | no | MIT |
| rehype-harden | 1.1.8 | no | MIT |
| rehype-raw | 7.0.0 | no | MIT |
| rehype-sanitize | 6.0.0 | no | MIT |
| remark-gfm | 4.0.1 | no | MIT |
| remark-parse | 11.0.0 | no | MIT |
| remark-rehype | 11.1.2 | no | MIT |
| remark-stringify | 11.0.0 | no | MIT |
| remend | 1.2.1 | no | Apache-2.0 |
| reselect | 5.1.1 | no | MIT |
| reselect | 5.2.0 | no | MIT |
| resolve | 1.22.12 | no | MIT |
| resolve-from | 4.0.0 | no | MIT |
| rgbcolor | 1.0.1 | no | MIT OR SEE LICENSE IN FEEL-FREE.md |
| scheduler | 0.27.0 | no | MIT |
| seroval | 1.6.11 | no | MIT |
| seroval-plugins | 1.5.4 | no | MIT |
| shiki | 3.23.0 | yes | MIT |
| sonner | 2.0.7 | yes | MIT |
| source-map | 0.5.7 | no | BSD-3-Clause |
| space-separated-tokens | 2.0.2 | no | MIT |
| stackblur-canvas | 2.7.0 | no | MIT |
| state-local | 1.0.7 | no | MIT |
| streamdown | 2.3.0 | yes | Apache-2.0 |
| stringify-entities | 4.0.4 | no | MIT |
| style-to-js | 1.1.21 | no | MIT |
| style-to-object | 1.0.14 | no | MIT |
| stylis | 4.2.0 | no | MIT |
| supports-preserve-symlinks-flag | 1.0.0 | no | MIT |
| svg-pathdata | 6.0.3 | no | MIT |
| tailwind-merge | 3.3.1 | yes | MIT |
| tailwind-merge | 3.6.0 | no | MIT |
| text-segmentation | 1.0.3 | no | MIT |
| tiny-invariant | 1.3.3 | no | MIT |
| trim-lines | 3.0.1 | no | MIT |
| trough | 2.2.0 | no | MIT |
| tslib | 2.8.1 | no | 0BSD |
| tw-animate-css | 1.3.7 | yes | MIT |
| typescript | 5.9.2 | no | Apache-2.0 |
| unified | 11.0.5 | no | MIT |
| unist-util-is | 6.0.1 | no | MIT |
| unist-util-position | 5.0.0 | no | MIT |
| unist-util-stringify-position | 4.0.0 | no | MIT |
| unist-util-visit | 5.1.0 | no | MIT |
| unist-util-visit-parents | 6.0.2 | no | MIT |
| universal-cookie | 8.1.2 | no | MIT |
| use-callback-ref | 1.3.3 | no | MIT |
| use-composed-ref | 1.4.0 | no | MIT |
| use-isomorphic-layout-effect | 1.2.1 | no | MIT |
| use-latest | 1.3.0 | no | MIT |
| use-sidecar | 1.1.3 | no | MIT |
| use-sync-external-store | 1.6.0 | no | MIT |
| utrie | 1.0.2 | no | MIT |
| uuid | 14.0.0 | yes | MIT |
| vfile | 6.0.3 | no | MIT |
| vfile-location | 5.0.3 | no | MIT |
| vfile-message | 4.0.3 | no | MIT |
| victory-vendor | 37.3.6 | no | MIT AND ISC |
| web-namespaces | 2.0.1 | no | MIT |
| yaml | 1.10.3 | no | ISC |
| yaml | 2.9.1 | yes | ISC |
| zod | 4.6.7 | yes | MIT |
| zustand | 4.5.7 | no | MIT |
| zwitch | 2.0.4 | no | MIT |

</details>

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
| `.bifrost/cli/go.mod` | 45 | Bifrost CLI (`.bifrost` submodule tree) |
| `.bifrost/core/go.mod` | 78 | Bifrost core (`.bifrost` submodule tree) |
| `.bifrost/framework/go.mod` | 168 | Bifrost framework (`.bifrost` submodule tree) |
| `.bifrost/transports/go.mod` | 236 | Bifrost transports (`.bifrost` submodule tree) |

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

### Bifrost CLI (`.bifrost` submodule tree) — `.bifrost/cli/go.mod` (45)

<details>
<summary>Show 45 requirements</summary>

| Module | Version | Indirect |
| --- | --- | --- |
| al.essio.dev/pkg/shellescape | v1.5.1 | yes |
| github.com/atotto/clipboard | v0.1.4 | yes |
| github.com/aymanbagabas/go-osc52/v2 | v2.0.1 | yes |
| github.com/bytedance/gopkg | v0.1.3 | yes |
| github.com/bytedance/sonic | v1.15.3-0.20260730064818-2a36d6da63e2 | no |
| github.com/bytedance/sonic/loader | v0.5.2 | yes |
| github.com/charmbracelet/bubbles | v1.0.0 | no |
| github.com/charmbracelet/bubbletea | v1.3.10 | no |
| github.com/charmbracelet/colorprofile | v0.4.1 | yes |
| github.com/charmbracelet/lipgloss | v1.1.0 | no |
| github.com/charmbracelet/x/ansi | v0.11.6 | yes |
| github.com/charmbracelet/x/cellbuf | v0.0.15 | yes |
| github.com/charmbracelet/x/term | v0.2.2 | yes |
| github.com/clipperhouse/displaywidth | v0.9.0 | yes |
| github.com/clipperhouse/stringish | v0.1.1 | yes |
| github.com/clipperhouse/uax29/v2 | v2.5.0 | yes |
| github.com/cloudwego/base64x | v0.1.6 | yes |
| github.com/creack/pty | v1.1.24 | no |
| github.com/danieljoos/wincred | v1.2.2 | yes |
| github.com/davecgh/go-spew | v1.1.2-0.20180830191138-d8f796af33cc | yes |
| github.com/erikgeiser/coninput | v0.0.0-20211004153227-1c3628e74d0f | yes |
| github.com/godbus/dbus/v5 | v5.1.0 | yes |
| github.com/klauspost/cpuid/v2 | v2.3.0 | yes |
| github.com/kr/pretty | v0.3.1 | yes |
| github.com/lucasb-eyer/go-colorful | v1.3.0 | yes |
| github.com/mattn/go-isatty | v0.0.24 | yes |
| github.com/mattn/go-localereader | v0.0.1 | yes |
| github.com/mattn/go-runewidth | v0.0.19 | yes |
| github.com/maximhq/vt10x | v0.0.0-20260512083720-59f1625bf5d0 | no |
| github.com/muesli/ansi | v0.0.0-20230316100256-276c6243b2f6 | yes |
| github.com/muesli/cancelreader | v0.2.2 | yes |
| github.com/muesli/termenv | v0.16.0 | yes |
| github.com/rivo/uniseg | v0.4.7 | yes |
| github.com/rogpeppe/go-internal | v1.14.1 | yes |
| github.com/stretchr/testify | v1.12.1 | yes |
| github.com/twitchyliquid64/golang-asm | v0.15.1 | yes |
| github.com/xo/terminfo | v0.0.0-20220910002029-abceb7e1c41e | yes |
| github.com/zalando/go-keyring | v0.2.6 | no |
| golang.org/x/arch | v0.23.0 | yes |
| golang.org/x/exp | v0.0.0-20260529124908-c761662dc8c9 | yes |
| golang.org/x/sys | v0.49.0 | no |
| golang.org/x/term | v0.47.0 | no |
| golang.org/x/text | v0.43.0 | yes |
| gopkg.in/check.v1 | v1.0.0-20201130134442-10cb98267c6c | yes |
| gopkg.in/yaml.v3 | v3.0.1 | no |

</details>

### Bifrost core (`.bifrost` submodule tree) — `.bifrost/core/go.mod` (78)

<details>
<summary>Show 78 requirements</summary>

| Module | Version | Indirect |
| --- | --- | --- |
| cloud.google.com/go | v0.123.0 | no |
| cloud.google.com/go/compute/metadata | v0.9.0 | yes |
| github.com/a2aproject/a2a-go/v2 | v2.8.0 | no |
| github.com/andybalholm/brotli | v1.2.8 | no |
| github.com/aws/aws-sdk-go-v2 | v1.42.0 | no |
| github.com/aws/aws-sdk-go-v2/aws/protocol/eventstream | v1.7.10 | no |
| github.com/aws/aws-sdk-go-v2/config | v1.32.14 | no |
| github.com/aws/aws-sdk-go-v2/credentials | v1.19.14 | no |
| github.com/aws/aws-sdk-go-v2/feature/ec2/imds | v1.18.21 | no |
| github.com/aws/aws-sdk-go-v2/internal/configsources | v1.4.29 | yes |
| github.com/aws/aws-sdk-go-v2/internal/endpoints/v2 | v2.7.29 | yes |
| github.com/aws/aws-sdk-go-v2/internal/ini | v1.8.6 | yes |
| github.com/aws/aws-sdk-go-v2/internal/v4a | v1.4.22 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/accept-encoding | v1.13.7 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/checksum | v1.9.13 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/presigned-url | v1.13.21 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/s3shared | v1.19.21 | yes |
| github.com/aws/aws-sdk-go-v2/service/s3 | v1.99.0 | no |
| github.com/aws/aws-sdk-go-v2/service/signin | v1.0.9 | yes |
| github.com/aws/aws-sdk-go-v2/service/sso | v1.30.15 | yes |
| github.com/aws/aws-sdk-go-v2/service/ssooidc | v1.35.19 | yes |
| github.com/aws/aws-sdk-go-v2/service/sts | v1.41.10 | no |
| github.com/aws/smithy-go | v1.27.1 | no |
| github.com/Azure/azure-sdk-for-go/sdk/azcore | v1.20.0 | no |
| github.com/Azure/azure-sdk-for-go/sdk/azidentity | v1.13.1 | no |
| github.com/Azure/azure-sdk-for-go/sdk/internal | v1.11.2 | yes |
| github.com/AzureAD/microsoft-authentication-library-for-go | v1.6.0 | yes |
| github.com/bytedance/gopkg | v0.1.3 | yes |
| github.com/bytedance/sonic | v1.15.3-0.20260730064818-2a36d6da63e2 | no |
| github.com/bytedance/sonic/loader | v0.5.2 | yes |
| github.com/canonical/starlark | v0.0.0-20260428155828-9a81051fac39 | no |
| github.com/cespare/xxhash/v2 | v2.3.0 | no |
| github.com/cloudwego/base64x | v0.1.6 | yes |
| github.com/davecgh/go-spew | v1.1.2-0.20180830191138-d8f796af33cc | yes |
| github.com/dlclark/regexp2 | v1.11.4 | yes |
| github.com/dlclark/regexp2/v2 | v2.5.1 | no |
| github.com/fasthttp/websocket | v1.5.12 | no |
| github.com/golang-jwt/jwt/v5 | v5.3.1 | no |
| github.com/google/jsonschema-go | v0.4.3 | yes |
| github.com/google/uuid | v1.6.0 | no |
| github.com/hajimehoshi/go-mp3 | v0.3.4 | no |
| github.com/klauspost/compress | v1.20.3 | no |
| github.com/klauspost/cpuid/v2 | v2.3.0 | yes |
| github.com/kylelemons/godebug | v1.1.0 | yes |
| github.com/mark3labs/mcp-go | v1.5.0 | no |
| github.com/mattn/go-colorable | v0.1.14 | yes |
| github.com/mattn/go-isatty | v0.0.24 | yes |
| github.com/molecule-man/go-brrr | v1.0.1 | yes |
| github.com/pkg/browser | v0.0.0-20240102092130-5ac0b6a4141c | yes |
| github.com/rs/zerolog | v1.34.0 | no |
| github.com/santhosh-tekuri/jsonschema/v6 | v6.0.2 | yes |
| github.com/savsgio/gotils | v0.0.0-20250408102913-196191ec6287 | yes |
| github.com/spf13/cast | v1.10.0 | yes |
| github.com/stretchr/testify | v1.12.1 | no |
| github.com/tidwall/gjson | v1.18.0 | no |
| github.com/tidwall/match | v1.1.1 | yes |
| github.com/tidwall/pretty | v1.2.1 | yes |
| github.com/tidwall/sjson | v1.2.5 | no |
| github.com/tiktoken-go/tokenizer | v0.10.0 | no |
| github.com/twitchyliquid64/golang-asm | v0.15.1 | yes |
| github.com/valyala/bytebufferpool | v1.0.0 | yes |
| github.com/valyala/fasthttp | v1.74.0 | no |
| github.com/yosida95/uritemplate/v3 | v3.0.2 | yes |
| go.opentelemetry.io/otel | v1.47.0 | yes |
| go.opentelemetry.io/otel/sdk/metric | v1.47.0 | yes |
| go.yaml.in/yaml/v3 | v3.0.5 | yes |
| golang.org/x/arch | v0.23.0 | yes |
| golang.org/x/crypto | v0.58.1-0.20261009181718-2f1f834330b2 | yes |
| golang.org/x/mod | v0.41.0 | no |
| golang.org/x/net | v0.62.0 | no |
| golang.org/x/oauth2 | v0.36.0 | no |
| golang.org/x/sync | v0.24.0 | no |
| golang.org/x/sys | v0.49.0 | yes |
| golang.org/x/text | v0.43.0 | no |
| google.golang.org/genproto/googleapis/api | v0.0.0-20260928230214-8a89bd6388cc | yes |
| google.golang.org/genproto/googleapis/rpc | v0.0.0-20260928230214-8a89bd6388cc | yes |
| google.golang.org/grpc | v1.83.2 | no |
| google.golang.org/protobuf | v1.36.12 | yes |

</details>

### Bifrost framework (`.bifrost` submodule tree) — `.bifrost/framework/go.mod` (168)

<details>
<summary>Show 168 requirements</summary>

| Module | Version | Indirect |
| --- | --- | --- |
| cel.dev/expr | v0.25.2 | yes |
| cloud.google.com/go | v0.123.0 | yes |
| cloud.google.com/go/auth | v0.20.0 | yes |
| cloud.google.com/go/auth/oauth2adapt | v0.2.8 | yes |
| cloud.google.com/go/compute/metadata | v0.9.0 | yes |
| cloud.google.com/go/iam | v1.7.0 | yes |
| cloud.google.com/go/monitoring | v1.24.3 | yes |
| cloud.google.com/go/storage | v1.62.1 | no |
| github.com/a2aproject/a2a-go/v2 | v2.8.0 | no |
| github.com/andybalholm/brotli | v1.2.8 | yes |
| github.com/apapsch/go-jsonmerge/v2 | v2.0.0 | yes |
| github.com/aws/aws-sdk-go-v2 | v1.42.0 | no |
| github.com/aws/aws-sdk-go-v2/aws/protocol/eventstream | v1.7.10 | yes |
| github.com/aws/aws-sdk-go-v2/config | v1.32.14 | no |
| github.com/aws/aws-sdk-go-v2/credentials | v1.19.14 | no |
| github.com/aws/aws-sdk-go-v2/feature/ec2/imds | v1.18.21 | yes |
| github.com/aws/aws-sdk-go-v2/internal/configsources | v1.4.29 | yes |
| github.com/aws/aws-sdk-go-v2/internal/endpoints/v2 | v2.7.29 | yes |
| github.com/aws/aws-sdk-go-v2/internal/ini | v1.8.6 | yes |
| github.com/aws/aws-sdk-go-v2/internal/v4a | v1.4.22 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/accept-encoding | v1.13.7 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/checksum | v1.9.13 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/presigned-url | v1.13.21 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/s3shared | v1.19.21 | yes |
| github.com/aws/aws-sdk-go-v2/service/s3 | v1.99.0 | no |
| github.com/aws/aws-sdk-go-v2/service/signin | v1.0.9 | yes |
| github.com/aws/aws-sdk-go-v2/service/sso | v1.30.15 | yes |
| github.com/aws/aws-sdk-go-v2/service/ssooidc | v1.35.19 | yes |
| github.com/aws/aws-sdk-go-v2/service/sts | v1.41.10 | no |
| github.com/aws/smithy-go | v1.27.1 | yes |
| github.com/Azure/azure-sdk-for-go/sdk/azcore | v1.20.0 | no |
| github.com/Azure/azure-sdk-for-go/sdk/azidentity | v1.13.1 | no |
| github.com/Azure/azure-sdk-for-go/sdk/internal | v1.11.2 | yes |
| github.com/Azure/azure-sdk-for-go/sdk/storage/azblob | v1.6.4 | no |
| github.com/AzureAD/microsoft-authentication-library-for-go | v1.6.0 | yes |
| github.com/bytedance/gopkg | v0.1.3 | yes |
| github.com/bytedance/sonic | v1.15.3-0.20260730064818-2a36d6da63e2 | no |
| github.com/bytedance/sonic/loader | v0.5.2 | yes |
| github.com/canonical/starlark | v0.0.0-20260428155828-9a81051fac39 | yes |
| github.com/cespare/xxhash/v2 | v2.3.0 | yes |
| github.com/ClickHouse/ch-go | v0.65.0 | yes |
| github.com/ClickHouse/clickhouse-go/v2 | v2.32.0 | no |
| github.com/cloudwego/base64x | v0.1.6 | yes |
| github.com/cncf/xds/go | v0.0.0-20260202195803-dba9d589def2 | yes |
| github.com/dgryski/go-rendezvous | v0.0.0-20200823014737-9f7001d12a5f | yes |
| github.com/dlclark/regexp2/v2 | v2.5.1 | yes |
| github.com/envoyproxy/go-control-plane/envoy | v1.37.0 | yes |
| github.com/envoyproxy/protoc-gen-validate | v1.3.3 | yes |
| github.com/fasthttp/websocket | v1.5.12 | yes |
| github.com/felixge/httpsnoop | v1.1.0 | yes |
| github.com/go-faster/city | v1.0.1 | yes |
| github.com/go-faster/errors | v0.7.1 | yes |
| github.com/go-jose/go-jose/v4 | v4.1.6 | yes |
| github.com/go-logr/logr | v1.4.4 | yes |
| github.com/go-logr/stdr | v1.2.2 | yes |
| github.com/go-openapi/analysis | v0.26.2 | yes |
| github.com/go-openapi/errors | v0.22.8 | yes |
| github.com/go-openapi/jsonpointer | v1.0.0 | yes |
| github.com/go-openapi/jsonreference | v1.0.1 | yes |
| github.com/go-openapi/loads | v0.25.2 | yes |
| github.com/go-openapi/runtime | v0.33.0 | yes |
| github.com/go-openapi/runtime/server-middleware | v0.30.0 | yes |
| github.com/go-openapi/spec | v0.22.11 | yes |
| github.com/go-openapi/strfmt | v0.27.0 | no |
| github.com/go-openapi/swag | v0.29.1 | yes |
| github.com/go-openapi/swag/cmdutils | v0.29.1 | yes |
| github.com/go-openapi/swag/conv | v0.29.1 | yes |
| github.com/go-openapi/swag/fileutils | v0.29.1 | yes |
| github.com/go-openapi/swag/jsonutils | v0.29.1 | yes |
| github.com/go-openapi/swag/loading | v0.29.1 | yes |
| github.com/go-openapi/swag/mangling | v0.29.1 | yes |
| github.com/go-openapi/swag/netutils | v0.29.1 | yes |
| github.com/go-openapi/swag/pools | v0.29.1 | yes |
| github.com/go-openapi/swag/stringutils | v0.29.1 | yes |
| github.com/go-openapi/swag/typeutils | v0.29.1 | yes |
| github.com/go-openapi/swag/yamlutils | v0.29.1 | yes |
| github.com/go-openapi/validate | v0.26.5 | yes |
| github.com/go-viper/mapstructure/v2 | v2.5.0 | yes |
| github.com/golang-jwt/jwt/v5 | v5.3.1 | no |
| github.com/google/jsonschema-go | v0.4.3 | yes |
| github.com/google/s2a-go | v0.1.9 | yes |
| github.com/google/uuid | v1.6.0 | no |
| github.com/googleapis/enterprise-certificate-proxy | v0.3.16 | yes |
| github.com/googleapis/gax-go/v2 | v2.22.0 | yes |
| github.com/GoogleCloudPlatform/opentelemetry-operations-go/detectors/gcp | v1.33.0 | yes |
| github.com/GoogleCloudPlatform/opentelemetry-operations-go/exporter/metric | v0.55.0 | yes |
| github.com/GoogleCloudPlatform/opentelemetry-operations-go/internal/resourcemapping | v0.55.0 | yes |
| github.com/hashicorp/go-version | v1.9.0 | yes |
| github.com/jackc/pgpassfile | v1.0.0 | yes |
| github.com/jackc/pgservicefile | v0.0.0-20240606120523-5a60cdf6a761 | yes |
| github.com/jackc/pgx/v5 | v5.9.2 | no |
| github.com/jackc/puddle/v2 | v2.2.2 | yes |
| github.com/jinzhu/inflection | v1.0.0 | yes |
| github.com/jinzhu/now | v1.1.5 | yes |
| github.com/klauspost/compress | v1.20.3 | yes |
| github.com/klauspost/cpuid/v2 | v2.3.0 | yes |
| github.com/kylelemons/godebug | v1.1.0 | yes |
| github.com/mark3labs/mcp-go | v1.5.0 | no |
| github.com/mattn/go-colorable | v0.1.14 | yes |
| github.com/mattn/go-isatty | v0.0.24 | yes |
| github.com/mattn/go-sqlite3 | v1.14.32 | no |
| github.com/maximhq/bifrost/core | v1.17.0 | no |
| github.com/molecule-man/go-brrr | v1.0.1 | yes |
| github.com/oapi-codegen/runtime | v1.6.0 | yes |
| github.com/oklog/ulid/v2 | v2.1.2 | yes |
| github.com/parquet-go/bitpack | v1.0.0 | yes |
| github.com/parquet-go/jsonlite | v1.0.0 | yes |
| github.com/parquet-go/parquet-go | v0.32.0 | no |
| github.com/paulmach/orb | v0.11.1 | yes |
| github.com/philippgille/chromem-go | v0.7.0 | no |
| github.com/pierrec/lz4/v4 | v4.1.22 | yes |
| github.com/pinecone-io/go-pinecone/v5 | v5.3.0 | no |
| github.com/pkg/browser | v0.0.0-20240102092130-5ac0b6a4141c | yes |
| github.com/pkg/errors | v0.9.1 | yes |
| github.com/planetscale/vtprotobuf | v0.6.1-0.20240319094008-0393e58bdf10 | yes |
| github.com/qdrant/go-client | v1.16.2 | no |
| github.com/redis/go-redis/v9 | v9.17.2 | no |
| github.com/rs/zerolog | v1.34.0 | yes |
| github.com/santhosh-tekuri/jsonschema/v6 | v6.0.2 | yes |
| github.com/savsgio/gotils | v0.0.0-20250408102913-196191ec6287 | yes |
| github.com/segmentio/asm | v1.2.0 | yes |
| github.com/shopspring/decimal | v1.4.0 | yes |
| github.com/spf13/cast | v1.10.0 | yes |
| github.com/spiffe/go-spiffe/v2 | v2.7.0 | yes |
| github.com/stretchr/objx | v0.5.3 | yes |
| github.com/stretchr/testify | v1.12.1 | no |
| github.com/tidwall/gjson | v1.18.0 | no |
| github.com/tidwall/match | v1.1.1 | yes |
| github.com/tidwall/pretty | v1.2.1 | yes |
| github.com/tidwall/sjson | v1.2.5 | no |
| github.com/tiktoken-go/tokenizer | v0.10.0 | yes |
| github.com/twitchyliquid64/golang-asm | v0.15.1 | yes |
| github.com/twpayne/go-geom | v1.6.1 | yes |
| github.com/valyala/bytebufferpool | v1.0.0 | yes |
| github.com/valyala/fasthttp | v1.74.0 | no |
| github.com/weaviate/weaviate | v1.38.0 | no |
| github.com/weaviate/weaviate-go-client/v5 | v5.7.1 | no |
| github.com/yosida95/uritemplate/v3 | v3.0.2 | yes |
| go.opentelemetry.io/auto/sdk | v1.2.1 | yes |
| go.opentelemetry.io/contrib/detectors/gcp | v1.44.0 | yes |
| go.opentelemetry.io/contrib/instrumentation/google.golang.org/grpc/otelgrpc | v0.70.0 | yes |
| go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp | v0.70.0 | yes |
| go.opentelemetry.io/otel | v1.47.0 | yes |
| go.opentelemetry.io/otel/log | v1.47.0 | yes |
| go.opentelemetry.io/otel/metric | v1.47.0 | yes |
| go.opentelemetry.io/otel/sdk | v1.47.0 | yes |
| go.opentelemetry.io/otel/sdk/metric | v1.47.0 | yes |
| go.opentelemetry.io/otel/trace | v1.47.0 | yes |
| go.yaml.in/yaml/v3 | v3.0.5 | no |
| golang.org/x/arch | v0.23.0 | yes |
| golang.org/x/crypto | v0.58.1-0.20261009181718-2f1f834330b2 | no |
| golang.org/x/net | v0.62.0 | no |
| golang.org/x/oauth2 | v0.36.0 | yes |
| golang.org/x/sync | v0.24.0 | no |
| golang.org/x/sys | v0.49.0 | yes |
| golang.org/x/text | v0.43.0 | yes |
| golang.org/x/time | v0.15.0 | yes |
| google.golang.org/api | v0.282.0 | no |
| google.golang.org/genproto | v0.0.0-20260319201613-d00831a3d3e7 | yes |
| google.golang.org/genproto/googleapis/api | v0.0.0-20260928230214-8a89bd6388cc | yes |
| google.golang.org/genproto/googleapis/rpc | v0.0.0-20260928230214-8a89bd6388cc | yes |
| google.golang.org/grpc | v1.83.2 | no |
| google.golang.org/protobuf | v1.36.12 | no |
| gopkg.in/yaml.v3 | v3.0.1 | yes |
| gorm.io/driver/clickhouse | v0.7.0 | no |
| gorm.io/driver/postgres | v1.6.0 | no |
| gorm.io/driver/sqlite | v1.6.0 | no |
| gorm.io/gorm | v1.31.1 | no |

</details>

### Bifrost transports (`.bifrost` submodule tree) — `.bifrost/transports/go.mod` (236)

<details>
<summary>Show 236 requirements</summary>

| Module | Version | Indirect |
| --- | --- | --- |
| cel.dev/expr | v0.25.2 | yes |
| cloud.google.com/go | v0.123.0 | yes |
| cloud.google.com/go/auth | v0.20.0 | yes |
| cloud.google.com/go/auth/oauth2adapt | v0.2.8 | yes |
| cloud.google.com/go/compute/metadata | v0.9.0 | yes |
| cloud.google.com/go/iam | v1.7.0 | yes |
| cloud.google.com/go/monitoring | v1.24.3 | yes |
| cloud.google.com/go/storage | v1.62.1 | yes |
| dario.cat/mergo | v1.0.2 | yes |
| github.com/a2aproject/a2a-go/v2 | v2.8.0 | no |
| github.com/andybalholm/brotli | v1.2.8 | no |
| github.com/antlr4-go/antlr/v4 | v4.13.1 | yes |
| github.com/apapsch/go-jsonmerge/v2 | v2.0.0 | yes |
| github.com/aws/aws-sdk-go-v2 | v1.42.0 | yes |
| github.com/aws/aws-sdk-go-v2/aws/protocol/eventstream | v1.7.10 | no |
| github.com/aws/aws-sdk-go-v2/config | v1.32.14 | yes |
| github.com/aws/aws-sdk-go-v2/credentials | v1.19.14 | yes |
| github.com/aws/aws-sdk-go-v2/feature/ec2/imds | v1.18.21 | yes |
| github.com/aws/aws-sdk-go-v2/internal/configsources | v1.4.29 | yes |
| github.com/aws/aws-sdk-go-v2/internal/endpoints/v2 | v2.7.29 | yes |
| github.com/aws/aws-sdk-go-v2/internal/ini | v1.8.6 | yes |
| github.com/aws/aws-sdk-go-v2/internal/v4a | v1.4.22 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/accept-encoding | v1.13.7 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/checksum | v1.9.13 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/presigned-url | v1.13.21 | yes |
| github.com/aws/aws-sdk-go-v2/service/internal/s3shared | v1.19.21 | yes |
| github.com/aws/aws-sdk-go-v2/service/s3 | v1.99.0 | yes |
| github.com/aws/aws-sdk-go-v2/service/signin | v1.0.9 | yes |
| github.com/aws/aws-sdk-go-v2/service/sso | v1.30.15 | yes |
| github.com/aws/aws-sdk-go-v2/service/ssooidc | v1.35.19 | yes |
| github.com/aws/aws-sdk-go-v2/service/sts | v1.41.10 | yes |
| github.com/aws/smithy-go | v1.27.1 | yes |
| github.com/Azure/azure-sdk-for-go/sdk/azcore | v1.20.0 | yes |
| github.com/Azure/azure-sdk-for-go/sdk/azidentity | v1.13.1 | yes |
| github.com/Azure/azure-sdk-for-go/sdk/internal | v1.11.2 | yes |
| github.com/Azure/azure-sdk-for-go/sdk/storage/azblob | v1.6.4 | yes |
| github.com/AzureAD/microsoft-authentication-library-for-go | v1.6.0 | yes |
| github.com/beorn7/perks | v1.0.1 | yes |
| github.com/blevesearch/go-porterstemmer | v1.0.3 | yes |
| github.com/bytedance/gopkg | v0.1.3 | yes |
| github.com/bytedance/sonic | v1.15.3-0.20260730064818-2a36d6da63e2 | no |
| github.com/bytedance/sonic/loader | v0.5.2 | yes |
| github.com/canonical/starlark | v0.0.0-20260428155828-9a81051fac39 | yes |
| github.com/cenkalti/backoff/v5 | v5.0.3 | yes |
| github.com/cespare/xxhash/v2 | v2.3.0 | yes |
| github.com/ClickHouse/ch-go | v0.65.0 | yes |
| github.com/ClickHouse/clickhouse-go/v2 | v2.32.0 | yes |
| github.com/cloudflare/circl | v1.6.3 | yes |
| github.com/cloudwego/base64x | v0.1.6 | yes |
| github.com/cncf/xds/go | v0.0.0-20260202195803-dba9d589def2 | yes |
| github.com/cyphar/filepath-securejoin | v0.6.1 | yes |
| github.com/dgryski/go-rendezvous | v0.0.0-20200823014737-9f7001d12a5f | yes |
| github.com/dlclark/regexp2/v2 | v2.5.1 | yes |
| github.com/emirpasic/gods | v1.18.1 | yes |
| github.com/envoyproxy/go-control-plane/envoy | v1.37.0 | yes |
| github.com/envoyproxy/protoc-gen-validate | v1.3.3 | yes |
| github.com/fasthttp/router | v1.5.4 | no |
| github.com/fasthttp/websocket | v1.5.12 | no |
| github.com/felixge/httpsnoop | v1.1.0 | yes |
| github.com/go-faster/city | v1.0.1 | yes |
| github.com/go-faster/errors | v0.7.1 | yes |
| github.com/go-git/gcfg | v1.5.1-0.20230307220236-3a3c6141e376 | yes |
| github.com/go-git/go-billy/v5 | v5.9.0 | no |
| github.com/go-git/go-git/v5 | v5.19.2 | no |
| github.com/go-jose/go-jose/v4 | v4.1.6 | yes |
| github.com/go-logr/logr | v1.4.4 | yes |
| github.com/go-logr/stdr | v1.2.2 | yes |
| github.com/go-openapi/analysis | v0.26.2 | yes |
| github.com/go-openapi/errors | v0.22.8 | yes |
| github.com/go-openapi/jsonpointer | v1.0.0 | yes |
| github.com/go-openapi/jsonreference | v1.0.1 | yes |
| github.com/go-openapi/loads | v0.25.2 | yes |
| github.com/go-openapi/runtime | v0.33.0 | yes |
| github.com/go-openapi/runtime/server-middleware | v0.30.0 | yes |
| github.com/go-openapi/spec | v0.22.11 | yes |
| github.com/go-openapi/strfmt | v0.27.0 | yes |
| github.com/go-openapi/swag | v0.29.1 | yes |
| github.com/go-openapi/swag/cmdutils | v0.29.1 | yes |
| github.com/go-openapi/swag/conv | v0.29.1 | yes |
| github.com/go-openapi/swag/fileutils | v0.29.1 | yes |
| github.com/go-openapi/swag/jsonutils | v0.29.1 | yes |
| github.com/go-openapi/swag/loading | v0.29.1 | yes |
| github.com/go-openapi/swag/mangling | v0.29.1 | yes |
| github.com/go-openapi/swag/netutils | v0.29.1 | yes |
| github.com/go-openapi/swag/pools | v0.29.1 | yes |
| github.com/go-openapi/swag/stringutils | v0.29.1 | yes |
| github.com/go-openapi/swag/typeutils | v0.29.1 | yes |
| github.com/go-openapi/swag/yamlutils | v0.29.1 | yes |
| github.com/go-openapi/validate | v0.26.5 | yes |
| github.com/go-viper/mapstructure/v2 | v2.5.0 | yes |
| github.com/golang-jwt/jwt/v5 | v5.3.1 | no |
| github.com/golang/groupcache | v0.0.0-20241129210726-2c02b8208cf8 | yes |
| github.com/google/cel-go | v0.30.0 | yes |
| github.com/google/jsonschema-go | v0.4.3 | yes |
| github.com/google/pprof | v0.0.0-20260802141513-ef3492d7dac3 | no |
| github.com/google/s2a-go | v0.1.9 | yes |
| github.com/google/uuid | v1.6.0 | no |
| github.com/googleapis/enterprise-certificate-proxy | v0.3.16 | yes |
| github.com/googleapis/gax-go/v2 | v2.22.0 | yes |
| github.com/GoogleCloudPlatform/opentelemetry-operations-go/detectors/gcp | v1.33.0 | yes |
| github.com/GoogleCloudPlatform/opentelemetry-operations-go/exporter/metric | v0.55.0 | yes |
| github.com/GoogleCloudPlatform/opentelemetry-operations-go/internal/resourcemapping | v0.55.0 | yes |
| github.com/grpc-ecosystem/grpc-gateway/v2 | v2.30.0 | yes |
| github.com/hashicorp/go-version | v1.9.0 | yes |
| github.com/jackc/pgpassfile | v1.0.0 | yes |
| github.com/jackc/pgservicefile | v0.0.0-20240606120523-5a60cdf6a761 | yes |
| github.com/jackc/pgx/v5 | v5.9.2 | yes |
| github.com/jackc/puddle/v2 | v2.2.2 | yes |
| github.com/jaswdr/faker/v2 | v2.8.0 | yes |
| github.com/jbenet/go-context | v0.0.0-20150711004518-d14ea06fba99 | yes |
| github.com/jinzhu/inflection | v1.0.0 | yes |
| github.com/jinzhu/now | v1.1.5 | yes |
| github.com/kevinburke/ssh_config | v1.2.0 | yes |
| github.com/klauspost/compress | v1.20.3 | no |
| github.com/klauspost/cpuid/v2 | v2.3.0 | yes |
| github.com/kylelemons/godebug | v1.1.0 | yes |
| github.com/mark3labs/mcp-go | v1.5.0 | no |
| github.com/mattn/go-colorable | v0.1.14 | yes |
| github.com/mattn/go-isatty | v0.0.24 | yes |
| github.com/mattn/go-sqlite3 | v1.14.32 | yes |
| github.com/maximhq/bifrost/core | v1.17.0 | no |
| github.com/maximhq/bifrost/framework | v1.14.0 | no |
| github.com/maximhq/bifrost/plugins/compat | v0.5.8 | no |
| github.com/maximhq/bifrost/plugins/governance | v1.12.4 | no |
| github.com/maximhq/bifrost/plugins/logging | v1.13.0 | no |
| github.com/maximhq/bifrost/plugins/maxim | v1.7.19 | no |
| github.com/maximhq/bifrost/plugins/mocker | v1.6.19 | yes |
| github.com/maximhq/bifrost/plugins/modelcatalogresolver | v1.1.19 | no |
| github.com/maximhq/bifrost/plugins/otel | v1.6.9 | no |
| github.com/maximhq/bifrost/plugins/prompts | v1.1.19 | no |
| github.com/maximhq/bifrost/plugins/routing | v1.4.1 | no |
| github.com/maximhq/bifrost/plugins/semanticcache | v1.7.9 | no |
| github.com/maximhq/bifrost/plugins/telemetry | v1.9.9 | no |
| github.com/maximhq/maxim-go | v0.2.1 | yes |
| github.com/Microsoft/go-winio | v0.6.2 | yes |
| github.com/molecule-man/go-brrr | v1.0.1 | yes |
| github.com/munnerz/goautoneg | v0.0.0-20191010083416-a7dc8b61c822 | yes |
| github.com/oapi-codegen/runtime | v1.6.0 | yes |
| github.com/oklog/ulid/v2 | v2.1.2 | yes |
| github.com/onsi/gomega | v1.38.2 | yes |
| github.com/parquet-go/bitpack | v1.0.0 | yes |
| github.com/parquet-go/jsonlite | v1.0.0 | yes |
| github.com/parquet-go/parquet-go | v0.32.0 | yes |
| github.com/paulmach/orb | v0.11.1 | yes |
| github.com/philippgille/chromem-go | v0.7.0 | yes |
| github.com/pierrec/lz4/v4 | v4.1.22 | yes |
| github.com/pinecone-io/go-pinecone/v5 | v5.3.0 | yes |
| github.com/pion/datachannel | v1.6.3 | yes |
| github.com/pion/dtls/v3 | v3.1.9 | yes |
| github.com/pion/ice/v4 | v4.4.4 | no |
| github.com/pion/interceptor | v0.1.49 | yes |
| github.com/pion/logging | v0.2.4 | no |
| github.com/pion/mdns/v2 | v2.2.1 | yes |
| github.com/pion/randutil | v0.1.0 | yes |
| github.com/pion/rtcp | v1.2.18 | no |
| github.com/pion/rtp | v1.10.5 | yes |
| github.com/pion/sctp | v1.11.3 | yes |
| github.com/pion/sdp/v3 | v3.0.20 | yes |
| github.com/pion/srtp/v3 | v3.1.0 | yes |
| github.com/pion/stun/v4 | v4.0.1 | yes |
| github.com/pion/transport/v5 | v5.1.1 | no |
| github.com/pion/turn/v5 | v5.1.2 | yes |
| github.com/pion/webrtc/v4 | v4.2.22 | no |
| github.com/pjbgf/sha1cd | v0.6.0 | yes |
| github.com/pkg/browser | v0.0.0-20240102092130-5ac0b6a4141c | yes |
| github.com/pkg/errors | v0.9.1 | yes |
| github.com/planetscale/vtprotobuf | v0.6.1-0.20240319094008-0393e58bdf10 | yes |
| github.com/prometheus/client_golang | v1.23.3-0.20251103151724-a5ae20370e5e | no |
| github.com/prometheus/client_model | v0.6.2 | no |
| github.com/prometheus/common | v0.69.0 | yes |
| github.com/prometheus/procfs | v0.21.1 | yes |
| github.com/ProtonMail/go-crypto | v1.1.6 | yes |
| github.com/qdrant/go-client | v1.16.2 | yes |
| github.com/redis/go-redis/v9 | v9.17.2 | yes |
| github.com/rs/zerolog | v1.34.0 | yes |
| github.com/santhosh-tekuri/jsonschema/v6 | v6.0.2 | no |
| github.com/savsgio/gotils | v0.0.0-20250408102913-196191ec6287 | yes |
| github.com/segmentio/asm | v1.2.0 | yes |
| github.com/sergi/go-diff | v1.4.0 | yes |
| github.com/shopspring/decimal | v1.4.0 | yes |
| github.com/skeema/knownhosts | v1.3.1 | yes |
| github.com/spf13/cast | v1.10.0 | yes |
| github.com/spiffe/go-spiffe/v2 | v2.7.0 | yes |
| github.com/stretchr/objx | v0.5.3 | yes |
| github.com/stretchr/testify | v1.12.1 | no |
| github.com/tidwall/gjson | v1.18.0 | no |
| github.com/tidwall/match | v1.1.1 | yes |
| github.com/tidwall/pretty | v1.2.1 | yes |
| github.com/tidwall/sjson | v1.2.5 | no |
| github.com/tiktoken-go/tokenizer | v0.10.0 | yes |
| github.com/twitchyliquid64/golang-asm | v0.15.1 | yes |
| github.com/twpayne/go-geom | v1.6.1 | yes |
| github.com/valyala/bytebufferpool | v1.0.0 | yes |
| github.com/valyala/fasthttp | v1.74.0 | no |
| github.com/weaviate/weaviate | v1.38.0 | yes |
| github.com/weaviate/weaviate-go-client/v5 | v5.7.1 | yes |
| github.com/wlynxg/anet | v0.0.5 | yes |
| github.com/xanzy/ssh-agent | v0.3.3 | yes |
| github.com/yosida95/uritemplate/v3 | v3.0.2 | yes |
| go.opentelemetry.io/auto/sdk | v1.2.1 | yes |
| go.opentelemetry.io/contrib/detectors/gcp | v1.44.0 | yes |
| go.opentelemetry.io/contrib/instrumentation/google.golang.org/grpc/otelgrpc | v0.70.0 | yes |
| go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp | v0.70.0 | yes |
| go.opentelemetry.io/otel | v1.47.0 | yes |
| go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetricgrpc | v1.47.0 | yes |
| go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetrichttp | v1.47.0 | yes |
| go.opentelemetry.io/otel/log | v1.47.0 | yes |
| go.opentelemetry.io/otel/metric | v1.47.0 | yes |
| go.opentelemetry.io/otel/sdk | v1.47.0 | yes |
| go.opentelemetry.io/otel/sdk/metric | v1.47.0 | yes |
| go.opentelemetry.io/otel/trace | v1.47.0 | yes |
| go.opentelemetry.io/proto/otlp | v1.11.0 | no |
| go.uber.org/automaxprocs | v1.6.0 | no |
| go.yaml.in/yaml/v3 | v3.0.5 | yes |
| golang.org/x/arch | v0.23.0 | yes |
| golang.org/x/crypto | v0.58.1-0.20261009181718-2f1f834330b2 | yes |
| golang.org/x/exp | v0.0.0-20260529124908-c761662dc8c9 | yes |
| golang.org/x/mod | v0.41.0 | yes |
| golang.org/x/net | v0.62.0 | yes |
| golang.org/x/oauth2 | v0.36.0 | yes |
| golang.org/x/sync | v0.24.0 | no |
| golang.org/x/sys | v0.49.0 | yes |
| golang.org/x/text | v0.43.0 | no |
| golang.org/x/time | v0.15.0 | yes |
| google.golang.org/api | v0.282.0 | yes |
| google.golang.org/genproto | v0.0.0-20260319201613-d00831a3d3e7 | yes |
| google.golang.org/genproto/googleapis/api | v0.0.0-20260928230214-8a89bd6388cc | yes |
| google.golang.org/genproto/googleapis/rpc | v0.0.0-20260928230214-8a89bd6388cc | yes |
| google.golang.org/grpc | v1.83.2 | no |
| google.golang.org/protobuf | v1.36.12 | no |
| gopkg.in/warnings.v0 | v0.1.2 | yes |
| gopkg.in/yaml.v3 | v3.0.1 | yes |
| gorm.io/driver/clickhouse | v0.7.0 | yes |
| gorm.io/driver/postgres | v1.6.0 | yes |
| gorm.io/driver/sqlite | v1.6.0 | no |
| gorm.io/gorm | v1.31.1 | no |

</details>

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
