#!/usr/bin/env node

const {
  DEFAULT_MODEL_ID,
  DEFAULT_OUTPUT_DIR,
  DEFAULT_PYTHON,
  REQUIRED_OUTPUT_FILES,
  prepareLocalNerModel,
  verifyOutput,
} = require('./ner-model-preparation');

function usage() {
  return `
Prepare local AI4Privacy NER model assets for the Chrome extension.

Usage:
  npm run prepare:model:ai4privacy -- --source-dir <dir> [--output-dir <dir>]

Options:
  --source-dir <dir>   Directory containing exported model files.
  --output-dir <dir>   Generated runtime directory. Default: ${DEFAULT_OUTPUT_DIR}
  --model-id <id>      Source model id for metadata. Default: ${DEFAULT_MODEL_ID}
  --python <command>   Python command for ONNX dynamic quantization. Default: ${DEFAULT_PYTHON}
  --force              Remove an existing output directory before writing.
  --help               Show this help.

The source directory must include config.json, tokenizer.json, tokenizer_config.json,
and either an already quantized ONNX model or a float ONNX model that can be
quantized with onnx, onnxruntime, and sympy installed in Python. If tokenizer.json
does not embed its vocabulary, include vocab.txt beside it.
`.trim();
}

function parseArgs(argv) {
  const options = {
    modelId: DEFAULT_MODEL_ID,
    outputDir: DEFAULT_OUTPUT_DIR,
    python: DEFAULT_PYTHON,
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
      case '--source-dir':
      case '-s':
        options.sourceDir = next();
        break;
      case '--output-dir':
      case '-o':
        options.outputDir = next();
        break;
      case '--model-id':
        options.modelId = next();
        break;
      case '--python':
        options.python = next();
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

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)} KiB`;
  return `${(kib / 1024).toFixed(1)} MiB`;
}

function printManifest(manifest) {
  console.log(`Prepared ${manifest.modelId}`);
  console.log(`Quantization: ${manifest.quantization}`);
  console.log('Artifacts:');
  for (const file of manifest.files) {
    console.log(`- ${file.path}: ${formatBytes(file.bytes)}`);
  }
}

function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(usage());
    return;
  }

  const manifest = prepareLocalNerModel(options);
  printManifest(manifest);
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
  DEFAULT_MODEL_ID,
  DEFAULT_OUTPUT_DIR,
  REQUIRED_OUTPUT_FILES,
  parseArgs,
  prepareLocalNerModel,
  verifyOutput,
};
