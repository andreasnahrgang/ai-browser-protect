const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const DEFAULT_PYTHON = 'python3';
// Tensors below this byte size stay embedded in the protobuf (scalars,
// shapes). Everything else moves into the .data file.
const DEFAULT_SIZE_THRESHOLD = 1024;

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

function runPythonConversion({ inputFile, outputFile, location, python }) {
  const code = `
import json
import onnx
from onnx.external_data_helper import convert_model_to_external_data

input_path = ${JSON.stringify(inputFile)}
output_path = ${JSON.stringify(outputFile)}
location = ${JSON.stringify(location)}

# load_external_data=True (the default) materializes any existing external
# tensors, so re-running on an already-converted model is safe.
model = onnx.load(input_path)
convert_model_to_external_data(
    model,
    all_tensors_to_one_file=True,
    location=location,
    size_threshold=${DEFAULT_SIZE_THRESHOLD},
    convert_attribute=False,
)
onnx.save_model(model, output_path)

# Verify every externalized tensor records exactly the location we passed —
# this string must match the runtime's session_options.externalData path.
reloaded = onnx.load(output_path, load_external_data=False)
locations = set()
for tensor in reloaded.graph.initializer:
    if tensor.data_location == onnx.TensorProto.EXTERNAL:
        locations.update(
            entry.value for entry in tensor.external_data if entry.key == "location"
        )
if locations != {location}:
    raise SystemExit(f"external-data locations {sorted(locations)} != [{location}]")

onnx.checker.check_model(output_path)
print(json.dumps({"externalTensorLocations": sorted(locations)}))
`.trim();

  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- local build tool; command and args are fixed literals or operator-controlled build settings, never request/user input.
  const result = spawnSync(python, ['-c', code], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  if (result.status !== 0) {
    const details = (result.stderr || result.stdout || '').trim();
    throw new Error(
      [
        `Failed to convert ONNX model to external data with ${python}.`,
        'Install the onnx package in that Python environment.',
        details,
      ]
        .filter(Boolean)
        .join(' ')
    );
  }

  return JSON.parse(result.stdout.trim().split('\n').pop());
}

function convertOne(options) {
  if (!options.inputFile) {
    throw new Error('Missing --input.');
  }
  const inputFile = path.resolve(options.inputFile);
  if (!fs.existsSync(inputFile) || !fs.statSync(inputFile).isFile()) {
    throw new Error(`Missing ONNX input: ${inputFile}`);
  }

  const outputFile = path.resolve(options.outputFile || inputFile);
  const location = options.location || `${path.basename(outputFile)}.data`;
  const dataFile = path.join(path.dirname(outputFile), location);

  if (fs.existsSync(dataFile) && !options.force) {
    throw new Error(
      `External-data output already exists: ${dataFile}. Rerun with --force to overwrite.`
    );
  }

  const inputBytes = fs.statSync(inputFile).size;
  const verification = runPythonConversion({
    inputFile,
    outputFile,
    location,
    python: options.python || DEFAULT_PYTHON,
  });

  const result = {
    modelId: options.modelId,
    input: { path: inputFile, bytes: inputBytes },
    output: fileMetadata(outputFile),
    externalData: fileMetadata(dataFile),
    location,
    ...verification,
  };

  const manifestPath = path.join(
    path.dirname(path.dirname(outputFile)),
    `${path.basename(outputFile, '.onnx')}-external-data-manifest.json`
  );
  fs.writeFileSync(
    manifestPath,
    `${JSON.stringify({ generatedAt: new Date().toISOString(), ...result }, null, 2)}\n`
  );
  result.manifestPath = manifestPath;

  return result;
}

module.exports = {
  DEFAULT_SIZE_THRESHOLD,
  convertOne,
};
