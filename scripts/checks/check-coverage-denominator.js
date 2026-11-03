#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const ts = require('typescript');

// Jest discovers untested files through the haste map, which only crawls
// `roots`. If a source tree is not a root, collectCoverageFrom silently skips
// the modules no test imports, so the denominator shrinks instead of the gate
// catching the new gap. This check compares the generated report with the
// source tree to prove the denominator is complete.

function walkTypeScriptFiles(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTypeScriptFiles(fullPath, results);
    } else if (fullPath.endsWith('.ts') && !fullPath.endsWith('.d.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

// A module whose declarations are all types emits no JavaScript, so Jest has
// nothing to instrument and no coverage entry to record. Such a module cannot
// hide untested logic, so it is outside the runtime denominator.
function hasRuntimeCode(filePath) {
  const output = ts.transpileModule(fs.readFileSync(filePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: filePath,
  }).outputText;
  return (
    output
      .replace(/^["']use strict["'];?/gm, '')
      .replace(/export \{\};?/g, '')
      .trim().length > 0
  );
}

function runtimeTypeScriptFiles(rootDir) {
  return walkTypeScriptFiles(path.join(rootDir, 'src')).filter(hasRuntimeCode);
}

function findMissingCoverageEntries(rootDir, coverageReport) {
  const covered = new Set(Object.keys(coverageReport).map((file) => path.relative(rootDir, file)));
  return runtimeTypeScriptFiles(rootDir)
    .map((file) => path.relative(rootDir, file))
    .filter((file) => !covered.has(file))
    .sort();
}

function checkCoverageDenominator(
  rootDir = process.cwd(),
  coveragePath = path.join(rootDir, 'coverage', 'coverage-final.json'),
) {
  if (!fs.existsSync(coveragePath)) {
    throw new Error(
      `Coverage report not found at ${path.relative(rootDir, coveragePath)}; ` +
        'run the suite with --coverage first.',
    );
  }

  const report = JSON.parse(fs.readFileSync(coveragePath, 'utf8'));
  const total = runtimeTypeScriptFiles(rootDir).length;
  const missing = findMissingCoverageEntries(rootDir, report);

  return { missing, total, covered: total - missing.length };
}

function main() {
  const rootDir = process.cwd();
  const result = checkCoverageDenominator(rootDir);

  if (result.missing.length > 0) {
    console.error(
      `Coverage denominator is missing ${result.missing.length} of ${result.total} src modules:\n` +
        result.missing.map((file) => `  - ${file}`).join('\n') +
        '\nAdd the source tree to jest.config.js `roots` so collectCoverageFrom sees untested files.',
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    `Coverage denominator OK: all ${result.total} runtime src modules appear in coverage-final.json.`,
  );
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
  checkCoverageDenominator,
  findMissingCoverageEntries,
  walkTypeScriptFiles,
};
