#!/usr/bin/env node
'use strict';

/**
 * Runs a repository tool written in TypeScript.
 *
 * Jest and webpack keep this project on CommonJS, and the tooling follows:
 * its entry points are plain `require` scripts. Node cannot `require` a
 * `.ts` file on its own, so this file is the one place that defines the JS/TS
 * boundary — transpiling every `.ts` module in CommonJS as it is loaded — and
 * then hands control to the requested entry point.
 *
 * Usage: node scripts/run-typescript-tool.js <entry.ts> [args...]
 */

const fs = require('fs');
const path = require('path');
const ts = require('typescript');

function registerTypeScript() {
  require.extensions['.ts'] = (module, filename) => {
    const source = fs.readFileSync(filename, 'utf8');
    const output = ts.transpileModule(source, {
      fileName: filename,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        resolveJsonModule: true,
        skipLibCheck: true,
      },
    }).outputText;

    module._compile(output, filename);
  };
}

const [entry, ...args] = process.argv.slice(2);

if (!entry) {
  process.stderr.write('Usage: node scripts/run-typescript-tool.js <entry.ts> [args...]\n');
  process.exitCode = 1;
} else {
  registerTypeScript();
  // Entry points parse `process.argv.slice(2)` as their own arguments, so
  // present the tool path where the runner path normally sits.
  process.argv = [process.argv[0], path.resolve(entry), ...args];
  require(path.resolve(entry));
}
