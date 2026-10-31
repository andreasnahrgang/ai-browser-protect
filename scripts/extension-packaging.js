const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------------------
// Single source of truth for NER models: src/shared/ner-model-catalog.json.
// The runtime (src/shared/constants.ts) consumes the same file; this script
// derives the packaged/p prepared paths and the required asset list from the
// ACTIVE model instead of hand-replicating them.
// ---------------------------------------------------------------------------
const {
  defaultNerModel,
  models: NER_MODEL_CATALOG,
} = require('../src/shared/ner-model-catalog.json');

const ACTIVE_MODEL = NER_MODEL_CATALOG.find((model) => model.key === defaultNerModel);
if (!ACTIVE_MODEL) {
  throw new Error(`NER model catalog has no entry matching defaultNerModel "${defaultNerModel}".`);
}

// The packaged model directory is the catalog's assetBasePath; the prepared
// copy of the same model lives under generated/ at the same sub-path.
const ACTIVE_PACKAGED_MODEL_DIR = ACTIVE_MODEL.assetBasePath;
const ACTIVE_PREPARED_MODEL_SOURCE_DIR = path.join('generated', ACTIVE_MODEL.assetBasePath);

// Active model in the catalog; its packaged dir is `assetBasePath`, its
// prepared copy is mirrored under generated/.
const PACKAGED_ONNX_RUNTIME_DIR = 'vendor/onnxruntime-web';

// Conversion inputs/intermediates and inactive artifacts that may sit next to
// the prepared model assets but must never ship in the extension.
const EXCLUDED_MODEL_ASSET_GLOBS = [
  '**/model_fp16.q4f16-intermediate.onnx',
  '**/model_fp16.onnx',
  '**/model_fp16.onnx.data',
  '**/*conversion-manifest.json',
  '**/model_fp16-external-data-manifest.json',
  '**/manifest.json',
  '**/model_quantized.onnx',
];

const ONNX_RUNTIME_ASSETS = [
  // CPU/WASM path: ner-provider.ts pins wasmPaths to these when the
  // selected device is 'wasm'. The non-asyncify build has the known-good
  // CPU behavior; the asyncify build was producing degraded logits on some
  // Chrome+CPU combos.
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
  // WebGPU path: ort.webgpu.bundle.min.mjs (bundled inside transformers.js
  // v4) only references the asyncify wasm pair, which is the build that
  // exports `webgpuInit`. The CPU degradation concern doesn't apply on the
  // WebGPU path since matmuls run on the GPU; the wasm is only orchestration.
  'ort-wasm-simd-threaded.asyncify.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
];

function toPosixPath(value) {
  return value.split(path.sep).join('/');
}

function resolveFromRoot(rootDir, relativePath) {
  return path.resolve(rootDir, relativePath);
}

// Asset paths in the catalog are repo-relative from the model root. Convert
// to paths relative to the model dir, so the packaging checks are anchored
// at the packaged model directory.
function relativeToModelAsset(assetPath) {
  return path.posix.relative(ACTIVE_MODEL.assetBasePath, toPosixPath(assetPath));
}

// The shipped packaging contract for the ACTIVE model: its canonical assets
// plus the curated artifacts of the dtype it runs on, minus anything the
// exclusion globs ban from the bundle (e.g. the q8 `model_quantized.onnx`
// conversion input that `requiredAssets` lists for completeness).
function activeRequiredModelAssets() {
  const dtypeKey = ACTIVE_MODEL.webGpuDtype ?? 'q8';
  const curated = (ACTIVE_MODEL.webGpuArtifacts && ACTIVE_MODEL.webGpuArtifacts[dtypeKey]) || {
    requiredAssets: [],
  };
  const combined = [...ACTIVE_MODEL.requiredAssets, ...curated.requiredAssets];
  const seen = new Set();
  const assets = [];
  for (const asset of combined) {
    const relative = relativeToModelAsset(asset);
    if (seen.has(relative)) continue;
    seen.add(relative);
    const basename = path.posix.basename(relative);
    const excluded = EXCLUDED_MODEL_ASSET_GLOBS.some(
      (glob) => glob === `**/${basename}` || `**/${relative}` === glob,
    );
    if (excluded) continue;
    assets.push(relative);
  }
  return assets;
}

const REQUIRED_MODEL_ASSETS = activeRequiredModelAssets();

function missingPreparedModelAssets(rootDir = process.cwd()) {
  const sourceRoot = resolveFromRoot(rootDir, ACTIVE_PREPARED_MODEL_SOURCE_DIR);
  return REQUIRED_MODEL_ASSETS.filter((relativePath) => {
    const candidate = path.join(sourceRoot, relativePath);
    return !fs.existsSync(candidate) || !fs.statSync(candidate).isFile();
  }).map(toPosixPath);
}

function missingOnnxRuntimeAssets(rootDir = process.cwd()) {
  const runtimeRoot = resolveFromRoot(
    rootDir,
    path.join('node_modules', 'onnxruntime-web', 'dist'),
  );
  return ONNX_RUNTIME_ASSETS.filter((fileName) => {
    const candidate = path.join(runtimeRoot, fileName);
    return !fs.existsSync(candidate) || !fs.statSync(candidate).isFile();
  });
}

function modelAssetStatusMessage(missingAssets) {
  return [
    `Prepared ${ACTIVE_MODEL.label} (${defaultNerModel}) NER model assets are missing, so the extension build will package regex/fixture NER support only.`,
    `Missing from ${ACTIVE_PREPARED_MODEL_SOURCE_DIR}: ${missingAssets.join(', ')}.`,
    `Run \`npm run prepare:model:${defaultNerModel} -- --source-dir <dir>\` before building to package the local model.`,
  ].join(' ');
}

function getNerAssetCopyPatterns(rootDir = process.cwd()) {
  return [
    {
      from: resolveFromRoot(rootDir, ACTIVE_PREPARED_MODEL_SOURCE_DIR),
      to: ACTIVE_PACKAGED_MODEL_DIR,
      noErrorOnMissing: true,
      globOptions: { ignore: EXCLUDED_MODEL_ASSET_GLOBS },
    },
    ...ONNX_RUNTIME_ASSETS.map((fileName) => ({
      from: resolveFromRoot(
        rootDir,
        path.join('node_modules', 'onnxruntime-web', 'dist', fileName),
      ),
      to: `${PACKAGED_ONNX_RUNTIME_DIR}/[name][ext]`,
    })),
  ];
}

class LocalNerAssetsPlugin {
  constructor(options = {}) {
    this.rootDir = options.rootDir || process.cwd();
    this.requirePreparedModel = Boolean(options.requirePreparedModel);
  }

  apply(compiler) {
    const checkAssets = () => {
      const missingRuntimeAssets = missingOnnxRuntimeAssets(this.rootDir);
      if (missingRuntimeAssets.length > 0) {
        throw new Error(
          `Missing ONNX Runtime Web assets in node_modules/onnxruntime-web/dist: ${missingRuntimeAssets.join(', ')}. Run npm install before building.`,
        );
      }

      const missingModelAssets = missingPreparedModelAssets(this.rootDir);
      if (missingModelAssets.length === 0) return;

      const message = modelAssetStatusMessage(missingModelAssets);
      if (this.requirePreparedModel) {
        throw new Error(message);
      }

      const logger = compiler.getInfrastructureLogger
        ? compiler.getInfrastructureLogger('LocalNerAssetsPlugin')
        : null;
      if (logger && typeof logger.warn === 'function') {
        logger.warn(message);
      } else {
        console.warn(message);
      }
    };

    compiler.hooks.beforeRun.tap('LocalNerAssetsPlugin', checkAssets);
    compiler.hooks.watchRun.tap('LocalNerAssetsPlugin', checkAssets);
  }
}

module.exports = {
  ACTIVE_MODEL_LABEL: ACTIVE_MODEL.label,
  ACTIVE_PACKAGED_MODEL_DIR,
  ACTIVE_PREPARED_MODEL_SOURCE_DIR,
  DEFAULT_NER_MODEL_KEY: defaultNerModel,
  EXCLUDED_MODEL_ASSET_GLOBS,
  LocalNerAssetsPlugin,
  NER_MODEL_CATALOG,
  ONNX_RUNTIME_ASSETS,
  PACKAGED_ONNX_RUNTIME_DIR,
  REQUIRED_MODEL_ASSETS,
  getNerAssetCopyPatterns,
  missingOnnxRuntimeAssets,
  missingPreparedModelAssets,
  modelAssetStatusMessage,
};
