#!/usr/bin/env node

const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');

const { ONNX_ALIAS_REQUIRED_EXPORTS, ONNX_COMMON_ALIAS } = require('./onnx-alias');

const DEFAULT_VERSION = null;

function npmCommand() {
  return process.platform === 'win32' ? 'npm.cmd' : 'npm';
}

function runStep(label, command, args, options = {}) {
  console.log(`\n> ${label}`);
  const result = childProcess.spawnSync(command, args, {
    cwd: options.cwd || process.cwd(),
    env: { ...process.env, ...(options.env || {}) },
    stdio: 'inherit',
    shell: false,
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`${label} failed with exit code ${result.status}.`);
  }
}

function runNpm(label, args, options) {
  runStep(label, npmCommand(), args, options);
}

// Transitive advisories are surfaced, never enforced: a new one would
// otherwise block every unrelated PR while no direct bump exists. The scheduled
// Dependabot update is where the fix lands; this keeps advisories visible on
// every validation run instead of waiting for someone to check manually. Direct
// production dependencies are gated below, where a bump actually exists.
function reportProductionAdvisories() {
  console.log('\n> Production dependency advisories (informational)');
  const result = childProcess.spawnSync(npmCommand(), ['audit', '--omit=dev'], {
    stdio: 'inherit',
    shell: false,
  });
  if (result.error) {
    console.warn(`  npm audit could not run: ${result.error.message}`);
    return;
  }
  if (result.status !== 0) {
    console.warn('  npm audit reported advisories; the direct-dependency gate runs next.');
  }
}

function readPackageVersion(rootDir = process.cwd()) {
  const packageJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  return packageJson.version;
}

// A release may ship the starter pack, the contract fixtures, and the
// documented legacy sample. Any other tracked JSON that has pack shape is a
// tenant pack in public Git, which the public-source boundary forbids.
const ALLOWED_TRACKED_PACKS = new Set([
  'packs/starter/company-secrets.json',
  'packs/fixtures/legacy.json',
  'packs/fixtures/malformed.json',
  'packs/fixtures/over-limit.json',
  'packs/fixtures/tampered.json',
  'packs/fixtures/v2-signed.json',
  'packs/fixtures/v2-unsigned.json',
  'native-messaging-host/company-secrets.json',
]);

function looksLikeCompanyPack(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  if (!Array.isArray(value.rules)) return false;
  if (value.schemaVersion === 2) return true;
  // Legacy `{ rules: [...] }` files have no schemaVersion, so look at the rule
  // shape instead. An arbitrary JSON file with a `rules` array does not match.
  return value.rules.some(
    (rule) =>
      typeof rule === 'object' &&
      rule !== null &&
      typeof rule.pattern === 'string' &&
      typeof rule.entityType === 'string',
  );
}

function defaultTrackedFiles(rootDir) {
  return childProcess
    .execFileSync('git', ['ls-files'], { cwd: rootDir, encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.length > 0);
}

/**
 * Fail a release when a tenant pack (or legacy tenant rules file) is tracked.
 *
 * The check reads a pack by shape rather than by path, so a tenant pack moved
 * out of `packs/` or renamed still fails. Fixtures and the starter pack are
 * allowlisted; `malformed.json` is tracked but unparseable by design and is
 * skipped when it cannot be read as JSON.
 */
function assertNoTrackedTenantPacks(options = {}) {
  const rootDir = options.rootDir || process.cwd();
  const trackedFiles =
    typeof options.trackedFiles === 'function'
      ? options.trackedFiles()
      : (options.trackedFiles ?? defaultTrackedFiles(rootDir));
  const readFile =
    options.readFile || ((relative) => fs.readFileSync(path.join(rootDir, relative), 'utf8'));

  const offenders = [];
  for (const file of trackedFiles) {
    if (!file.endsWith('.json') || ALLOWED_TRACKED_PACKS.has(file)) continue;
    let value;
    try {
      value = JSON.parse(readFile(file));
    } catch {
      continue;
    }
    if (looksLikeCompanyPack(value)) offenders.push(file);
  }

  if (offenders.length > 0) {
    throw new Error(
      'Tenant pack files are tracked in Git (public boundary violation): ' +
        `${offenders.join(', ')}. Keep tenant packs in the managed deployment, not the repository.`,
    );
  }
}

/**
 * High or critical advisories a direct production dependency carries itself.
 *
 * npm audit marks a package high when any dependency in its tree is high, and
 * its `via` entries say which case applies: advisory objects mean the package
 * has an advisory of its own, while string entries only reference another
 * vulnerable package. A string-only entry (transformers inheriting from the
 * benchmark-only onnxruntime-node/sharp chain) is upstream debt, so it stays
 * with the informational run; an own advisory is a bump this project can make.
 */
function directProductionAdvisories(report, dependencies) {
  const direct = new Set(dependencies);
  const ownAdvisoryIsHigh = (entry) =>
    (entry.via ?? []).some(
      (via) => typeof via === 'object' && (via.severity === 'high' || via.severity === 'critical'),
    );

  return Object.entries(report.vulnerabilities ?? {})
    .filter(([name, entry]) => direct.has(name) && ownAdvisoryIsHigh(entry))
    .map(([name, entry]) => ({ name, severity: entry.severity }));
}

function runProductionAudit(rootDir) {
  return childProcess.spawnSync(npmCommand(), ['audit', '--omit=dev', '--json'], {
    cwd: rootDir,
    encoding: 'utf8',
    shell: false,
  });
}

function assertNoDirectProductionAdvisories(rootDir = process.cwd(), options = {}) {
  const audit = options.audit ?? (() => runProductionAudit(rootDir));
  const result = audit();

  if (result.error) {
    throw new Error(`npm audit --json could not run: ${result.error.message}`);
  }
  // npm exits 1 when it has findings, which is a valid report; any other
  // non-zero status means the audit itself failed (offline registry, broken
  // lockfile) and its silence must not be read as "no advisories".
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(
      `npm audit --json exited with ${result.status ?? 'no status'}: ` +
        `${(result.stderr || '').trim() || 'no stderr output'}. ` +
        'Fix the audit invocation before trusting this gate.',
    );
  }

  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(`npm audit --json did not print a JSON report: ${error.message}`);
  }

  const dependencies = Object.keys(
    JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).dependencies ?? {},
  );
  const advisories = directProductionAdvisories(report, dependencies);
  if (advisories.length > 0) {
    throw new Error(
      `High-severity advisories affect direct production dependencies: ` +
        `${advisories.map(({ name, severity }) => `${name} (${severity})`).join(', ')}. ` +
        'Bump the affected package in package.json; transitive advisories stay informational.',
    );
  }
}

// wasm-bridge.ts must bundle the generated wasm-bindgen glue; a leftover
// `crate/pkg/...` specifier in dist means the extension would try to import a
// path that never ships. Fail the build check instead of finding out at runtime.
function assertNoUnresolvedWasmGlueImports(rootDir = process.cwd()) {
  const distDir = path.join(rootDir, 'dist');
  if (!fs.existsSync(distDir)) {
    throw new Error('Extension build output dist/ is missing.');
  }

  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (
        entry.name.endsWith('.js') &&
        fs.readFileSync(fullPath, 'utf8').includes('crate/pkg/')
      ) {
        offenders.push(path.relative(rootDir, fullPath));
      }
    }
  };
  walk(distDir);

  if (offenders.length > 0) {
    throw new Error(
      `Built bundle(s) reference the unshipped "crate/pkg/" source path: ${offenders.join(', ')}. Bundle the wasm-bindgen glue instead of leaving an ignored import.`,
    );
  }
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = {
    command,
    version: DEFAULT_VERSION,
  };

  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--version') {
      const value = rest[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('--version requires a value.');
      }
      options.version = value;
      i += 1;
      continue;
    }
    throw new Error(`Unknown option: ${arg}`);
  }

  return options;
}

// onnxruntime-web's dist embeds its own onnxruntime-common. The webpack alias
// in resolve.alias points transformers' bare `onnxruntime-common` import at
// that same module, so the bundle must carry exactly one runtime env. A second
// copy means the alias stopped matching (a transformers or ORT change) and the
// extension would ship two Tensor/env implementations.
function assertSingleOnnxRuntimeCommon(rootDir = process.cwd()) {
  const bundlePath = path.join(rootDir, 'dist', 'offscreen', 'offscreen.js');
  if (!fs.existsSync(bundlePath)) {
    throw new Error('Extension build output dist/offscreen/offscreen.js is missing.');
  }
  const source = fs.readFileSync(bundlePath, 'utf8');
  const copies = source.match(/versions:\{common:/g)?.length ?? 0;
  if (copies !== 1) {
    throw new Error(
      `offscreen bundle contains ${copies} ONNX Runtime env copies; expected exactly one. ` +
        'Check the onnxruntime-common alias in webpack.config.js.',
    );
  }
}

// The alias only keeps the bundle on one runtime while its target still
// provides the names transformers imports through the bare package. The copy
// count catches a second env; this catches a target that dropped a name, which
// would otherwise surface as `undefined` inside inference at runtime.
function assertOnnxAliasExports(rootDir = process.cwd(), alias = ONNX_COMMON_ALIAS) {
  let runtime;
  try {
    runtime = require(require.resolve(alias, { paths: [rootDir] }));
  } catch (error) {
    throw new Error(
      `onnxruntime-common is aliased to ${alias}, but that module could not be loaded: ${error.message}`,
    );
  }

  const missing = ONNX_ALIAS_REQUIRED_EXPORTS.filter((name) => runtime[name] === undefined);
  if (missing.length > 0) {
    throw new Error(
      `${alias} (the onnxruntime-common alias target) no longer exports ${missing.join(', ')}; ` +
        'transformers imports these names, so the alias must point at a module that provides them.',
    );
  }
}

// transformers declares the exact onnxruntime-web build its wasm/WebGPU glue
// targets, but npm applies this project's direct dependency and override to that
// transitive edge without checking the two agree. A transformers-only bump would
// keep an older ORT build installed and surface only when the glue runs, so the
// pair is asserted here instead of being left to the upgrade checklist.
function assertOrtVersionLockstep(rootDir = process.cwd()) {
  const lockPath = path.join(rootDir, 'package-lock.json');
  const transformersManifestPath = path.join(
    rootDir,
    'node_modules',
    '@huggingface',
    'transformers',
    'package.json',
  );
  if (!fs.existsSync(lockPath) || !fs.existsSync(transformersManifestPath)) {
    throw new Error(
      'Cannot check the onnxruntime-web lockstep: package-lock.json or the installed ' +
        '@huggingface/transformers manifest is missing. Run npm ci first.',
    );
  }

  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  const installed = lock.packages?.['node_modules/onnxruntime-web']?.version;
  const transformers = JSON.parse(fs.readFileSync(transformersManifestPath, 'utf8'));
  const declared = transformers.dependencies?.['onnxruntime-web'];

  if (!declared) {
    throw new Error(
      '@huggingface/transformers no longer declares onnxruntime-web; revisit the direct pin ' +
        'and override in package.json, then update this check.',
    );
  }

  const exactDeclared = declared.replace(/^=/, '');
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(exactDeclared)) {
    throw new Error(
      `@huggingface/transformers declares onnxruntime-web as "${declared}", not an exact build. ` +
        'The lockstep check only understands exact pins; re-assert the pair and update this check.',
    );
  }

  if (installed !== exactDeclared) {
    throw new Error(
      `onnxruntime-web ${installed ?? '(not installed)'} is installed, but ` +
        `@huggingface/transformers ${transformers.version} declares ${declared}. ` +
        'Bump package.json dependencies and overrides together, then reinstall.',
    );
  }
}

function runCiValidation(options = {}) {
  const version = options.version || readPackageVersion();
  reportProductionAdvisories();
  assertNoDirectProductionAdvisories();
  runNpm('WASM build', ['run', 'build:wasm']);
  runNpm('Lint', ['run', 'lint']);
  runNpm('Format check', ['run', 'fmt:check']);
  // Random order turns a leaked mock or shared fixture into a failure instead
  // of hiding behind declaration order. Jest prints the seed for reproduction.
  runNpm('Unit tests with coverage ratchet', ['test', '--', '--coverage', '--randomize']);
  runNpm('Coverage denominator check', ['run', 'check:coverage-denominator']);
  runNpm('Svelte component tests', ['run', 'test:components']);
  runNpm('Svelte render reachability gate', ['run', 'check:svelte-tests']);
  // Jest transpiles without type-checking, so this is the only gate that catches
  // a test that no longer matches the contract it exercises.
  runNpm('TypeScript type check', ['run', 'check:types']);
  runNpm('Svelte and TypeScript component checks', ['run', 'check:svelte']);
  // Playwright transpiles its specs without type-checking them, so this is the
  // only gate that catches a broken live-e2e harness before it runs.
  runNpm('Live E2E type check', ['run', 'check:live-e2e']);
  runNpm('Version alignment', ['run', 'version:check', '--', version]);
  runNpm('Chrome permission audit', ['run', 'check:permissions']);
  runNpm('Privacy boundary check', ['run', 'check:privacy-boundary']);
  runNpm('Rust tests', ['run', 'test:rust']);
  runNpm('Company Secrets pack contract', ['run', 'check:company-packs']);
  runNpm('Model-free extension build', ['run', 'build:ext']);
  assertNoUnresolvedWasmGlueImports();
  assertSingleOnnxRuntimeCommon();
  assertOnnxAliasExports();
  assertOrtVersionLockstep();
}

function runReleaseStrictValidation(options = {}) {
  const version = options.version || readPackageVersion();
  // The site-DOM suite pins the adapter contract; only a recent capture from a
  // real page makes it evidence that vendor markup has not moved. A release
  // must not ship claiming rot protection it does not have.
  runNpm('Site DOM fixture freshness', ['run', 'check:site-fixtures']);
  runNpm('Version alignment', ['run', 'version:check', '--', version]);
  runNpm('Chrome permission audit', ['run', 'check:permissions']);
  runNpm('Privacy boundary check', ['run', 'check:privacy-boundary']);
  runNpm('Lint', ['run', 'lint']);
  runNpm('Format check', ['run', 'fmt:check']);
  runNpm('Unit tests with coverage ratchet', ['test', '--', '--coverage', '--randomize']);
  runNpm('Coverage denominator check', ['run', 'check:coverage-denominator']);
  runNpm('Svelte component tests', ['run', 'test:components']);
  runNpm('Svelte render reachability gate', ['run', 'check:svelte-tests']);
  runNpm('TypeScript type check', ['run', 'check:types']);
  runNpm('Svelte and TypeScript component checks', ['run', 'check:svelte']);
  runNpm('Live E2E type check', ['run', 'check:live-e2e']);
  runNpm('Rust tests', ['run', 'test:rust']);
  runNpm('Company Secrets pack contract', ['run', 'check:company-packs']);
  assertNoTrackedTenantPacks();
  runNpm('WASM release build', ['run', 'build:wasm']);
  runNpm('Extension build with required BardsAI assets', ['run', 'build:ext'], {
    env: { NER_MODEL_ASSETS_REQUIRED: '1' },
  });
  assertNoUnresolvedWasmGlueImports();
  assertSingleOnnxRuntimeCommon();
  assertOnnxAliasExports();
  assertOrtVersionLockstep();
}

function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);

  if (options.command === 'ci') {
    runCiValidation(options);
    return;
  }

  if (options.command === 'release-strict') {
    runReleaseStrictValidation(options);
    return;
  }

  throw new Error('Usage: node scripts/checks/validate.js <ci|release-strict> [--version x.y.z]');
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
  assertNoDirectProductionAdvisories,
  assertNoTrackedTenantPacks,
  assertNoUnresolvedWasmGlueImports,
  assertOnnxAliasExports,
  assertOrtVersionLockstep,
  assertSingleOnnxRuntimeCommon,
  directProductionAdvisories,
  parseArgs,
  readPackageVersion,
  reportProductionAdvisories,
  runCiValidation,
  runReleaseStrictValidation,
};
