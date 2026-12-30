const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
const RELEASE_FILE_PATTERN = /^(?:privacy-guardrail|ai-browser-protect-enterprise)-(\d+\.\d+\.\d+)(?:-cws)?\.(zip|sha256)$/;

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function assertValidVersion(version) {
  if (!VERSION_PATTERN.test(version)) {
    throw new Error(`Version must use Chrome-compatible x.y.z numeric format; found "${version}".`);
  }
}

function setVersion(version, rootDir = process.cwd()) {
  assertValidVersion(version);

  const packagePath = path.join(rootDir, 'package.json');
  const lockPath = path.join(rootDir, 'package-lock.json');
  const manifestPath = path.join(rootDir, 'manifest.json');

  const packageJson = readJson(packagePath);
  const packageLock = readJson(lockPath);
  const manifest = readJson(manifestPath);

  packageJson.version = version;
  packageLock.version = version;
  if (packageLock.packages?.['']) {
    packageLock.packages[''].version = version;
  }
  manifest.version = version;

  writeJson(packagePath, packageJson);
  writeJson(lockPath, packageLock);
  writeJson(manifestPath, manifest);
}

function listReleaseFiles(rootDir) {
  const releaseDir = path.join(rootDir, 'release');
  if (!fs.existsSync(releaseDir)) return [];

  return fs.readdirSync(releaseDir)
    .filter((fileName) => fileName.endsWith('.zip') || fileName.endsWith('.sha256'))
    .sort();
}

function hasGitTag(rootDir, tagName) {
  try {
    const output = childProcess.execFileSync('git', ['tag', '--list', tagName], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return output.trim() === tagName;
  } catch {
    return false;
  }
}

function checkVersion(options = {}) {
  const rootDir = options.rootDir || process.cwd();
  const packageJson = readJson(path.join(rootDir, 'package.json'));
  const packageLock = readJson(path.join(rootDir, 'package-lock.json'));
  const manifest = readJson(path.join(rootDir, 'manifest.json'));
  const changelog = fs.readFileSync(path.join(rootDir, 'CHANGELOG.md'), 'utf8');

  const expectedVersion = options.expectedVersion || packageJson.version;
  const expectedTag = `v${expectedVersion}`;
  const errors = [];
  const warnings = [];

  try {
    assertValidVersion(expectedVersion);
  } catch (error) {
    errors.push(error.message);
  }

  const versions = {
    'package.json': packageJson.version,
    'package-lock.json': packageLock.version,
    'package-lock.json packages[""]': packageLock.packages?.['']?.version,
    'manifest.json': manifest.version,
  };

  for (const [label, actualVersion] of Object.entries(versions)) {
    if (actualVersion !== expectedVersion) {
      errors.push(`${label} version must be ${expectedVersion}; found ${actualVersion || 'missing'}.`);
    }
  }

  if (!changelog.includes(`## [${expectedVersion}]`)) {
    errors.push(`CHANGELOG.md must contain a release heading for [${expectedVersion}].`);
  }

  for (const fileName of listReleaseFiles(rootDir)) {
    const match = RELEASE_FILE_PATTERN.exec(fileName);
    if (!match) {
      errors.push(
        `release/${fileName} must be named privacy-guardrail-${expectedVersion}.zip or .sha256, ai-browser-protect-enterprise-${expectedVersion}.zip or .sha256, or the same with a -cws suffix.`
      );
      continue;
    }
    if (match[1] !== expectedVersion) {
      errors.push(`release/${fileName} carries version ${match[1]}; expected ${expectedVersion}.`);
    }
  }

  if (options.requireTag) {
    if (!hasGitTag(rootDir, expectedTag)) {
      errors.push(`Expected Git tag ${expectedTag} does not exist.`);
    }
  } else if (!hasGitTag(rootDir, expectedTag)) {
    warnings.push(`Expected Git tag for release: ${expectedTag}. Pass --require-tag during final release checks.`);
  }

  return {
    errors,
    warnings,
    expectedVersion,
    expectedTag,
  };
}

function lineOfOccurrence(text, pattern, occurrence = 0) {
  const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let match;
  let index = 0;
  while ((match = regex.exec(text)) !== null) {
    if (index === occurrence) return text.slice(0, match.index).split('\n').length;
    index += 1;
  }
  return null;
}

function sourceLine(rootDir, relativePath, pattern, occurrence = 0) {
  const absolute = path.join(rootDir, relativePath);
  if (!fs.existsSync(absolute)) return null;
  return lineOfOccurrence(fs.readFileSync(absolute, 'utf8'), pattern, occurrence);
}

function readTextVersion(rootDir, relativePath, pattern) {
  const absolute = path.join(rootDir, relativePath);
  if (!fs.existsSync(absolute)) return { version: null, line: null, missing: true };
  const text = fs.readFileSync(absolute, 'utf8');
  const match = text.match(pattern);
  return {
    version: match ? (match[1] ?? match[0]) : null,
    line: match ? lineOfOccurrence(text, pattern) : null,
    missing: false,
  };
}

/**
 * ADR 0024 version-source inventory (WP-11 / migration step 5).
 * Reads every concept from its source file; never writes anything.
 *
 * Fatal (exit 1) only for rules the ADR fixes:
 *  - manifest.json and package-lock.json mirror the family release;
 *  - the MCP handshake/banner equals the family release.
 * Package-local versions are their own concepts. Gateway/Chart values are
 * reported as owner-documented drift while the Addendum leaves them open.
 */
function checkVersionSources(options = {}) {
  const rootDir = options.rootDir || process.cwd();
  const errors = [];
  const rows = [];
  const addRow = (label, relativePath, linePattern, version, status, detail, occurrence = 0) => {
    const line = sourceLine(rootDir, relativePath, linePattern, occurrence);
    rows.push({
      label,
      source: line ? `${relativePath}:${line}` : relativePath,
      version: version === null || version === undefined ? 'missing' : String(version),
      status,
      detail: detail || '',
    });
  };
  const addVersionRow = (label, relativePath, pattern, categorize, occurrence = 0) => {
    const read = readTextVersion(rootDir, relativePath, pattern);
    if (read.missing || read.version === null) {
      addRow(label, relativePath, pattern, null, 'drift(unexpected)', 'source missing or unreadable', occurrence);
      errors.push(`${relativePath}: version source missing or unreadable`);
      return null;
    }
    addRow(label, relativePath, pattern, read.version, categorize(read.version), '', occurrence);
    return read.version;
  };

  const family = addVersionRow(
    'Familienrelease',
    'package.json',
    /"version"\s*:\s*"([^"]+)"/,
    () => 'ok (source)',
  );
  const expectedFamily = options.expectedFamily || family || '';

  const manifest = addVersionRow(
    'Extension manifest',
    'manifest.json',
    /"version"\s*:\s*"([^"]+)"/,
    (version) => {
      if (version === expectedFamily) return 'ok';
      errors.push(`manifest.json version ${version} differs from family ${expectedFamily}`);
      return 'drift(unexpected)';
    },
  );

  const lockRoot = addVersionRow(
    'Lockfile root',
    'package-lock.json',
    /"version"\s*:\s*"([^"]+)"/,
    (version) => {
      if (version === expectedFamily) return 'ok';
      errors.push(`package-lock.json version ${version} differs from family ${expectedFamily}`);
      return 'drift(unexpected)';
    },
    0,
  );
  addVersionRow(
    'Lockfile packages[""]',
    'package-lock.json',
    /"version"\s*:\s*"([^"]+)"/,
    (version) => {
      if (version === expectedFamily) return 'ok';
      errors.push(`package-lock.json packages[""].version ${version} differs from family ${expectedFamily}`);
      return 'drift(unexpected)';
    },
    1,
  );

  const mcpBanner = addVersionRow(
    'MCP-Handshake/Banner',
    'mcp-server/src/server.ts',
    /const SERVER_VERSION\s*=\s*['"]([^'"]+)['"]/,
    (version) => {
      if (version === expectedFamily) return 'ok';
      errors.push(`mcp-server/src/server.ts SERVER_VERSION ${version} differs from family ${expectedFamily}`);
      return 'drift(unexpected)';
    },
  );

  addVersionRow(
    'MCP package',
    'mcp-server/package.json',
    /"version"\s*:\s*"([^"]+)"/,
    () => 'ok (package-local)',
  );
  addVersionRow(
    'VS Code package',
    'vs-plugin/package.json',
    /"version"\s*:\s*"([^"]+)"/,
    () => 'ok (package-local)',
  );

  const gatewayVersion = addVersionRow(
    'Gateway service',
    'gateway-service/src/server.ts',
    /const VERSION\s*=\s*['"]([^'"]+)['"]/,
    (version) => (version === expectedFamily ? 'ok' : 'drift(owner-documented)'),
  );
  const chartVersion = addVersionRow(
    'Gateway chart version',
    'gateway-service/helm/Chart.yaml',
    /^version:\s*["']?([^"'\s]+)["']?/m,
    (version) => (version === expectedFamily ? 'ok' : 'drift(owner-documented)'),
  );
  const chartAppVersion = addVersionRow(
    'Gateway chart appVersion',
    'gateway-service/helm/Chart.yaml',
    /^appVersion:\s*["']?([^"'\s]+)["']?/m,
    (version) => (version === expectedFamily ? 'ok' : 'drift(owner-documented)'),
  );
  addVersionRow(
    'Console web package',
    'console-web/package.json',
    /"version"\s*:\s*"([^"]+)"/,
    () => 'ok (package-local)',
  );

  if (gatewayVersion !== null && chartAppVersion !== null && gatewayVersion !== chartAppVersion) {
    const gatewayRow = rows.find((row) => row.label === 'Gateway service');
    if (gatewayRow) {
      gatewayRow.detail = `gateway VERSION ${gatewayVersion} vs chart appVersion ${chartAppVersion}`;
    }
  }
  const notes = [];
  if (manifest === null) notes.push('manifest.json version missing');
  if (lockRoot === null) notes.push('package-lock.json version missing');
  if (mcpBanner === null) notes.push('MCP banner missing');
  if (gatewayVersion !== null && chartAppVersion !== null && gatewayVersion !== chartAppVersion) {
    notes.push(`owner-documented drift: gateway ${gatewayVersion} vs Chart appVersion ${chartAppVersion}`);
  }
  if (chartVersion !== null && chartVersion !== expectedFamily) {
    notes.push(`owner-documented drift: Chart version ${chartVersion} vs family ${expectedFamily}`);
  }
  return { family: expectedFamily, rows, errors, notes };
}

function formatVersionTable(result) {
  const headers = ['source', 'version', 'status'];
  const width = (values) => Math.max(...values.map((value) => String(value).length));
  const sourceWidth = width([headers[0], ...result.rows.map((row) => row.source)]);
  const versionWidth = width([headers[1], ...result.rows.map((row) => row.version)]);
  const lines = [
    `${'source'.padEnd(sourceWidth)}  ${'version'.padEnd(versionWidth)}  status`,
    `${'-'.repeat(sourceWidth)}  ${'-'.repeat(versionWidth)}  ------`,
  ];
  for (const row of result.rows) {
    const note = row.detail ? ` — ${row.detail}` : '';
    lines.push(`${row.source.padEnd(sourceWidth)}  ${row.version.padEnd(versionWidth)}  ${row.status}${note}`);
  }
  for (const note of result.notes) lines.push(`# ${note}`);
  return lines.join('\n');
}

function parseArgs(argv) {
  const [command, maybeVersion, ...flags] = argv;
  const isOptionCommand = command === '--check' || command === '--write';
  const rest = isOptionCommand ? [maybeVersion, ...flags].filter((entry) => entry !== undefined) : [maybeVersion, ...flags];
  const hasFlag = (flag) => rest.includes(flag) || maybeVersion === flag;
  const expectedVersion = rest.find((entry) => entry && !entry.startsWith('--'));

  return {
    command: command === '--check' ? 'check' : command === '--write' ? 'write' : command,
    expectedVersion,
    requireTag: hasFlag('--require-tag'),
  };
}

function main(argv = process.argv.slice(2)) {
  const { command, expectedVersion, requireTag } = parseArgs(argv);

  if (command === 'set' || command === 'write') {
    if (!expectedVersion) {
      throw new Error(`Usage: node scripts/version.js ${command === 'write' ? '--write' : 'set'} <x.y.z>`);
    }
    setVersion(expectedVersion);
    console.log(`Set release metadata version to ${expectedVersion}.`);
    if (command === 'write') {
      console.log('Scope: package.json, package-lock.json and manifest.json only; package-local manifests, MCP/Gateway literals, Chart and compatibility manifest are not auto-written.');
    }
    return;
  }

  if (command === 'check') {
    const result = checkVersion({ expectedVersion, requireTag });
    for (const warning of result.warnings) {
      console.warn(`Warning: ${warning}`);
    }
    const inventory = checkVersionSources({ rootDir: process.cwd(), expectedFamily: result.expectedVersion });
    console.log(formatVersionTable(inventory));
    for (const error of inventory.errors) {
      console.error(`Version inventory: ${error}`);
    }
    if (result.errors.length > 0 || inventory.errors.length > 0) {
      console.error(
        ['Version check failed:', ...result.errors, ...inventory.errors].map((error) => `- ${error}`).join('\n'),
      );
      process.exitCode = 1;
      return;
    }

    console.log(`Version check passed for ${result.expectedVersion}; expected release tag is ${result.expectedTag}.`);
    return;
  }

  throw new Error('Usage: node scripts/version.js <--check|--write|set|check> [x.y.z] [--require-tag]');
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
  checkVersion,
  checkVersionSources,
  formatVersionTable,
  setVersion,
};
