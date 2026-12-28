#!/usr/bin/env node
// A1 clipboard-spike fixture gate (docs/plans/s1-a1-clipboard-spike.md §3.3, §7).
// Runs the production parser (`parsePastedTable`) over every synthetic fixture
// and compares its result with the fixture's expected.json. No parser copy and
// no new dependency: it reuses the same TypeScript loader and transitive jsdom
// DOMParser that scripts/checks/check-structured-tables.js uses.
//
// Usage:
//   node tools/clipboard-spike/parse-sample.mjs
//   node tools/clipboard-spike/parse-sample.mjs --self-check
//   node tools/clipboard-spike/parse-sample.mjs <fixture.html>

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, 'fixtures');
const PARSER = resolve(HERE, '../../src/content/structured/table-parser.ts');

const SOURCES = ['excel', 'libreoffice-calc', 'google-sheets', 'apple-numbers'];
const SOURCE_CASES = ['simple-3x3', 'merged', 'multiline-quote', 'unicode-locale', 'single-cell', 'nested'];
const EDGE_CASES = ['one-row', 'malformed', 'xss', 'hidden', 'many-tables', 'cap-rows', 'cap-cells', 'cap-chars', 'cap-cell-chars'];

const HTML_HEADER = /^<!-- fixture: synthetic \| source: (.+) \| structure: reconstructed \| created: \d{4}-\d{2}-\d{2} \| refresh-by: \d{4}-\d{2}-\d{2} \| synthetic — never paste real data -->$/;
const SYNTHETIC_WARNING = 'synthetic — never paste real data';

let parserCache = null;

function loadParser() {
  if (parserCache) return parserCache;
  if (typeof globalThis.DOMParser !== 'function') {
    const { JSDOM } = require('jsdom');
    globalThis.DOMParser = new JSDOM('').window.DOMParser;
  }
  require.extensions['.ts'] ??= (module, filename) => {
    const ts = require('typescript');
    const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    module._compile(outputText, filename);
  };
  parserCache = require(PARSER);
  return parserCache;
}

function toExpected(result) {
  if (result.kind === 'table') {
    const matrix = Array.from({ length: result.rows }, (_, row) =>
      Array.from({ length: result.cols }, (_, col) => result.cells[row * result.cols + col]?.text ?? ''),
    );
    return {
      kind: 'table',
      rows: result.rows,
      cols: result.cols,
      matrix,
      merges: result.merges,
      nonEmptyCells: result.cells.filter((cell) => cell.text.trim() !== '').length,
    };
  }
  if (result.kind === 'fallback') {
    // Matches the documented expected.json shapes: cap breaches keep their
    // reason; every other fallback is the plan's "no-table" outcome.
    if (result.reason === 'cap-exceeded') return { kind: 'cap-exceeded', reason: result.cap };
    return { kind: 'no-table' };
  }
  return result;
}

function parseFixture(htmlPath) {
  const html = readFileSync(htmlPath, 'utf8');
  const plainPath = htmlPath.replace(/\.html$/, '.plain.txt');
  const plainRaw = readFileSync(plainPath, 'utf8');
  const plain = plainRaw.split('\n').slice(1).join('\n').replace(/\n$/, '');
  const result = loadParser().parsePastedTable(html, plain);
  return toExpected(result);
}

function checkProvenance(htmlPath) {
  const htmlLines = readFileSync(htmlPath, 'utf8').split('\n');
  const match = htmlLines[0]?.match(HTML_HEADER);
  if (!match) throw new Error('line 1 is not the synthetic provenance header');
  const plainPath = htmlPath.replace(/\.html$/, '.plain.txt');
  const plainFirst = readFileSync(plainPath, 'utf8').split('\n')[0];
  if (!plainFirst.startsWith(`# fixture: synthetic | source: ${match[1]} | structure: reconstructed | created: `)) {
    throw new Error('plain fixture line 1 is not the matching synthetic provenance header');
  }
  if (!plainFirst.includes(SYNTHETIC_WARNING)) {
    throw new Error(`plain fixture line 1 is missing "${SYNTHETIC_WARNING}"`);
  }
}

function checkFixture(htmlPath) {
  checkProvenance(htmlPath);
  const expectedPath = htmlPath.replace(/\.html$/, '.expected.json');
  const expected = JSON.parse(readFileSync(expectedPath, 'utf8'));
  const actual = parseFixture(htmlPath);
  assert.deepStrictEqual(actual, expected);
  const label = relative(FIXTURES, htmlPath);
  console.log(`PASS ${label}`);
}

function checkManifest() {
  const htmlFiles = [];
  for (const source of SOURCES) {
    for (const name of SOURCE_CASES) htmlFiles.push(join(FIXTURES, source, `${name}.html`));
  }
  for (const name of EDGE_CASES) htmlFiles.push(join(FIXTURES, '_edge', `${name}.html`));
  const onDisk = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.name.endsWith('.html')) onDisk.push(abs);
    }
  };
  walk(FIXTURES);
  const extra = onDisk.filter((file) => !htmlFiles.includes(file));
  if (extra.length > 0) throw new Error(`unexpected fixture file(s): ${extra.map((f) => relative(FIXTURES, f)).join(', ')}`);
  return htmlFiles;
}

function selfCheck() {
  const htmlFiles = checkManifest();
  for (const htmlPath of htmlFiles) checkFixture(htmlPath);
  console.log(`self-check ok: ${htmlFiles.length} synthetic fixtures match expected.json`);
}

function main() {
  const arg = process.argv[2];
  if (!arg || arg === '--self-check') {
    selfCheck();
    return;
  }
  const htmlPath = resolve(arg);
  const expectedPath = htmlPath.replace(/\.html$/, '.expected.json');
  const result = parseFixture(htmlPath);
  console.log(JSON.stringify(result, null, 2));
  const expected = JSON.parse(readFileSync(expectedPath, 'utf8'));
  assert.deepStrictEqual(result, expected, `${arg} does not match expected.json`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
