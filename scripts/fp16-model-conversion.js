const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const DEFAULT_PYTHON = 'python3';

const FLOAT_ONNX_CANDIDATES = [
  path.join('onnx', 'model.onnx'),
  path.join('onnx', 'model_fp32.onnx'),
  'model.onnx',
];

const EXISTING_FP16_CANDIDATES = [
  path.join('onnx', 'model_fp16.onnx'),
  'model_fp16.onnx',
];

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

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function fileMetadata(filePath) {
  const stat = fs.statSync(filePath);
  return {
    path: filePath,
    bytes: stat.size,
    sha256: sha256(filePath),
  };
}

function convertFloatOnnxToFp16(inputPath, outputPath, pythonCommand) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const inputLiteral = JSON.stringify(inputPath);
  const outputLiteral = JSON.stringify(outputPath);

  const code = `
import onnx
from onnxruntime.transformers.float16 import convert_float_to_float16
model = onnx.load(${inputLiteral})
model_fp16 = convert_float_to_float16(model, keep_io_types=True)
onnx.save(model_fp16, ${outputLiteral})
`.trim();

  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- local build tool; command and args are fixed literals or operator-controlled build settings, never request/user input.
  const result = spawnSync(pythonCommand, ['-c', code], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  if (result.status !== 0) {
    const details = (result.stderr || result.stdout || '').trim();
    throw new Error(
      [
        `Failed to convert ONNX model to fp16 with ${pythonCommand}.`,
        'Install onnx and onnxruntime in that Python environment.',
        details,
      ]
        .filter(Boolean)
        .join(' ')
    );
  }
}

function convertOne(options) {
  const sourceRoot = options.sourceDir ? path.resolve(options.sourceDir) : undefined;
  const outputFile = path.resolve(
    options.outputFile || path.join(options.outputDir, 'onnx', 'model_fp16.onnx')
  );

  if (fs.existsSync(outputFile) && !options.force) {
    throw new Error(`Output fp16 model already exists: ${outputFile}. Rerun with --force or choose a new --output-dir.`);
  }

  let method;
  let inputFile;

  if (!options.fromFloat && sourceRoot) {
    const existingFp16 = firstExistingFile(sourceRoot, EXISTING_FP16_CANDIDATES);
    if (existingFp16) {
      method = 'copied-existing-fp16';
      inputFile = existingFp16;
      fs.mkdirSync(path.dirname(outputFile), { recursive: true });
      fs.copyFileSync(existingFp16, outputFile);
    }
  }

  if (!inputFile) {
    inputFile = options.input ? path.resolve(options.input) : undefined;
    if (!inputFile && sourceRoot) {
      inputFile = firstExistingFile(sourceRoot, FLOAT_ONNX_CANDIDATES);
    }
    if (!inputFile) {
      throw new Error('Missing float ONNX input. Provide --input or a --source-dir containing onnx/model.onnx.');
    }
    ensureReadableFile(inputFile, 'float ONNX input');
    method = 'converted-float-to-fp16';
    convertFloatOnnxToFp16(inputFile, outputFile, options.python || DEFAULT_PYTHON);
  }

  const output = fileMetadata(outputFile);
  const result = {
    modelId: options.modelId,
    method,
    input: inputFile,
    output,
  };

  if (options.referenceFile && fs.existsSync(options.referenceFile)) {
    const reference = fileMetadata(path.resolve(options.referenceFile));
    result.reference = reference;
    result.matchesReference = output.sha256 === reference.sha256;
  }

  const manifestPath = path.join(path.dirname(path.dirname(outputFile)), 'fp16-conversion-manifest.json');
  fs.writeFileSync(manifestPath, `${JSON.stringify({ generatedAt: new Date().toISOString(), ...result }, null, 2)}\n`);
  result.manifestPath = manifestPath;

  return result;
}

module.exports = {
  DEFAULT_PYTHON,
  convertFloatOnnxToFp16,
  convertOne,
};
