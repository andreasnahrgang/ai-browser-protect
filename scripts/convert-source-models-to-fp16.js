#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const { DEFAULT_PYTHON, convertFloatOnnxToFp16, convertOne } = require('./fp16-model-conversion');

const DEFAULT_OUTPUT_ROOT = path.join('generated', 'models', 'ner');

const MODEL_PRESETS = {
  bardsai: {
    modelId: 'bardsai/eu-pii-anonimization-multilang',
    sourceDir: path.join('.model-sources', 'bardsai-eu-pii-anonimization-multilang'),
    outputDir: path.join(DEFAULT_OUTPUT_ROOT, 'bardsai-eu-pii-anonimization-multilang'),
    referenceFile: path.join(
      'dist',
      'models',
      'ner',
      'bardsai-eu-pii-anonimization-multilang',
      'onnx',
      'model_fp16.onnx'
    ),
  },
  hikmaai: {
    modelId: 'HikmaAI/hikmaai-distilbert-pii',
    sourceDir: path.join('.model-sources', 'hikmaai-distilbert-pii'),
    outputDir: path.join(DEFAULT_OUTPUT_ROOT, 'hikmaai-distilbert-pii'),
    referenceFile: path.join(
      'dist',
      'models',
      'ner',
      'hikmaai-distilbert-pii',
      'onnx',
      'model_fp16.onnx'
    ),
  },
};

function usage() {
  return `
Convert source ONNX NER models to fp16 for WebGPU in the prepared model directories used by the build.

Usage:
  npm run convert:model:fp16 -- [--model all|bardsai|hikmaai] [--force]
  node scripts/convert-source-models-to-fp16.js --source-dir <dir> --output-dir <dir> [options]

Options:
  --model <name>          Preset to convert: all, bardsai, hikmaai. Default: all.
  --source-dir <dir>      Source model directory for a custom/single conversion.
  --input <file>          Float ONNX input. Overrides --source-dir candidate lookup.
  --output-dir <dir>      Output model directory. Writes onnx/model_fp16.onnx inside it.
  --output-file <file>    Exact fp16 output path. Overrides --output-dir.
  --reference-file <file> Compare the generated/copied fp16 model to an existing fp16 file.
  --python <command>      Python command with onnx and onnxruntime installed. Default: ${DEFAULT_PYTHON}
  --from-float            Always convert from the float ONNX source, even if source already has model_fp16.onnx.
  --force                 Allow replacing this script's output path. Never touches existing runtime fp16 models unless you explicitly point output there.
  --help                  Show this help.

Default preset outputs go under ${DEFAULT_OUTPUT_ROOT}, which webpack copies into dist/models during npm run build:ext.
Existing fp16 outputs are not overwritten unless --force is passed; dist/models is never written by this script unless you explicitly point --output-dir/--output-file there.
If a source directory already contains onnx/model_fp16.onnx, the script copies that artifact by default because that best matches the existing fp16 model.
Use --from-float to test a fresh conversion from onnx/model.onnx.
`.trim();
}

function parseArgs(argv) {
  const options = {
    model: 'all',
    python: DEFAULT_PYTHON,
    fromFloat: false,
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
      case '--reference-file':
        options.referenceFile = next();
        break;
      case '--python':
        options.python = next();
        break;
      case '--from-float':
        options.fromFloat = true;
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

  return options;
}

function expandJobs(options) {
  if (options.sourceDir || options.input) {
    if (!options.outputDir && !options.outputFile) {
      throw new Error('Custom conversion requires --output-dir or --output-file.');
    }
    return [options];
  }

  if (options.model === 'all') {
    if (options.outputDir || options.outputFile) {
      throw new Error('Use --model <name> with --output-dir/--output-file, or omit output options for --model all.');
    }
    return Object.values(MODEL_PRESETS).map((preset) => ({ ...options, ...preset }));
  }

  const preset = MODEL_PRESETS[options.model];
  if (!preset) {
    throw new Error(`Unknown --model ${options.model}. Expected one of: all, ${Object.keys(MODEL_PRESETS).join(', ')}.`);
  }

  return [{
    ...options,
    modelId: preset.modelId,
    sourceDir: options.sourceDir || preset.sourceDir,
    outputDir: options.outputDir || preset.outputDir,
    referenceFile: options.referenceFile || preset.referenceFile,
  }];
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)} KiB`;
  return `${(kib / 1024).toFixed(1)} MiB`;
}

function printResult(result) {
  console.log(`Prepared fp16 model${result.modelId ? ` for ${result.modelId}` : ''}`);
  console.log(`Method: ${result.method}`);
  console.log(`Input: ${result.input}`);
  console.log(`Output: ${result.output.path} (${formatBytes(result.output.bytes)})`);
  if (result.reference) {
    console.log(`Reference: ${result.reference.path} (${formatBytes(result.reference.bytes)})`);
    console.log(`Matches reference: ${result.matchesReference ? 'yes' : 'no'}`);
  }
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
  DEFAULT_OUTPUT_ROOT,
  MODEL_PRESETS,
  parseArgs,
  expandJobs,
  convertOne,
  convertFloatOnnxToFp16,
};
