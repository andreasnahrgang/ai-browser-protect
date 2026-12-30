const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  DEFAULT_EXTENSION_ID,
  REQUIRED_HOST_FILES,
  buildOfflineBundle,
  parseArgs,
  sha256File,
} = require('../../scripts/package-offline-bundle');

function writeFixtures() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-offline-bundle-'));
  const nmhDir = path.join(root, 'staging');
  fs.mkdirSync(nmhDir, { recursive: true });

  for (const file of REQUIRED_HOST_FILES) {
    fs.writeFileSync(path.join(nmhDir, file), `fixture:${file}`);
  }
  fs.writeFileSync(path.join(nmhDir, 'company-secrets.json'), JSON.stringify({
    packId: 'tenant-pack-v1',
    keyId: 'aabbccddeeff00112233',
    rules: [],
  }));
  fs.writeFileSync(path.join(nmhDir, 'company-secrets.json.sig'), 'PG-SIG-1 aabbccddeeff00112233 Zml4dHVyZQ==');
  fs.mkdirSync(path.join(nmhDir, 'trusted-keys'), { recursive: true });
  fs.writeFileSync(path.join(nmhDir, 'trusted-keys', 'aabbccddeeff00112233.pub'), 'public-key-fixture');

  const extensionZip = path.join(root, 'ai-browser-protect-build-test.zip');
  fs.writeFileSync(extensionZip, 'extension-zip-fixture-with-model-assets');

  const mdmDir = path.join(root, 'mdm');
  fs.mkdirSync(mdmDir, { recursive: true });
  fs.writeFileSync(path.join(mdmDir, 'Get-PrivacyGuardrailStatus.ps1'), '# fleet reader fixture');

  return { root, nmhDir, extensionZip, mdmDir };
}

function buildOptions(fixtures) {
  return {
    out: fixtures.root,
    nmhDir: fixtures.nmhDir,
    extensionZip: fixtures.extensionZip,
    version: '1.0.1',
    extensionId: DEFAULT_EXTENSION_ID,
    mdmDir: fixtures.mdmDir,
  };
}

describe('offline installation bundle', () => {
  test('assembles host, pack, extension, checksums, and readme', () => {
    const fixtures = writeFixtures();
    const result = buildOfflineBundle(buildOptions(fixtures));
    const bundleDir = result.bundleDir;

    for (const file of REQUIRED_HOST_FILES) {
      expect(fs.existsSync(path.join(bundleDir, 'host', file))).toBe(true);
    }
    expect(fs.existsSync(path.join(bundleDir, 'host', 'trusted-keys', 'aabbccddeeff00112233.pub'))).toBe(true);
    expect(fs.existsSync(path.join(bundleDir, 'host', 'mdm', 'Get-PrivacyGuardrailStatus.ps1'))).toBe(true);
    expect(fs.existsSync(path.join(bundleDir, 'extension', 'ai-browser-protect-build-test.zip'))).toBe(true);
    expect(fs.existsSync(path.join(bundleDir, 'README-offline-install.md'))).toBe(true);
    expect(result.packId).toBe('tenant-pack-v1');

    const readme = fs.readFileSync(path.join(bundleDir, 'README-offline-install.md'), 'utf8');
    expect(readme).toContain(DEFAULT_EXTENSION_ID);
    expect(readme).toContain('ExtensionInstallForcelist');
    expect(readme).toContain('install-pack.ps1');
    expect(readme).toContain('-CwsExtensionId');
    expect(readme).toContain('PG_CWS_EXTENSION_ID');
    expect(readme).toContain('tenant-pack-v1');
  });

  test('SHA256SUMS covers every file, is valid, and excludes itself', () => {
    const fixtures = writeFixtures();
    const { bundleDir } = buildOfflineBundle(buildOptions(fixtures));
    const sumsPath = path.join(bundleDir, 'SHA256SUMS');
    const lines = fs.readFileSync(sumsPath, 'utf8').trim().split('\n');

    const listed = new Set();
    for (const line of lines) {
      expect(line).toMatch(/^[0-9a-f]{64}  .+$/);
      const [, rel] = line.split('  ');
      expect(rel).not.toBe('SHA256SUMS');
      listed.add(rel);
    }

    const walk = (dir, rel = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      return entry.isDirectory() ? walk(path.join(dir, entry.name), child) : [child];
    });
    const onDisk = new Set(walk(bundleDir));
    expect(listed).toEqual(new Set([...onDisk].filter((f) => f !== 'SHA256SUMS')));

    // One recomputed checksum proves the manifest is content-true, which is
    // how the bundle establishes model integrity through the extension ZIP.
    const extensionRel = lines.map((l) => l.split('  ')[1]).find((rel) => rel.startsWith('extension/'));
    const [extensionSum] = lines.find((l) => l.endsWith(extensionRel)).split('  ');
    expect(extensionSum).toBe(sha256File(path.join(bundleDir, extensionRel)));
  });

  test('fails closed without a signature', () => {
    const fixtures = writeFixtures();
    fs.rmSync(path.join(fixtures.nmhDir, 'company-secrets.json.sig'));
    expect(() => buildOfflineBundle(buildOptions(fixtures))).toThrow(/BUNDLE_SIGNATURE_MISSING/);
  });

  test('fails closed when the pack keyId has no staged trusted key', () => {
    const fixtures = writeFixtures();
    fs.rmSync(path.join(fixtures.nmhDir, 'trusted-keys', 'aabbccddeeff00112233.pub'));
    expect(() => buildOfflineBundle(buildOptions(fixtures))).toThrow(/BUNDLE_KEY_MISSING/);
  });

  test('fails closed on a non-v2 pack', () => {
    const fixtures = writeFixtures();
    fs.writeFileSync(path.join(fixtures.nmhDir, 'company-secrets.json'), JSON.stringify({ rules: [] }));
    expect(() => buildOfflineBundle(buildOptions(fixtures))).toThrow(/BUNDLE_PACK_SCHEMA/);
  });

  test('fails closed when a required host file is missing', () => {
    const fixtures = writeFixtures();
    fs.rmSync(path.join(fixtures.nmhDir, 'install-pack.ps1'));
    expect(() => buildOfflineBundle(buildOptions(fixtures))).toThrow(/BUNDLE_HOST_FILE_MISSING/);
  });

  test('fails closed without the extension zip', () => {
    const fixtures = writeFixtures();
    fs.rmSync(fixtures.extensionZip);
    expect(() => buildOfflineBundle(buildOptions(fixtures))).toThrow(/BUNDLE_EXTENSION_ZIP_MISSING/);
  });

  test('parseArgs requires out, nmh dir, and extension zip', () => {
    expect(() => parseArgs([])).toThrow(/--out is required/);
    expect(() => parseArgs(['--out', 'o'])).toThrow(/--nmh-dir is required/);
    expect(() => parseArgs(['--out', 'o', '--nmh-dir', 'n'])).toThrow(/--extension-zip is required/);
    const options = parseArgs(['--out', 'o', '--nmh-dir', 'n', '--extension-zip', 'z', '--version', '2.0.0']);
    expect(options.version).toBe('2.0.0');
    expect(options.extensionId).toBe(DEFAULT_EXTENSION_ID);
  });

  test('defaults to the Enterprise extension id and accepts --extension-id override', () => {
    expect(DEFAULT_EXTENSION_ID).toBe('kbjpjdaankeccmhcpkcleimcmhlahhlk');
    const options = parseArgs([
      '--out', 'o',
      '--nmh-dir', 'n',
      '--extension-zip', 'z',
      '--extension-id', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    ]);
    expect(options.extensionId).toBe('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  });
});
