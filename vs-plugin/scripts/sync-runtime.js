#!/usr/bin/env node
/**
 * Stages the extension's runtime pieces (build output only, both gitignored):
 *   crate/pkg-node/*  -> vs-plugin/wasm-src/pkg-node/  (engine glue)
 *   dist-mcp/*        -> vs-plugin/mcp-dist/           (MCP server, tree kept
 *                        as-is: its requires are relative to the layout)
 *
 * Run `npm run build:mcp` first — the root `build:vs` script chains it.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');

function copyTree(from, to) {
  if (!fs.existsSync(from)) {
    console.error(`build:vs — missing ${path.relative(root, from)}; run the prerequisite build.`);
    process.exit(1);
  }
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copyTree(source, target);
    } else {
      fs.copyFileSync(source, target);
    }
  }
  return true;
}

for (const [from, to] of [
  [path.join(root, 'crate', 'pkg-node'), path.join(root, 'vs-plugin', 'wasm-src', 'pkg-node')],
  [path.join(root, 'dist-mcp'), path.join(root, 'vs-plugin', 'mcp-dist')],
]) {
  copyTree(from, to);
  console.log(`build:vs — ${path.relative(root, from)} -> ${path.relative(root, to)}`);
}

// The hook is shipped next to the compiled extension, not compiled by tsc.
const hookSource = path.join(root, 'vs-plugin', 'src', 'hook', 'pg-hook.mjs');
const hookTarget = path.join(root, 'vs-plugin', 'dist-vs', 'vs-plugin', 'src', 'hook', 'pg-hook.mjs');
if (!fs.existsSync(hookSource)) {
  console.error(`build:vs — missing ${path.relative(root, hookSource)}.`);
  process.exit(1);
}
fs.mkdirSync(path.dirname(hookTarget), { recursive: true });
fs.copyFileSync(hookSource, hookTarget);
console.log(`build:vs — ${path.relative(root, hookSource)} -> ${path.relative(root, hookTarget)}`);
