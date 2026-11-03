# Building Privacy Guardrail

This guide covers local development builds for Privacy Guardrail, the public beta Chrome extension source published at `git@github.com:andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets.git`.

## Prerequisites

Install:

- Node.js 20.9 or newer, with npm. That is the floor the build tools set —
  `copy-webpack-plugin` requires `>= 20.9.0` and ESLint 9 accepts `^20.9.0` —
  and it is what `engines.node` in `package.json` declares. CI pins Node 22.
- Google Chrome desktop stable.
- Rust via `rustup`.
- Rust target `wasm32-unknown-unknown`.
- `wasm-bindgen-cli` version `0.2.129`.
- Python 3.10+ when preparing local NER model assets.

Initial setup:

```bash
rustup update
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.129
npm install
```

If Cargo rejects the lockfile version, update Rust with `rustup update`.

## Model-Free Build

A normal build can run without prepared transformer model assets:

```bash
npm run build
```

This runs:

- `npm run build:wasm`
- `npm run build:ext`

The output is written to `dist/`. Without prepared BardsAI assets, the extension packages deterministic pattern detection and fixture-backed flows only; Local AI transformer detection is unavailable at runtime.

For frontend-only iteration after WASM has already been built:

```bash
npm run build:ext
```

For watch mode:

```bash
npm run build:wasm
npm run dev
```

When Rust code under `crate/src/` changes, rerun `npm run build:wasm`, reload the unpacked extension, and refresh the supported chat tab.

## Full Model Build

The public beta release package is expected to include prepared BardsAI EU multilingual NER assets. Prepare them before a strict release build:

```bash
npm run prepare:model:bardsai -- \
  --source-dir .model-sources/bardsai-eu-pii-anonimization-multilang \
  --force
```

Then produce the runtime artifacts (fp16 external-data repackaging and the q4f16 quantization):

```bash
npm run convert:model:external-data -- --model bardsai-fp16
npm run convert:model:q4f16:bardsai
```

Then build with missing model assets treated as fatal:

```bash
NER_MODEL_ASSETS_REQUIRED=1 npm run build
```

Expected prepared asset location:

```text
generated/models/ner/bardsai-eu-pii-anonimization-multilang/
  config.json
  tokenizer.json
  tokenizer_config.json
  onnx/model_q4f16.onnx
  onnx/model_q4f16.onnx.data
  onnx/model_fp16.onnx
  onnx/model_fp16.onnx.data
```

Webpack copies those files into `dist/models/ner/bardsai-eu-pii-anonimization-multilang/`, excludes the inactive q8 `model_quantized.onnx` artifact if it exists in `generated/`, and copies the required ONNX Runtime Web files into `dist/vendor/onnxruntime-web/`.

See `docs/developer/model-assets.md` for source download, conversion, and licensing notes.

## Dependency Notes

### ONNX Runtime Web pin

`package.json` names `onnxruntime-web` twice: once in `dependencies` and once in `overrides` with the identical `1.26.0-dev` build. Both entries must carry the same spec — npm rejects an override that disagrees with a direct dependency (`EOVERRIDE`), so bumping only one breaks `npm install` before any build runs. The dev build is what the pinned `@huggingface/transformers` release itself declares (its asyncify/WebGPU glue depends on it), so this project cannot advance it independently. Change both entries together; `npm ls` will still label the direct dependency "overridden".

`assertOrtVersionLockstep` in the validate gate closes the other half of the pair: it compares the `onnxruntime-web` version in `package-lock.json` with the build `node_modules/@huggingface/transformers/package.json` declares, so a transformers-only bump that leaves the old ORT build installed fails `validate:ci` instead of surfacing when the wasm/WebGPU glue runs. It also fails if transformers switches to a range, because the lockstep is only assertable against an exact pin.

The shipped bundle must carry one ONNX Runtime environment. `onnxruntime-web`'s dist embeds its own `onnxruntime-common` (`1.24.0-dev.20251116-b39e144322` today), while `onnxruntime-node` — installed only for the benchmark — brings the released `onnxruntime-common` `1.24.3`. transformers.js imports `Tensor` from the bare `onnxruntime-common` package, so npm would hand it the `1.24.3` copy and webpack would ship a second env/Tensor implementation beside the one ORT actually reads. The `onnxruntime-common` alias in `webpack.config.js` resolves that bare import to `onnxruntime-web/webgpu`, the module transformers already loads, and `assertSingleOnnxRuntimeCommon` in the validate gate fails the build if a second copy returns. The alias target and the names it must provide live in `scripts/checks/onnx-alias.js`; `assertOnnxAliasExports` loads that target during `validate:ci` and fails if `env`, `Tensor` or `InferenceSession` disappeared, so bumping transformers or ONNX Runtime Web cannot silently turn the re-export contract into a runtime `undefined`.

### Svelte version range

Unlike the inference pair, `svelte` carries a caret range (`^5.57.3`): the
lockfile still fixes the exact version that ships, while Dependabot can offer a
patch or minor bump as a one-line review instead of a re-pin. The build-time
Svelte integrations (`svelte-loader`, `svelte-preprocess`, `svelte-check`) stay
exact because their behavior must not drift under a range; Svelte itself only
contributes compiled UI output, which `svelte-check` and the component suite
verify on every change.

### Node-only install footprint

`npm install` pulls roughly 350 MB of Node-only binaries the extension never loads. `@huggingface/transformers` declares `onnxruntime-node` and `sharp` as regular dependencies, so `node_modules/onnxruntime-node/bin` (about 210 MB of native builds for every desktop platform) and the `sharp`/`@img` libvips builds are installed unconditionally. The only consumer is the benchmark harness (`scripts/benchmark/lib/detection-harness.ts`); the shipped bundle uses none of it — the build copies just the vendor files listed in `src/shared/onnx-runtime-assets.json` into `dist/vendor/onnxruntime-web/`. A slow install and a large `node_modules` are expected, not a broken dependency set.

### Accepted production advisories

`validate:ci` prints `npm audit --omit=dev` output on every run and fails when a high or critical advisory belongs to a package listed in `dependencies` — that is a bump this repository can make. Severity that a direct package only inherits through `via` references stays informational, as do packages outside the shipped set; a new advisory in upstream or transitive code must not block every unrelated PR. Two Node-only groups therefore stay open, and this section is their record:

- `sharp` `0.34.5` — libvips/libheif/librsvg, GHSA-f88m-g3jw-g9cj, GHSA-rgj7-g3m4-5g8c, GHSA-wq5f-xc86-pv6w. Reached only by transformers' Node image pipeline. Webpack resolves transformers' browser build and never bundles `sharp`; the packaged extension contains no `@img/` native binaries.
- `onnxruntime-node` → `adm-zip` `0.5.18` — GHSA-xcpc-8h2w-3j85, GHSA-vwc7-r8mq-g2x9, GHSA-7q85-xj36-vmfc, GHSA-rcw4-f5rp-g42v, GHSA-j5f4-cc29-5x44, GHSA-p634-w6r4-rjp2, GHSA-c6fg-446q-cg94, GHSA-8238-w5pm-2374. This is the benchmark runtime: the extension loads `onnxruntime-web` only, and `assertSingleOnnxRuntimeCommon` fails the build if the Node backend leaks into the offscreen bundle. The direct `adm-zip` devDependency reads archives this repository writes during release packaging, not downloaded input.

Both close by moving to `@huggingface/transformers` `4.3.2`, which also moves `onnxruntime-web` to `1.31.0-dev` and `sharp` to `0.35`. That is an inference-runtime change — the vendor asset list, the single-env gate, the wasm glue, and a real-model smoke run have to move together — so the Dependabot `inference-runtime` group owns it rather than an advisory-only bump. The patched Svelte (`5.57.3`) and `protobufjs` (`7.6.6`) pins are already in place. When re-checking locally use `npm audit fix --omit=dev --package-lock-only`; plain `npm audit fix --omit=dev` prunes devDependencies from `node_modules`.

## Checks And Tests

Run the model-free checks before opening a pull request:

```bash
npm run validate:ci
```

This command does not download, prepare, or require large model assets. It runs the same model-free validation used by GitHub Actions: Jest, Svelte checks, version alignment, Chrome permission checks, the privacy-boundary scan, Rust tests, and a model-free extension build.

Optional checks:

```bash
npm run benchmark:openpii -- --regex-only
```

Model-backed checks are opt-in and are not part of `validate:ci`. Prepare the runtime model, then run the detection benchmark:

```bash
npm run prepare:model:bardsai
npm run benchmark:openpii
```

The benchmark executes on `onnxruntime-node`, not on the `onnxruntime-web` build the extension ships, so read its numbers with that difference in mind (see `docs/developer/model-assets.md`). Live-site verification is a separate opt-in run against real pages: `npm run test:e2e:live`.

## Load In Chrome

1. Build the extension.
2. Open `chrome://extensions`.
3. Enable Developer mode.
4. Choose Load unpacked.
5. Select this repository's `dist/` directory.
6. Open or refresh a supported beta site:
   - `chatgpt.com`
   - `chat.openai.com`
   - `claude.ai`
   - `gemini.google.com`

The Chrome Web Store is the primary install path for beta users. Loading unpacked builds is for development and manual release validation.

## Common Build Problems

- Missing `wasm-bindgen`: install `wasm-bindgen-cli` version `0.2.129`.
- Missing ONNX Runtime Web files: run `npm install`.
- Missing BardsAI assets in strict mode: prepare the model assets, then rerun `NER_MODEL_ASSETS_REQUIRED=1 npm run build`.
- Release-strict validation fails on missing BardsAI assets by design; use `npm run validate:ci` for model-free pull request checks.
- Python conversion import errors: activate `.venv` and run `python -m pip install -r scripts/models/python/requirements.txt`.
