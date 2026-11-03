#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Jest cannot collect coverage for Svelte components under `--experimental-vm-modules`
// (ts-jest/svelte-jester output is not instrumented), so this gate enforces what a
// coverage threshold would: every rendered component is reachable from a component test.

const IMPORT_PATTERN =
  /(?:import\s+(?:[^'"]*?\s+from\s+)?|export\s+[^'"]*?\s+from\s+)['"]([^'"]+)['"]/g;

function walkFiles(dir, predicate) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, predicate));
    } else if (predicate(fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
}

function isSvelteFile(filePath) {
  return filePath.endsWith('.svelte');
}

function isScriptOrSvelteFile(filePath) {
  return /\.(?:svelte|ts|js)$/.test(filePath) && !filePath.endsWith('.d.ts');
}

function resolveImport(fromFile, specifier, rootDir) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base];
  if (!path.extname(base)) {
    candidates.push(`${base}.svelte`, `${base}.ts`, `${base}.js`);
    candidates.push(path.join(base, 'index.ts'), path.join(base, 'index.js'));
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      if (!candidate.startsWith(rootDir)) return null;
      return candidate;
    }
  }
  return null;
}

function collectReachableSvelteFiles(rootDir) {
  const testsDir = path.join(rootDir, 'tests');
  const entries = walkFiles(testsDir, (file) => file.endsWith('.svelte.test.ts'));
  const reachableSvelte = new Set();
  const visited = new Set();
  const queue = [...entries];

  while (queue.length > 0) {
    const file = queue.pop();
    if (visited.has(file) || !isScriptOrSvelteFile(file)) continue;
    visited.add(file);

    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(IMPORT_PATTERN)) {
      const target = resolveImport(file, match[1], rootDir);
      if (!target) continue;
      if (isSvelteFile(target)) reachableSvelte.add(target);
      queue.push(target);
    }
  }

  return { reachableSvelte, entries };
}

function checkSvelteTestReachability(rootDir = process.cwd()) {
  const { reachableSvelte, entries } = collectReachableSvelteFiles(rootDir);
  const allSvelte = walkFiles(path.join(rootDir, 'src'), isSvelteFile);
  const missing = allSvelte.filter((file) => !reachableSvelte.has(file)).sort();

  return {
    missing: missing.map((file) => path.relative(rootDir, file)),
    total: allSvelte.length,
    reached: allSvelte.length - missing.length,
    testFiles: entries.length,
  };
}

function main() {
  const rootDir = process.cwd();
  const result = checkSvelteTestReachability(rootDir);

  if (result.missing.length > 0) {
    console.error(
      `Svelte render reachability failed: ${result.reached}/${result.total} components are ` +
        `reachable from ${result.testFiles} component test file(s).\n` +
        `Unrendered components:\n${result.missing.map((file) => `  - ${file}`).join('\n')}`,
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    `Svelte render reachability OK: ${result.reached}/${result.total} components reachable ` +
      `from ${result.testFiles} component test file(s).`,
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
  checkSvelteTestReachability,
  collectReachableSvelteFiles,
  resolveImport,
};
