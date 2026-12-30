const fs = require('fs');
const os = require('os');
const path = require('path');

const { checkVersion, checkVersionSources, setVersion } = require('../../scripts/version');

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function writeFixtureProject(root, version = '0.2.0') {
  writeJson(path.join(root, 'package.json'), {
    name: 'privacy-guardrail',
    version,
  });
  writeJson(path.join(root, 'package-lock.json'), {
    name: 'privacy-guardrail',
    version,
    packages: {
      '': {
        name: 'privacy-guardrail',
        version,
      },
    },
  });
  writeJson(path.join(root, 'manifest.json'), {
    manifest_version: 3,
    version,
  });
  fs.writeFileSync(path.join(root, 'CHANGELOG.md'), `# Changelog\n\n## [${version}] - Public Beta\n`);
}

describe('release version tooling', () => {
  let tempRoot;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-version-'));
    writeFixtureProject(tempRoot);
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  function writeVersionSources(root, { banner = '0.2.0', manifest = '0.2.0' } = {}) {
    writeJson(path.join(root, 'manifest.json'), { manifest_version: 3, version: manifest });
    writeJson(path.join(root, 'mcp-server', 'package.json'), { name: 'mcp', version: '0.1.0' });
    fs.mkdirSync(path.join(root, 'mcp-server', 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'mcp-server', 'src', 'server.ts'),
      `const SERVER_VERSION = '${banner}';\n`,
    );
    writeJson(path.join(root, 'vs-plugin', 'package.json'), { name: 'vs', version: '0.1.0' });
    fs.mkdirSync(path.join(root, 'gateway-service', 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'gateway-service', 'src', 'server.ts'),
      `const VERSION = '0.1.0-spike';\n`,
    );
    fs.mkdirSync(path.join(root, 'gateway-service', 'helm'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'gateway-service', 'helm', 'Chart.yaml'),
      'apiVersion: v2\nversion: 0.1.0\nappVersion: "0.6.0"\n',
    );
    writeJson(path.join(root, 'console-web', 'package.json'), { name: 'console', version: '0.0.0' });
  }

  test('sets package, lockfile, and manifest versions together', () => {
    setVersion('0.3.0', tempRoot);

    expect(JSON.parse(fs.readFileSync(path.join(tempRoot, 'package.json'), 'utf8')).version).toBe('0.3.0');
    const packageLock = JSON.parse(fs.readFileSync(path.join(tempRoot, 'package-lock.json'), 'utf8'));
    expect(packageLock.version).toBe('0.3.0');
    expect(packageLock.packages[''].version).toBe('0.3.0');
    expect(JSON.parse(fs.readFileSync(path.join(tempRoot, 'manifest.json'), 'utf8')).version).toBe('0.3.0');
  });

  test('reports ADR 0024 sources and keeps owner-documented drift non-fatal', () => {
    writeVersionSources(tempRoot);
    const result = checkVersionSources({ rootDir: tempRoot });

    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: 'package.json:3', version: '0.2.0', status: 'ok (source)' }),
      expect.objectContaining({ source: 'manifest.json:3', version: '0.2.0', status: 'ok' }),
      expect.objectContaining({ source: 'mcp-server/src/server.ts:1', version: '0.2.0', status: 'ok' }),
      expect.objectContaining({ source: 'mcp-server/package.json:3', version: '0.1.0', status: 'ok (package-local)' }),
      expect.objectContaining({ source: 'gateway-service/src/server.ts:1', version: '0.1.0-spike', status: 'drift(owner-documented)' }),
      expect.objectContaining({ source: 'gateway-service/helm/Chart.yaml:3', version: '0.6.0', status: 'drift(owner-documented)' }),
      expect.objectContaining({ source: 'console-web/package.json:3', version: '0.0.0', status: 'ok (package-local)' }),
    ]));
    expect(result.notes).toEqual(expect.arrayContaining([
      expect.stringContaining('owner-documented drift: gateway 0.1.0-spike vs Chart appVersion 0.6.0'),
    ]));
  });

  test('fails the inventory on MCP banner or manifest drift from the family version', () => {
    writeVersionSources(tempRoot, { banner: '0.1.0', manifest: '0.1.3' });
    const result = checkVersionSources({ rootDir: tempRoot });

    expect(result.errors).toEqual(expect.arrayContaining([
      'manifest.json version 0.1.3 differs from family 0.2.0',
      'mcp-server/src/server.ts SERVER_VERSION 0.1.0 differs from family 0.2.0',
    ]));
    expect(result.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: 'manifest.json:3', status: 'drift(unexpected)' }),
      expect.objectContaining({ source: 'mcp-server/src/server.ts:1', status: 'drift(unexpected)' }),
    ]));
  });

  test('passes when public release metadata is aligned', () => {
    const result = checkVersion({ rootDir: tempRoot, expectedVersion: '0.2.0' });

    expect(result.errors).toEqual([]);
    expect(result.expectedTag).toBe('v0.2.0');
  });

  test('fails with actionable errors for stale metadata', () => {
    writeJson(path.join(tempRoot, 'manifest.json'), {
      manifest_version: 3,
      version: '0.1.3',
    });
    fs.writeFileSync(path.join(tempRoot, 'CHANGELOG.md'), '# Changelog\n');

    const result = checkVersion({ rootDir: tempRoot, expectedVersion: '0.2.0' });

    expect(result.errors).toEqual(
      expect.arrayContaining([
        'manifest.json version must be 0.2.0; found 0.1.3.',
        'CHANGELOG.md must contain a release heading for [0.2.0].',
      ])
    );
  });

  test('accepts public and enterprise release archive names for the current version', () => {
    fs.mkdirSync(path.join(tempRoot, 'release'));
    for (const fileName of [
      'privacy-guardrail-0.2.0.zip',
      'privacy-guardrail-0.2.0.sha256',
      'privacy-guardrail-0.2.0-cws.zip',
      'privacy-guardrail-0.2.0-cws.sha256',
      'ai-browser-protect-enterprise-0.2.0.zip',
      'ai-browser-protect-enterprise-0.2.0.sha256',
      'ai-browser-protect-enterprise-0.2.0-cws.zip',
      'ai-browser-protect-enterprise-0.2.0-cws.sha256',
    ]) {
      fs.writeFileSync(path.join(tempRoot, 'release', fileName), 'fixture');
    }

    const result = checkVersion({ rootDir: tempRoot, expectedVersion: '0.2.0' });

    expect(result.errors).toEqual([]);
  });

  test('checks release archive and checksum names when present', () => {
    fs.mkdirSync(path.join(tempRoot, 'release'));
    fs.writeFileSync(path.join(tempRoot, 'release', 'privacy-guardrail-0.1.0.zip'), 'zip');
    fs.writeFileSync(path.join(tempRoot, 'release', 'ai-browser-protect-enterprise-0.1.0.sha256'), 'checksum');
    fs.writeFileSync(path.join(tempRoot, 'release', 'privacy-guardrail-latest.sha256'), 'checksum');

    const result = checkVersion({ rootDir: tempRoot, expectedVersion: '0.2.0' });

    expect(result.errors).toEqual(
      expect.arrayContaining([
        'release/ai-browser-protect-enterprise-0.1.0.sha256 carries version 0.1.0; expected 0.2.0.',
        'release/privacy-guardrail-0.1.0.zip carries version 0.1.0; expected 0.2.0.',
        'release/privacy-guardrail-latest.sha256 must be named privacy-guardrail-0.2.0.zip or .sha256, ai-browser-protect-enterprise-0.2.0.zip or .sha256, or the same with a -cws suffix.',
      ])
    );
  });

  test('rejects dev-suffixed public and enterprise release files', () => {
    fs.mkdirSync(path.join(tempRoot, 'release'));
    fs.writeFileSync(path.join(tempRoot, 'release', 'privacy-guardrail-0.2.0-dev.zip'), 'zip');
    fs.writeFileSync(path.join(tempRoot, 'release', 'ai-browser-protect-enterprise-0.2.0-dev.sha256'), 'checksum');

    const result = checkVersion({ rootDir: tempRoot, expectedVersion: '0.2.0' });

    expect(result.errors).toEqual(
      expect.arrayContaining([
        'release/ai-browser-protect-enterprise-0.2.0-dev.sha256 must be named privacy-guardrail-0.2.0.zip or .sha256, ai-browser-protect-enterprise-0.2.0.zip or .sha256, or the same with a -cws suffix.',
        'release/privacy-guardrail-0.2.0-dev.zip must be named privacy-guardrail-0.2.0.zip or .sha256, ai-browser-protect-enterprise-0.2.0.zip or .sha256, or the same with a -cws suffix.',
      ])
    );
  });

  test('can require the expected Git tag during final release checks', () => {
    const result = checkVersion({ rootDir: tempRoot, expectedVersion: '0.2.0', requireTag: true });

    expect(result.errors).toEqual(['Expected Git tag v0.2.0 does not exist.']);
  });
});
