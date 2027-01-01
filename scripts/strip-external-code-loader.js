'use strict';

const { stripExternalWasmFallback } = require('./strip-external-wasm-fallback');

module.exports = function stripExternalCodeLoader(source) {
  this.addDependency(this.resourcePath);
  return stripExternalWasmFallback(source, this.resourcePath);
};
