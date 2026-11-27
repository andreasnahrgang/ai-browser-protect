#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const {
  DEFAULT_BITS,
  DEFAULT_BLOCK_SIZE,
  DEFAULT_PYTHON,
  DEFAULT_SYMMETRIC,
  assertQ4f16PythonSetup,
  convertFloatOnnxToFp16,
  fileMetadata,
  q4f16QuantizationMetadata,
  quantizeFp16OnnxToQ4f16,
  validateQ4f16Output,
} = require('./q4f16-python');

const DEFAULT_OUTPUT_ROOT = path.join('generated', 'models', 'ner');
const Q4F16_MANIFEST_FILE = 'q4f16-conversion-manifest.json';

const MODEL_PRESETS = {
  bardsai: {
    modelId: 'bardsai/eu-pii-anonimization-multilang',
    sourceDir: path.join('.model-sources', 'bardsai-eu-pii-anonimization-multilang'),
    outputDir: path.join(DEFAULT_OUTPUT_ROOT, 'bardsai-eu-pii-anonimization-multilang'),
  },
};

const FP16_ONNX_CANDIDATES = [
  path.join('onnx', 'model_fp16.onnx'),
  'model_fp16.onnx',
];

const FLOAT_ONNX_CANDIDATES = [
  path.join('onnx', 'model.onnx'),
  path.join('onnx', 'model_fp32.onnx'),
  'model.onnx',
];

function usage() {
  return `
Convert BardsAI source ONNX assets to an experimental q4f16 WebGPU artifact with ONNX Runtime MatMulNBits.

Usage:
  npm run convert:model:q4f16 -- [--model bardsai] [--force]
  node scripts/convert-source-models-to-q4f16.js --source-dir <dir> --output-dir <dir> [options]

Options:
  --model <name>          Preset to convert: bardsai. Default: bardsai.
  --source-dir <dir>      Source model directory for a custom/single conversion.
  --input <file>          Exact fp16 ONNX input. Overrides --source-dir fp16 candidate lookup.
  --output-dir <dir>      Output model directory. Writes onnx/model_q4f16.onnx inside it.
  --output-file <file>    Exact q4f16 output path. Overrides --output-dir.
  --python <command>      Python command with onnx, onnxruntime, and onnx-ir installed. Default: ${DEFAULT_PYTHON}
  --block-size <n>        MatMulNBits block size. Must be a power of 2 and >= 16. Default: ${DEFAULT_BLOCK_SIZE}
  --symmetric             Use symmetric int4 weights. This is enabled by default.
  --no-symmetric          Use asymmetric uint4 weights.
  --accuracy-level <n>    Optional MatMulNBits accuracy_level attribute.
  --force                 Allow replacing the q4f16 output path.
  --help                  Show this help.

Default BardsAI output:
  ${path.join(MODEL_PRESETS.bardsai.outputDir, 'onnx', 'model_q4f16.onnx')}

The script starts from onnx/model_fp16.onnx when available. If only onnx/model.onnx is available, it creates or reuses a q4f16-only fp16 intermediate next to the q4f16 output and leaves the stable fp16 workflow untouched.
`.trim();
}

function parseIntegerOption(arg, rawValue) {
  if (!/^-?\d+$/.test(rawValue)) {
    throw new Error(`${arg} requires an integer value.`);
  }
  return Number.parseInt(rawValue, 10);
}

function parseArgs(argv) {
  const options = {
    model: 'bardsai',
    python: DEFAULT_PYTHON,
    blockSize: DEFAULT_BLOCK_SIZE,
    symmetric: DEFAULT_SYMMETRIC,
    accuracyLevel: undefined,
    force: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} requires a value.`);
      }
      i += 1;
      return value;
    };

    switch (arg) {
      case '--model':
        options.model = next();
        break;
      case '--source-dir':
      case '-s':
        options.sourceDir = next();
        break;
      case '--input':
      case '-i':
        options.input = next();
        break;
      case '--output-dir':
      case '-o':
        options.outputDir = next();
        break;
      case '--output-file':
        options.outputFile = next();
        break;
      case '--python':
        options.python = next();
        break;
      case '--block-size':
        options.blockSize = parseIntegerOption(arg, next());
        break;
      case '--symmetric':
        options.symmetric = true;
        break;
      case '--no-symmetric':
        options.symmetric = false;
        break;
      case '--accuracy-level':
        options.accuracyLevel = parseIntegerOption(arg, next());
        break;
      case '--force':
        options.force = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  validateQuantizationOptions(options);
  return options;
}

function validateQuantizationOptions(options) {
  if (options.blockSize < 16 || (options.blockSize & (options.blockSize - 1)) !== 0) {
    throw new Error('--block-size must be a power of 2 and at least 16.');
  }
  if (options.accuracyLevel !== undefined && options.accuracyLevel < 0) {
    throw new Error('--accuracy-level must be zero or a positive integer.');
  }
}

function ensureReadableFile(filePath, label) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error(`Missing ${label}: ${filePath}`);
  }
}

function firstExistingFile(root, candidates) {
  return candidates
    .map((candidate) => path.resolve(root, candidate))
    .find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
}

function resolveFp16Input(options, outputFile) {
  if (options.input) {
    const inputFile = path.resolve(options.input);
    ensureReadableFile(inputFile, 'fp16 ONNX input');
    return {
      inputFile,
      method: 'quantized-existing-fp16-to-q4f16',
      fp16InputSource: 'explicit-input',
    };
  }

  const sourceRoot = options.sourceDir ? path.resolve(options.sourceDir) : undefined;
  if (!sourceRoot) {
    throw new Error('Missing source ONNX assets. Provide --source-dir or --input.');
  }

  const existingFp16 = firstExistingFile(sourceRoot, FP16_ONNX_CANDIDATES);
  if (existingFp16) {
    return {
      inputFile: existingFp16,
      method: 'quantized-existing-fp16-to-q4f16',
      fp16InputSource: 'source-fp16',
    };
  }

  const floatInput = firstExistingFile(sourceRoot, FLOAT_ONNX_CANDIDATES);
  if (!floatInput) {
    throw new Error(
      `Missing fp16/float ONNX input. Expected one of: ${[...FP16_ONNX_CANDIDATES, ...FLOAT_ONNX_CANDIDATES].join(', ')}`
    );
  }

  const intermediateFile = path.join(path.dirname(outputFile), 'model_fp16.q4f16-intermediate.onnx');
  return {
    inputFile: intermediateFile,
    method: 'converted-float-to-fp16-then-q4f16',
    fp16InputSource: 'generated-intermediate',
    floatInput,
    intermediateFile,
  };
}

function convertOne(options) {
  const outputFile = path.resolve(
    options.outputFile || path.join(options.outputDir, 'onnx', 'model_q4f16.onnx')
  );

  const externalDataFile = path.join(
    path.dirname(outputFile),
    `${path.basename(outputFile)}.data`
  );

  if (fs.existsSync(outputFile) && !options.force) {
    throw new Error(`Output q4f16 model already exists: ${outputFile}. Rerun with --force or choose a new --output-dir.`);
  }
  if (fs.existsSync(externalDataFile) && !options.force) {
    throw new Error(`Output q4f16 external data already exists: ${externalDataFile}. Rerun with --force or choose a new --output-dir.`);
  }

  const resolved = resolveFp16Input(options, outputFile);
  assertQ4f16PythonSetup(options.python || DEFAULT_PYTHON, options.spawnSyncImpl);

  let intermediate;
  if (resolved.intermediateFile) {
    if (!fs.existsSync(resolved.intermediateFile) || options.force) {
      convertFloatOnnxToFp16(
        resolved.floatInput,
        resolved.intermediateFile,
        options.python || DEFAULT_PYTHON,
        options.spawnSyncImpl
      );
      intermediate = {
        generated: true,
        source: resolved.floatInput,
        output: fileMetadata(resolved.intermediateFile),
      };
    } else {
      intermediate = {
        generated: false,
        source: resolved.floatInput,
        output: fileMetadata(resolved.intermediateFile),
      };
    }
  }

  quantizeFp16OnnxToQ4f16(resolved.inputFile, outputFile, options);
  if (!fs.existsSync(externalDataFile)) {
    throw new Error(
      `Quantization did not produce the external-data sidecar: ${externalDataFile}. The runtime loads q4f16 weights via session_options.externalData, so an embedded-weights output is not usable.`
    );
  }
  const validation = validateQ4f16Output(outputFile, options);

  const output = fileMetadata(outputFile);
  const result = {
    modelId: options.modelId,
    method: resolved.method,
    input: resolved.inputFile,
    fp16InputSource: resolved.fp16InputSource,
    output,
    externalData: fileMetadata(externalDataFile),
    quantization: q4f16QuantizationMetadata(options),
    validation,
  };

  if (intermediate) {
    result.fp16Intermediate = intermediate;
  }

  const manifestPath = path.join(path.dirname(path.dirname(outputFile)), Q4F16_MANIFEST_FILE);
  const manifest = {
    generatedAt: new Date().toISOString(),
    ...result,
  };
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  result.manifestPath = manifestPath;

  return result;
}

function expandJobs(options) {
  if (options.sourceDir || options.input) {
    if (!options.outputDir && !options.outputFile) {
      throw new Error('Custom q4f16 conversion requires --output-dir or --output-file.');
    }
    return [options];
  }

  const preset = MODEL_PRESETS[options.model];
  if (!preset) {
    throw new Error(`Unknown --model ${options.model}. Expected one of: ${Object.keys(MODEL_PRESETS).join(', ')}.`);
  }

  return [{
    ...options,
    modelId: preset.modelId,
    sourceDir: options.sourceDir || preset.sourceDir,
    outputDir: options.outputDir || preset.outputDir,
  }];
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)} KiB`;
  return `${(kib / 1024).toFixed(1)} MiB`;
}

function printResult(result) {
  console.log(`Prepared q4f16 model${result.modelId ? ` for ${result.modelId}` : ''}`);
  console.log(`Method: ${result.method}`);
  console.log(`Input: ${result.input}`);
  if (result.fp16Intermediate) {
    console.log(`FP16 intermediate: ${result.fp16Intermediate.output.path}`);
  }
  console.log(`Output: ${result.output.path} (${formatBytes(result.output.bytes)})`);
  console.log(`Weights: ${result.externalData.path} (${formatBytes(result.externalData.bytes)})`);
  console.log(`MatMulNBits nodes: ${result.validation.matMulNBitsNodeCount}`);
  console.log(`Manifest: ${result.manifestPath}`);
}

function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(usage());
    return [];
  }

  const jobs = expandJobs(options);
  const results = jobs.map(convertOne);
  results.forEach(printResult);
  return results;
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  DEFAULT_BITS,
  DEFAULT_BLOCK_SIZE,
  DEFAULT_OUTPUT_ROOT,
  DEFAULT_SYMMETRIC,
  MODEL_PRESETS,
  Q4F16_MANIFEST_FILE,
  parseArgs,
  expandJobs,
  convertOne,
  assertQ4f16PythonSetup,
  convertFloatOnnxToFp16,
  quantizeFp16OnnxToQ4f16,
  validateQ4f16Output,
};
