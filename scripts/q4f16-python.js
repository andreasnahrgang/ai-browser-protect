const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const DEFAULT_PYTHON = 'python3';
const DEFAULT_BITS = 4;
const DEFAULT_BLOCK_SIZE = 32;
const DEFAULT_SYMMETRIC = true;
const DEFAULT_QUANT_FORMAT = 'QOperator';
const DEFAULT_OP_TYPES_TO_QUANTIZE = ['MatMul'];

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

function runPythonCode(pythonCommand, code, action, spawnSyncImpl = spawnSync) {
  const result = spawnSyncImpl(pythonCommand, ['-c', code], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  if (result.error) {
    throw new Error(`Failed to ${action} with ${pythonCommand}: ${result.error.message}`);
  }

  return result;
}

function pythonFailureDetails(result) {
  return (result.stderr || result.stdout || '').trim();
}

function formatPythonSetupError(pythonCommand, details) {
  const missingOnnxIr = /No module named ['"]onnx_ir['"]|onnx-ir|onnx_ir/.test(details);
  return [
    `Python setup is missing ONNX Runtime MatMulNBits quantization support for ${pythonCommand}.`,
    'Install or upgrade onnxruntime in that Python environment and ensure onnx is installed.',
    missingOnnxIr
      ? 'The MatMulNBits quantizer also needs the onnx-ir package, imported as onnx_ir.'
      : 'The required import is onnxruntime.quantization.matmul_nbits_quantizer.',
    details,
  ]
    .filter(Boolean)
    .join(' ');
}

function assertQ4f16PythonSetup(pythonCommand, spawnSyncImpl = spawnSync) {
  const code = `
import sys
try:
    import onnx
    from onnxruntime.quantization import matmul_nbits_quantizer, quant_utils
except ModuleNotFoundError as exc:
    print(f"MODULE_NOT_FOUND:{exc.name}", file=sys.stderr)
    raise
except ImportError as exc:
    print(f"IMPORT_ERROR:{exc}", file=sys.stderr)
    raise

required = [
    ("matmul_nbits_quantizer", matmul_nbits_quantizer, "DefaultWeightOnlyQuantConfig"),
    ("matmul_nbits_quantizer", matmul_nbits_quantizer, "MatMulNBitsQuantizer"),
    ("quant_utils", quant_utils, "QuantFormat"),
]
missing = [f"{module}.{name}" for module, obj, name in required if not hasattr(obj, name)]
if missing:
    raise ImportError("Missing MatMulNBits quantizer API: " + ", ".join(missing))
`.trim();

  const result = runPythonCode(pythonCommand, code, 'check q4f16 Python setup', spawnSyncImpl);
  if (result.status !== 0) {
    throw new Error(formatPythonSetupError(pythonCommand, pythonFailureDetails(result)));
  }
}

function convertFloatOnnxToFp16(inputPath, outputPath, pythonCommand, spawnSyncImpl = spawnSync) {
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

  const result = runPythonCode(pythonCommand, code, 'convert ONNX model to fp16', spawnSyncImpl);
  if (result.status !== 0) {
    const details = pythonFailureDetails(result);
    throw new Error(
      [
        `Failed to create fp16 intermediate with ${pythonCommand}.`,
        'Install onnx and onnxruntime in that Python environment, or provide onnx/model_fp16.onnx.',
        details,
      ]
        .filter(Boolean)
        .join(' ')
    );
  }
}

function quantizeFp16OnnxToQ4f16(inputPath, outputPath, options) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const inputLiteral = JSON.stringify(inputPath);
  const outputLiteral = JSON.stringify(outputPath);
  const accuracyLevelLiteral =
    options.accuracyLevel === undefined ? 'None' : JSON.stringify(options.accuracyLevel);

  const code = `
import onnx
from onnxruntime.quantization import matmul_nbits_quantizer, quant_utils

model = onnx.load(${inputLiteral})
quant_config = matmul_nbits_quantizer.DefaultWeightOnlyQuantConfig(
    block_size=${JSON.stringify(options.blockSize)},
    is_symmetric=${options.symmetric ? 'True' : 'False'},
    accuracy_level=${accuracyLevelLiteral},
    quant_format=quant_utils.QuantFormat.QOperator,
    op_types_to_quantize=("MatMul",),
    bits=${DEFAULT_BITS},
)
quant_kwargs = dict(
    model=model,
    block_size=${JSON.stringify(options.blockSize)},
    is_symmetric=${options.symmetric ? 'True' : 'False'},
    accuracy_level=${accuracyLevelLiteral},
    algo_config=quant_config,
)
# onnxruntime >= 1.22 moved the bits argument into the algo config; older
# versions require it on the quantizer itself. Support both.
import inspect
if "bits" in inspect.signature(matmul_nbits_quantizer.MatMulNBitsQuantizer.__init__).parameters:
    quant_kwargs["bits"] = ${DEFAULT_BITS}
quant = matmul_nbits_quantizer.MatMulNBitsQuantizer(**quant_kwargs)
quant.process()
quant.model.save_model_to_file(${outputLiteral}, True)
`.trim();

  const result = runPythonCode(
    options.python || DEFAULT_PYTHON,
    code,
    'quantize ONNX model to q4f16',
    options.spawnSyncImpl
  );
  if (result.status !== 0) {
    const details = pythonFailureDetails(result);
    throw new Error(
      [
        `Failed to quantize ONNX model to q4f16 with ${options.python || DEFAULT_PYTHON}.`,
        'The q4f16 path uses onnxruntime.quantization.matmul_nbits_quantizer with QOperator MatMulNBits.',
        details,
      ]
        .filter(Boolean)
        .join(' ')
    );
  }
}

function validateQ4f16Output(outputPath, options = {}) {
  const outputLiteral = JSON.stringify(outputPath);
  // The recorded location must match the `path` the runtime passes to ONNX
  // Runtime via session_options.externalData (see NerExternalDataAsset).
  const locationLiteral = JSON.stringify(`${path.basename(outputPath)}.data`);
  const code = `
import json
import onnx

output_path = ${outputLiteral}
location = ${locationLiteral}

graph_only = onnx.load(output_path, load_external_data=False)
locations = set()
for tensor in graph_only.graph.initializer:
    if tensor.data_location == onnx.TensorProto.EXTERNAL:
        locations.update(
            entry.value for entry in tensor.external_data if entry.key == "location"
        )
if locations != {location}:
    raise RuntimeError(
        f"external-data locations {sorted(locations)} != [{location}]; the runtime resolves q4f16 weights via session_options.externalData"
    )

model = onnx.load(output_path)
onnx.checker.check_model(model)
count = sum(1 for node in model.graph.node if node.domain == "com.microsoft" and node.op_type == "MatMulNBits")
if count < 1:
    raise RuntimeError("Expected at least one com.microsoft::MatMulNBits node in the generated q4f16 graph.")
print(json.dumps({"onnxChecker": "passed", "matMulNBitsNodeCount": count, "externalTensorLocations": sorted(locations)}))
`.trim();

  const result = runPythonCode(
    options.python || DEFAULT_PYTHON,
    code,
    'validate generated q4f16 ONNX model',
    options.spawnSyncImpl
  );
  if (result.status !== 0) {
    const details = pythonFailureDetails(result);
    throw new Error(
      [
        `Generated q4f16 ONNX validation failed for ${outputPath}.`,
        'onnx.checker.check_model must pass, the graph must contain com.microsoft::MatMulNBits, and all external tensors must record the <output>.data location the runtime expects.',
        details,
      ]
        .filter(Boolean)
        .join(' ')
    );
  }

  try {
    return JSON.parse((result.stdout || '').trim());
  } catch (error) {
    throw new Error(`Unable to parse q4f16 validation output from ${options.python || DEFAULT_PYTHON}: ${error.message}`);
  }
}

function q4f16QuantizationMetadata(options) {
  return {
    bits: DEFAULT_BITS,
    blockSize: options.blockSize,
    symmetric: options.symmetric,
    quantFormat: DEFAULT_QUANT_FORMAT,
    opTypesToQuantize: DEFAULT_OP_TYPES_TO_QUANTIZE,
    accuracyLevel: options.accuracyLevel ?? null,
  };
}

module.exports = {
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
};
