const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  assertNoDirectProductionAdvisories,
  assertNoTrackedTenantPacks,
  assertNoUnresolvedWasmGlueImports,
  assertOnnxAliasExports,
  assertOrtVersionLockstep,
  assertSingleOnnxRuntimeCommon,
  directProductionAdvisories,
} = require('../../scripts/checks/validate');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function writeFakeRuntime(rootDir, exportsSource) {
  const packageDir = path.join(rootDir, 'node_modules', 'fake-runtime');
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, 'package.json'),
    JSON.stringify({ name: 'fake-runtime', version: '1.0.0', main: 'index.js' }),
  );
  fs.writeFileSync(path.join(packageDir, 'index.js'), exportsSource);
}

describe('extension build validation', () => {
  let tempRoot;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-validate-'));
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  test('fails when the build output is missing', () => {
    expect(() => assertNoUnresolvedWasmGlueImports(tempRoot)).toThrow(/dist\/ is missing/);
  });

  test('accepts a bundle that contains the wasm glue inline', () => {
    const dist = path.join(tempRoot, 'dist');
    fs.mkdirSync(path.join(dist, 'offscreen'), { recursive: true });
    fs.writeFileSync(
      path.join(dist, 'offscreen', 'offscreen.js'),
      'self.webpackChunk=function(){return "privacy_guardrail_wasm_bg.wasm"}',
    );

    expect(() => assertNoUnresolvedWasmGlueImports(tempRoot)).not.toThrow();
  });

  test('rejects a bundle that still imports the unshipped crate/pkg source path', () => {
    const dist = path.join(tempRoot, 'dist');
    fs.mkdirSync(path.join(dist, 'offscreen'), { recursive: true });
    fs.writeFileSync(
      path.join(dist, 'offscreen', 'offscreen.js'),
      'import("../../crate/pkg/privacy_guardrail_wasm.js")',
    );

    expect(() => assertNoUnresolvedWasmGlueImports(tempRoot)).toThrow(
      /offscreen[\\/]offscreen\.js/,
    );
  });

  test('accepts one ONNX Runtime env copy in the offscreen bundle', () => {
    const dist = path.join(tempRoot, 'dist');
    fs.mkdirSync(path.join(dist, 'offscreen'), { recursive: true });
    fs.writeFileSync(
      path.join(dist, 'offscreen', 'offscreen.js'),
      'var p={versions:{common:"1.24.0-dev"},wasm:{}};',
    );

    expect(() => assertSingleOnnxRuntimeCommon(tempRoot)).not.toThrow();
  });

  test('rejects a bundle with a second ONNX Runtime env copy', () => {
    const dist = path.join(tempRoot, 'dist');
    fs.mkdirSync(path.join(dist, 'offscreen'), { recursive: true });
    fs.writeFileSync(
      path.join(dist, 'offscreen', 'offscreen.js'),
      'var a={versions:{common:"1.24.0-dev"}},b={versions:{common:"1.24.3"}};',
    );

    expect(() => assertSingleOnnxRuntimeCommon(tempRoot)).toThrow(/2 ONNX Runtime env copies/);
  });

  test('accepts the alias target the build actually resolves', () => {
    expect(() => assertOnnxAliasExports(REPO_ROOT)).not.toThrow();
  });

  test('rejects an alias target that dropped a name transformers imports', () => {
    writeFakeRuntime(tempRoot, 'module.exports = { env: {}, Tensor: function Tensor() {} };');

    expect(() => assertOnnxAliasExports(tempRoot, 'fake-runtime')).toThrow(
      /no longer exports InferenceSession/,
    );
  });

  test('rejects an alias target that cannot be resolved', () => {
    expect(() => assertOnnxAliasExports(tempRoot, 'missing-runtime')).toThrow(
      /could not be loaded/,
    );
  });
});

describe('onnxruntime-web lockstep', () => {
  let tempRoot;

  function writeLockstepFixture(installed, declared) {
    fs.writeFileSync(
      path.join(tempRoot, 'package-lock.json'),
      JSON.stringify({
        packages: { 'node_modules/onnxruntime-web': { version: installed } },
      }),
    );
    const transformersDir = path.join(tempRoot, 'node_modules', '@huggingface', 'transformers');
    fs.mkdirSync(transformersDir, { recursive: true });
    fs.writeFileSync(
      path.join(transformersDir, 'package.json'),
      JSON.stringify({
        name: '@huggingface/transformers',
        version: '4.2.0',
        dependencies: { 'onnxruntime-web': declared },
      }),
    );
  }

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-ort-lockstep-'));
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  test('accepts the pair the repository actually installs', () => {
    expect(() => assertOrtVersionLockstep(REPO_ROOT)).not.toThrow();
  });

  test('accepts an installed ORT build matching the transformers declaration', () => {
    writeLockstepFixture('1.26.0-dev.20260416-b7804b056c', '1.26.0-dev.20260416-b7804b056c');

    expect(() => assertOrtVersionLockstep(tempRoot)).not.toThrow();
  });

  test('rejects an installed ORT build older than the transformers declaration', () => {
    writeLockstepFixture('1.24.0', '1.26.0-dev.20260416-b7804b056c');

    expect(() => assertOrtVersionLockstep(tempRoot)).toThrow(/Bump package.json/);
  });

  test('rejects a range declaration the lockstep cannot verify', () => {
    writeLockstepFixture('1.26.0', '^1.26.0');

    expect(() => assertOrtVersionLockstep(tempRoot)).toThrow(/not an exact build/);
  });

  test('rejects a transformers manifest missing the ORT declaration', () => {
    fs.writeFileSync(path.join(tempRoot, 'package-lock.json'), JSON.stringify({ packages: {} }));
    const transformersDir = path.join(tempRoot, 'node_modules', '@huggingface', 'transformers');
    fs.mkdirSync(transformersDir, { recursive: true });
    fs.writeFileSync(
      path.join(transformersDir, 'package.json'),
      JSON.stringify({ name: '@huggingface/transformers', version: '4.2.0', dependencies: {} }),
    );

    expect(() => assertOrtVersionLockstep(tempRoot)).toThrow(/no longer declares onnxruntime-web/);
  });

  test('rejects a missing install instead of skipping the check', () => {
    expect(() => assertOrtVersionLockstep(tempRoot)).toThrow(/Run npm ci first/);
  });
});

describe('direct production advisory gate', () => {
  let tempRoot;

  function writeManifest(dependencies) {
    fs.writeFileSync(
      path.join(tempRoot, 'package.json'),
      JSON.stringify({ name: 'fixture', version: '1.0.0', dependencies }),
    );
  }

  const auditReturning = (status, report) => () => ({
    status,
    stdout: typeof report === 'string' ? report : JSON.stringify(report),
    stderr: '',
  });

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-validate-advisories-'));
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  const advisory = (severity) => ({ source: 1, name: 'fixture-advisory', title: 'x', severity });

  test('reports only direct dependencies carrying their own high advisory', () => {
    const report = {
      vulnerabilities: {
        shipped: { severity: 'critical', via: [advisory('critical')] },
        alsoShipped: { severity: 'high', via: [advisory('high')] },
        quiet: { severity: 'moderate', via: [advisory('moderate')] },
        inheritsOnly: { severity: 'high', via: ['transitive-dep'] },
        transitive: { severity: 'high', via: [advisory('high')] },
      },
    };

    expect(
      directProductionAdvisories(report, ['shipped', 'alsoShipped', 'quiet', 'inheritsOnly']),
    ).toEqual([
      { name: 'shipped', severity: 'critical' },
      { name: 'alsoShipped', severity: 'high' },
    ]);
  });

  test('treats a missing vulnerability table as no advisories', () => {
    expect(directProductionAdvisories({}, ['shipped'])).toEqual([]);
  });

  test('fails when a high advisory affects a direct production dependency', () => {
    writeManifest({ 'direct-dep': '1.0.0' });

    expect(() =>
      assertNoDirectProductionAdvisories(tempRoot, {
        audit: auditReturning(1, {
          vulnerabilities: { 'direct-dep': { severity: 'high', via: [advisory('high')] } },
        }),
      }),
    ).toThrow(/direct-dep \(high\)/);
  });

  test('ignores a direct dependency whose severity is inherited from a transitive package', () => {
    writeManifest({ '@huggingface/transformers': '4.2.0' });

    expect(() =>
      assertNoDirectProductionAdvisories(tempRoot, {
        audit: auditReturning(1, {
          vulnerabilities: {
            '@huggingface/transformers': {
              severity: 'high',
              via: ['onnxruntime-node', 'sharp'],
            },
            'onnxruntime-node': { severity: 'high', via: ['adm-zip'] },
            sharp: { severity: 'high', via: [advisory('high')] },
          },
        }),
      }),
    ).not.toThrow();
  });

  test('ignores high advisories in transitive and dev-only packages', () => {
    writeManifest({ 'direct-dep': '1.0.0' });

    expect(() =>
      assertNoDirectProductionAdvisories(tempRoot, {
        audit: auditReturning(1, {
          vulnerabilities: {
            'transitive-dep': { severity: 'high', via: [advisory('high')] },
            'benchmark-only': { severity: 'critical', via: [advisory('critical')] },
          },
        }),
      }),
    ).not.toThrow();
  });

  test('passes a clean report', () => {
    writeManifest({ 'direct-dep': '1.0.0' });

    expect(() =>
      assertNoDirectProductionAdvisories(tempRoot, {
        audit: auditReturning(0, { vulnerabilities: {} }),
      }),
    ).not.toThrow();
  });

  test('rejects a non-JSON audit report instead of assuming it is clean', () => {
    writeManifest({ 'direct-dep': '1.0.0' });

    expect(() =>
      assertNoDirectProductionAdvisories(tempRoot, {
        audit: auditReturning(1, 'npm ERR! network failure'),
      }),
    ).toThrow(/did not print a JSON report/);
  });

  test('rejects an audit that failed to run', () => {
    writeManifest({ 'direct-dep': '1.0.0' });

    expect(() =>
      assertNoDirectProductionAdvisories(tempRoot, {
        audit: auditReturning(2, { error: { code: 'EAI_AGAIN' } }),
      }),
    ).toThrow(/exited with 2/);
  });

  test('surfaces a spawn failure', () => {
    writeManifest({ 'direct-dep': '1.0.0' });

    expect(() =>
      assertNoDirectProductionAdvisories(tempRoot, {
        audit: () => ({ error: new Error('npm not found') }),
      }),
    ).toThrow(/npm audit --json could not run: npm not found/);
  });
});

describe('release-strict tracked pack boundary', () => {
  const pack = (overrides = {}) => ({
    schemaVersion: 2,
    packId: 'acme-internal',
    packVersion: '1.2.3',
    publisher: 'Acme',
    createdAt: '2026-11-24T00:00:00Z',
    minExtensionVersion: '0.6.0',
    keyId: 'acme-key',
    rules: [{ id: 'project', pattern: 'ACME-[0-9]+', entityType: 'PROJECT_CODE' }],
    ...overrides,
  });

  test('accepts the starter pack, fixtures, and the documented legacy sample', () => {
    expect(() =>
      assertNoTrackedTenantPacks({
        rootDir: REPO_ROOT,
        trackedFiles: () => [
          'packs/starter/company-secrets.json',
          'packs/fixtures/v2-signed.json',
          'native-messaging-host/company-secrets.json',
        ],
        readFile: () => JSON.stringify(pack()),
      }),
    ).not.toThrow();
  });

  test('rejects a tenant pack outside the allowlist even when renamed', () => {
    expect(() =>
      assertNoTrackedTenantPacks({
        rootDir: REPO_ROOT,
        trackedFiles: () => ['docs/example-rules.json', 'packs/tenants/acme/company-secrets.json'],
        readFile: () => JSON.stringify(pack()),
      }),
    ).toThrow(/Tenant pack files are tracked in Git.*docs\/example-rules\.json/s);
  });

  test('rejects a legacy tenant rules file with no schemaVersion', () => {
    expect(() =>
      assertNoTrackedTenantPacks({
        rootDir: REPO_ROOT,
        trackedFiles: () => ['tenant/company-secrets.json'],
        readFile: () =>
          JSON.stringify({
            rules: [{ id: 'ticket', pattern: 'INC-[0-9]+', entityType: 'TICKET_ID' }],
          }),
      }),
    ).toThrow(/tenant\/company-secrets\.json/);
  });

  test('ignores unrelated JSON, non-JSON files, and unparseable tracked files', () => {
    expect(() =>
      assertNoTrackedTenantPacks({
        rootDir: REPO_ROOT,
        trackedFiles: () => ['package.json', 'README.md', 'packs/fixtures/malformed.json'],
        readFile: (file) => {
          if (file === 'packs/fixtures/malformed.json') return '{';
          return JSON.stringify({ name: 'privacy-guardrail', version: '0.6.0' });
        },
      }),
    ).not.toThrow();
  });
});
