'use strict';

const { stripEmbindNewFunction } = require('./strip-embind-new-function');

module.exports = function stripEmbindLoader(source) {
  this.addDependency(this.resourcePath);
  return stripEmbindNewFunction(source, this.resourcePath);
};
