// The webpack `onnxruntime-common` alias and the names it must keep exporting.
// The build config and the validate gate both read this module, so the alias
// target cannot drift away from the export check that guards it.
const ONNX_COMMON_ALIAS = 'onnxruntime-web/webgpu';

/** Names transformers and this project resolve through the bare package. */
const ONNX_ALIAS_REQUIRED_EXPORTS = ['env', 'Tensor', 'InferenceSession'];

module.exports = { ONNX_ALIAS_REQUIRED_EXPORTS, ONNX_COMMON_ALIAS };
