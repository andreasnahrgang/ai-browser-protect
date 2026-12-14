#!/usr/bin/env node
/**
 * Keeps the browser-support story honest:
 *
 * 1. Every `chrome.<api>` used in src/ must have a row in
 *    docs/status/browser-support-matrix.md (and vice versa, reported as warning).
 * 2. README.md, SUPPORT.md and TERMS.md must all point at that canonical matrix,
 *    so the support scope cannot drift apart again.
 *
 * Usage: node scripts/check-browser-apis.mjs [--matrix <path>]
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MATRIX = 'docs/status/browser-support-matrix.md';
const SUPPORT_DOCS = ['README.md', 'SUPPORT.md', 'TERMS.md'];

export function collectChromeApis(dir) {
  const counts = new Map();
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      for (const [api, n] of collectChromeApis(full)) counts.set(api, (counts.get(api) ?? 0) + n);
    } else if (entry.endsWith('.ts')) {
      const text = readFileSync(full, 'utf8');
      for (const match of text.matchAll(/chrome\.([a-zA-Z]+)/g)) {
        counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
      }
    }
  }
  return counts;
}

export function matrixApis(markdown) {
  const apis = new Set();
  for (const match of markdown.matchAll(/^\|\s*`chrome\.([a-zA-Z]+)`/gm)) apis.add(match[1]);
  return apis;
}

export function check({ rootDir = root, matrixPath = path.join(rootDir, MATRIX) } = {}) {
  const errors = [];
  const warnings = [];
  const used = collectChromeApis(path.join(rootDir, 'src'));
  const matrix = matrixApis(readFileSync(matrixPath, 'utf8'));

  for (const api of [...used.keys()].sort()) {
    if (!matrix.has(api)) errors.push(`chrome.${api} is used in src/ but missing from ${MATRIX}`);
  }
  for (const api of [...matrix].sort()) {
    if (!used.has(api)) warnings.push(`chrome.${api} is documented in ${MATRIX} but no longer used in src/`);
  }
  for (const doc of SUPPORT_DOCS) {
    const text = readFileSync(path.join(rootDir, doc), 'utf8');
    if (!text.includes('browser-support-matrix.md')) {
      errors.push(`${doc} does not reference ${MATRIX} (support scope must stay canonical)`);
    }
  }
  return { errors, warnings, used, matrix };
}

function main() {
  const matrixIndex = process.argv.indexOf('--matrix');
  const matrixPath = matrixIndex > -1 ? path.resolve(process.argv[matrixIndex + 1]) : undefined;
  const { errors, warnings } = check(matrixPath ? { matrixPath } : {});
  for (const warning of warnings) console.warn(`[browser-apis] warning: ${warning}`);
  if (errors.length > 0) {
    for (const error of errors) console.error(`[browser-apis] ${error}`);
    process.exit(1);
  }
  console.log('[browser-apis] ok: src/ APIs and support statements match the browser support matrix');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
