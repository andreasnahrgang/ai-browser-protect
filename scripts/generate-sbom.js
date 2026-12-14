#!/usr/bin/env node
/**
 * Generate a CycloneDX SBOM for the production npm dependency graph, plus the
 * `pgscan` gate CLI that ships as a release binary.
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

/** Version of the crate that produces the `pgscan` binary. */
function readCrateVersion() {
  const cargoToml = fs.readFileSync(path.join(ROOT, 'crate', 'Cargo.toml'), 'utf8');
  return /^version\s*=\s*"([^"]+)"/m.exec(cargoToml)?.[1] || null;
}

/** Adds pgscan as an application component; `npm sbom` only covers npm deps. */
function withPgscanComponent(sbom) {
  const version = readCrateVersion();
  if (!version) throw new Error('Could not read the crate version from crate/Cargo.toml.');
  if (typeof sbom !== 'object' || sbom === null) return sbom;

  sbom.components = Array.isArray(sbom.components) ? sbom.components : [];
  sbom.components.push({
    type: 'application',
    name: 'pgscan',
    version,
    description:
      'Rust gate CLI (crate/src/bin/pgscan.rs): metadata-only findings, exit 0 = clean, 2 = findings, 1 = error',
  });
  return sbom;
}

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
  const sbom = withPgscanComponent(JSON.parse(result.stdout));
  const target = path.resolve(ROOT, output);
  fs.writeFileSync(target, `${JSON.stringify(sbom, null, 2)}\n`, 'utf8');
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
