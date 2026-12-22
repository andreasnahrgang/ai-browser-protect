#!/usr/bin/env node
'use strict';

// Repo adapter for the capability-truth-pass skill script. Defaults target this
// repository's claim map; any --map/--repo/--report/--strict flags are passed
// through unchanged.

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

if (!fs.existsSync(path.join(process.cwd(), 'package.json'))) {
  console.error('capability-claims: package.json not found — run from the repository root (vom Repo-Root ausführen).');
  process.exit(2);
}

const SCRIPT = path.resolve(
  __dirname,
  '..',
  '..',
  'skills',
  'capability-truth-pass',
  'scripts',
  'check-capability-claims.mjs',
);

const args = process.argv.slice(2);
const hasMap = args.includes('--map');
const hasRepo = args.includes('--repo');
const passThrough = [
  ...args,
  ...(hasMap ? [] : ['--map', 'docs/status/capability-claims.json']),
  ...(hasRepo ? [] : ['--repo', '.']),
];

const result = spawnSync(process.execPath, [SCRIPT, ...passThrough], {
  stdio: 'inherit',
  cwd: process.cwd(),
});

if (result.error) {
  console.error(`capability-claims: cannot start checker: ${result.error.message}`);
  process.exit(2);
}
process.exit(result.status === null ? 2 : result.status);
