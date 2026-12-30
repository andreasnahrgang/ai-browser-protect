#!/usr/bin/env node

const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

const {
  missingOnnxRuntimeAssets,
  missingPreparedModelAssets,
  modelAssetStatusMessage,
} = require('./extension-packaging');
const { checkVersion } = require('./version');
const {
  FORBIDDEN_PACKAGE_PREFIXES,
  REQUIRED_PACKAGE_FILES,
  isForbiddenPackageEntry,
  listPackageEntries,
} = require('./release-contents');

const DEFAULT_VERSION = null;
const RELEASE_DIR = 'release';
const PGSCAN_BIN_DIR = path.join('crate', 'target', 'release');

function npmCommand() {
  return process.platform === 'win32' ? 'npm.cmd' : 'npm';
}

/** Binary name of the gate CLI for the machine that runs the build. */
function pgscanSourcePath(rootDir) {
  const fileName = process.platform === 'win32' ? 'pgscan.exe' : 'pgscan';
  return path.join(rootDir, PGSCAN_BIN_DIR, fileName);
}

/**
 * Release name for the pgscan binary. The checksum suffix is not `.sha256`
 * because `scripts/version.js` only accepts the public or enterprise release
 * archive names for `.sha256` files in `release/`.
 */
function pgscanArtifactName(version) {
  const extension = process.platform === 'win32' ? '.exe' : '';
  return `privacy-guardrail-pgscan-${version}-${process.platform}-${process.arch}${extension}`;
}

function readPackageVersion(rootDir) {
  const packageJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  return packageJson.version;
}

function runStep(label, command, args, options = {}) {
  console.log(`\n> ${label}`);
  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- local build tool; command and args are fixed literals or operator-controlled build settings, never request/user input.
  const result = childProcess.spawnSync(command, args, {
    cwd: options.cwd || process.cwd(),
    env: { ...process.env, ...(options.env || {}) },
    stdio: 'inherit',
    shell: false,
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit code ${result.status}.`);
  }
}

function assertCleanGitWorktree(rootDir) {
  const status = childProcess.execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  if (status.trim().length > 0) {
    throw new Error(
      [
        'Official release packaging requires a clean Git worktree.',
        'Commit, stash, or remove local changes before running `npm run package:release`.',
        'For local package-contents checks without the clean-tree guard, run `npm run package:dry-run`.',
      ].join(' ')
    );
  }
}

function assertPreparedReleaseAssets(rootDir) {
  const missingRuntimeAssets = missingOnnxRuntimeAssets(rootDir);
  if (missingRuntimeAssets.length > 0) {
    throw new Error(
      `Missing ONNX Runtime Web assets in node_modules/onnxruntime-web/dist: ${missingRuntimeAssets.join(', ')}. Run npm install before packaging.`
    );
  }

  const missingModelAssets = missingPreparedModelAssets(rootDir);
  if (missingModelAssets.length > 0) {
    throw new Error(modelAssetStatusMessage(missingModelAssets));
  }
}

function assertVersionAligned(rootDir, version) {
  const result = checkVersion({ rootDir, expectedVersion: version });
  if (result.errors.length > 0) {
    throw new Error(['Version check failed:', ...result.errors.map((error) => `- ${error}`)].join('\n'));
  }
}

function writeZip(entries, zipPath) {
  const zip = new AdmZip();
  for (const entry of entries) {
    const content = entry.content !== undefined ? entry.content : fs.readFileSync(entry.absolutePath);
    zip.addFile(entry.relativePath, content);
  }
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  zip.writeZip(zipPath);
}

// Chrome Web Store rejects a manifest "key"; the store assigns its own item ID.
function stripManifestKey(manifestPath) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  delete manifest.key;
  return Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function createReleasePackage(options = {}) {
  const rootDir = options.rootDir || process.cwd();
  const version = options.version || readPackageVersion(rootDir);
  const distDir = options.distDir || path.join(rootDir, 'dist');
  const releaseDir = options.releaseDir || path.join(rootDir, RELEASE_DIR);
  const dryRun = Boolean(options.dryRun);
  const skipBuild = Boolean(options.skipBuild);
  const enterprise = Boolean(options.enterprise);
  const cws = Boolean(options.cws);

  if (!dryRun) {
    assertCleanGitWorktree(rootDir);
  }
  assertVersionAligned(rootDir, version);
  if (!dryRun || !skipBuild) {
    assertPreparedReleaseAssets(rootDir);
  }

  if (!skipBuild) {
    runStep('WASM release build', npmCommand(), ['run', 'build:wasm'], { cwd: rootDir });
    runStep(
      enterprise ? 'Enterprise extension build with required BardsAI assets' : 'Extension build with required BardsAI assets',
      npmCommand(),
      ['run', enterprise ? 'build:ext:enterprise' : 'build:ext'],
      {
        cwd: rootDir,
        env: { NER_MODEL_ASSETS_REQUIRED: '1' },
      }
    );
    runStep(
      'pgscan gate CLI release build',
      'cargo',
      ['build', '--release', '--bin', 'pgscan', '--manifest-path', path.join('crate', 'Cargo.toml')],
      { cwd: rootDir }
    );
  }

  const { entries, excluded } = listPackageEntries(distDir);
  const artifactPrefix = enterprise ? 'ai-browser-protect-enterprise' : 'privacy-guardrail';
  const artifactSuffix = cws ? '-cws' : '';
  const fileName = `${artifactPrefix}-${version}${artifactSuffix}.zip`;
  const zipPath = path.join(releaseDir, fileName);
  const checksumPath = path.join(releaseDir, `${artifactPrefix}-${version}${artifactSuffix}.sha256`);
  const pgscanPath = path.join(releaseDir, pgscanArtifactName(version));
  const pgscanChecksumPath = `${pgscanPath}.SHA256SUMS`;
  const pgscan = {
    sourcePath: pgscanSourcePath(rootDir),
    path: pgscanPath,
    checksumPath: pgscanChecksumPath,
  };

  if (dryRun) {
    return {
      dryRun: true,
      zipPath,
      checksumPath,
      entries: entries.map((entry) => entry.relativePath),
      excluded,
      pgscan: { ...pgscan, present: fs.existsSync(pgscan.sourcePath) },
    };
  }

  // Never ship a manifest `key` in a release archive: Chrome Web Store rejects
  // such uploads ("key" field not allowed) and every store/managed deployment
  // must be safe to upload as-is.
  const zipEntries = entries.map((entry) =>
    entry.relativePath === 'manifest.json'
      ? { ...entry, content: stripManifestKey(entry.absolutePath) }
      : entry
  );
  writeZip(zipEntries, zipPath);
  const packagedManifest = JSON.parse(new AdmZip(zipPath).readFile('manifest.json').toString('utf8'));
  if ('key' in packagedManifest) {
    fs.rmSync(zipPath, { force: true });
    throw new Error('Refusing to package a manifest containing "key"; Chrome Web Store rejects it.');
  }
  const checksum = sha256File(zipPath);
  fs.writeFileSync(checksumPath, `${checksum}  ${fileName}\n`);

  if (fs.existsSync(pgscan.sourcePath)) {
    fs.mkdirSync(releaseDir, { recursive: true });
    fs.copyFileSync(pgscan.sourcePath, pgscanPath);
    if (process.platform !== 'win32') fs.chmodSync(pgscanPath, 0o755);
    fs.writeFileSync(
      pgscanChecksumPath,
      `${sha256File(pgscanPath)}  ${path.basename(pgscanPath)}\n`
    );
  } else if (skipBuild) {
    // `--skip-build` reuses existing outputs; a missing binary is reported, not
    // silently folded into a release that claims to ship pgscan.
    console.warn(`pgscan binary not found at ${pgscan.sourcePath}; skipped the pgscan artifact.`);
  } else {
    throw new Error(`pgscan build produced no binary at ${pgscan.sourcePath}.`);
  }

  return {
    dryRun: false,
    zipPath,
    checksumPath,
    checksum,
    entries: entries.map((entry) => entry.relativePath),
    excluded,
    pgscan: { ...pgscan, present: fs.existsSync(pgscanPath) },
  };
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = {
    command,
    version: DEFAULT_VERSION,
    dryRun: command === 'dry-run',
    skipBuild: command === 'dry-run',
    enterprise: false,
    cws: false,
  };

  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--version') {
      const value = rest[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--version requires a value.');
      options.version = value;
      i += 1;
      continue;
    }
    if (arg === '--skip-build') {
      options.skipBuild = true;
      continue;
    }
    if (arg === '--enterprise') {
      options.enterprise = true;
      continue;
    }
    if (arg === '--cws') {
      options.cws = true;
      continue;
    }
    throw new Error(`Unknown option: ${arg}`);
  }

  return options;
}

function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (!['release', 'dry-run'].includes(options.command)) {
    throw new Error(
      'Usage: node scripts/package-release.js <release|dry-run> [--version x.y.z] [--skip-build] [--enterprise] [--cws]'
    );
  }

  const result = createReleasePackage(options);
  if (result.dryRun) {
    console.log(`Package dry run passed for ${result.zipPath}.`);
    console.log(`Would include ${result.entries.length} files; excluded ${result.excluded.length} generated or source-map files.`);
    console.log(
      `Would copy pgscan to ${result.pgscan.path} (${result.pgscan.present ? 'built binary present' : `no binary at ${result.pgscan.sourcePath}`}).`
    );
    return;
  }

  console.log(`Created ${result.zipPath}`);
  console.log(`Wrote ${result.checksumPath}`);
  console.log(`SHA-256: ${result.checksum}`);
  if (result.pgscan.present) {
    console.log(`Copied ${result.pgscan.path}`);
    console.log(`Wrote ${result.pgscan.checksumPath}`);
  }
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
  DEFAULT_VERSION,
  FORBIDDEN_PACKAGE_PREFIXES,
  REQUIRED_PACKAGE_FILES,
  assertCleanGitWorktree,
  assertPreparedReleaseAssets,
  createReleasePackage,
  isForbiddenPackageEntry,
  listPackageEntries,
  parseArgs,
  pgscanArtifactName,
  readPackageVersion,
  sha256File,
};
