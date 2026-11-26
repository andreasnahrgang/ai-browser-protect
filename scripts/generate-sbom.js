#!/usr/bin/env node
/**
 * Generate a CycloneDX SBOM for the production npm dependency graph.
 *
 * Usage:
 *   node scripts/generate-sbom.js [--output sbom.cyclonedx.json]
 *
 * `--package-lock-only` keeps the command independent of node_modules and of
 * optional native packages that are not installed on every machine.
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  let output = 'sbom.cyclonedx.json';
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--output') {
      output = argv[i + 1];
      i += 1;
    } else {
      throw new Error(`Unknown option: ${argv[i]}`);
    }
  }
  return output;
}

function main() {
  const output = parseArgs(process.argv.slice(2));
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(
    npm,
    ['sbom', '--package-lock-only', '--omit=dev', '--sbom-format=cyclonedx'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`npm sbom failed (exit ${result.status}): ${result.stderr}`);
  }

  // Validate before writing so a broken SBOM cannot be signed.
  JSON.parse(result.stdout);
  const target = path.resolve(ROOT, output);
  fs.writeFileSync(target, result.stdout, 'utf8');
  console.log(`Wrote ${path.relative(ROOT, target)}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { parseArgs };
