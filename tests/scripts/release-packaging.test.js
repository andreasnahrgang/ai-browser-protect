const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');

const {
  createReleasePackage,
  isForbiddenPackageEntry,
  listPackageEntries,
  parseArgs,
  pgscanArtifactName,
  REQUIRED_PACKAGE_FILES,
  sha256File,
} = require('../../scripts/package-release');
const {
  ACTIVE_PREPARED_MODEL_SOURCE_DIR,
  ONNX_RUNTIME_ASSETS,
  REQUIRED_MODEL_ASSETS,
} = require('../../scripts/extension-packaging');
const {
  EXPECTED_ENTERPRISE_EXTENSION_ID,
  extensionIdFromKey,
} = require('../../scripts/extension-id');

const ENTERPRISE_MANIFEST_KEY = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../..', 'manifest.enterprise.json'), 'utf8')
).key;

function writeFile(filePath, contents = 'fixture') {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

function writeReleaseMetadata(root, version = '0.2.0') {
  writeFile(path.join(root, 'package.json'), `${JSON.stringify({ name: 'privacy-guardrail', version }, null, 2)}\n`);
  writeFile(
    path.join(root, 'package-lock.json'),
    `${JSON.stringify({ name: 'privacy-guardrail', version, packages: { '': { version } } }, null, 2)}\n`
  );
  writeFile(path.join(root, 'manifest.json'), `${JSON.stringify({ manifest_version: 3, version }, null, 2)}\n`);
  writeFile(path.join(root, 'CHANGELOG.md'), `# Changelog\n\n## [${version}]\n\n- Beta release.\n`);
}

function writePreparedAssets(root) {
  const modelRoot = path.join(root, ACTIVE_PREPARED_MODEL_SOURCE_DIR);
  for (const asset of REQUIRED_MODEL_ASSETS) {
    writeFile(path.join(modelRoot, asset), 'model');
  }
  for (const asset of ONNX_RUNTIME_ASSETS) {
    writeFile(path.join(root, 'node_modules', 'onnxruntime-web', 'dist', asset), 'runtime');
  }
}

function writeDist(root) {
  writeFile(
    path.join(root, 'dist', 'manifest.json'),
    `${JSON.stringify({ manifest_version: 3, name: 'ai browser protect', key: ENTERPRISE_MANIFEST_KEY }, null, 2)}\n`
  );
  for (const fileName of REQUIRED_PACKAGE_FILES) {
    writeFile(path.join(root, 'dist', fileName), `${fileName}\n`);
  }
  writeFile(path.join(root, 'dist', 'legal', 'logo-privacy-guardrail-black.png'), 'png');
  writeFile(path.join(root, 'dist', 'background', 'service-worker.js'), 'worker');
  writeFile(path.join(root, 'dist', 'background', 'service-worker.js.map'), 'source map');
  writeFile(path.join(root, 'dist', 'models', 'ner', 'bardsai-eu-pii-anonimization-multilang', 'config.json'), '{}\n');
  writeFile(path.join(root, 'dist', 'vendor', 'onnxruntime-web', 'ort-wasm-simd-threaded.wasm'), 'wasm');
  writeFile(path.join(root, 'dist', 'docs', 'issues', 'private.md'), 'private');
  writeFile(path.join(root, 'dist', '.private-docs', 'plan.md'), 'private');
  writeFile(path.join(root, 'dist', 'node_modules', 'left-pad', 'index.js'), 'source only');
}

function initCleanGitRepo(root) {
  childProcess.execFileSync('git', ['init'], { cwd: root, stdio: 'ignore' });
  childProcess.execFileSync('git', ['config', 'user.email', 'test@example.invalid'], { cwd: root });
  childProcess.execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: root });
  childProcess.execFileSync('git', ['add', '.'], { cwd: root, stdio: 'ignore' });
  childProcess.execFileSync('git', ['commit', '-m', 'fixture'], { cwd: root, stdio: 'ignore' });
}

describe('official release packaging', () => {
  let tempRoot;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-release-packaging-'));
    writeReleaseMetadata(tempRoot);
    writePreparedAssets(tempRoot);
    writeDist(tempRoot);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  test('classifies source maps and private/source-only paths as package exclusions', () => {
    expect(isForbiddenPackageEntry('background/service-worker.js.map')).toBe(true);
    expect(isForbiddenPackageEntry('.private-docs/plan.md')).toBe(true);
    expect(isForbiddenPackageEntry('docs/issues/public-beta-launch/README.md')).toBe(true);
    expect(isForbiddenPackageEntry('benchmarks/corpora/openpii.jsonl')).toBe(true);
    expect(isForbiddenPackageEntry('crate/pkg/privacy_guardrail_wasm.js')).toBe(true);
    expect(isForbiddenPackageEntry('node_modules/example/index.js')).toBe(true);
    expect(isForbiddenPackageEntry('background/service-worker.js')).toBe(false);
    expect(isForbiddenPackageEntry('models/ner/bardsai-eu-pii-anonimization-multilang/manifest.json')).toBe(true);
    expect(isForbiddenPackageEntry('manifest.json')).toBe(false);
  });

  test('lists Chrome package entries from dist without source maps or private/source-only paths', () => {
    const { entries, excluded } = listPackageEntries(path.join(tempRoot, 'dist'));
    const entryNames = entries.map((entry) => entry.relativePath);

    expect(entryNames).toEqual([
      'background/service-worker.js',
      'legal/logo-privacy-guardrail-black.png',
      'LICENSE',
      'manifest.json',
      'models/ner/bardsai-eu-pii-anonimization-multilang/config.json',
      'NOTICE',
      'TERMS.html',
      'TERMS.md',
      'THIRD_PARTY_NOTICES.md',
      'vendor/onnxruntime-web/ort-wasm-simd-threaded.wasm',
    ]);
    expect(excluded).toEqual([
      '.private-docs/plan.md',
      'background/service-worker.js.map',
      'docs/issues/private.md',
      'node_modules/left-pad/index.js',
    ]);
  });

  test('fails package listing when required legal files are missing from dist', () => {
    fs.rmSync(path.join(tempRoot, 'dist', 'TERMS.md'));

    expect(() => listPackageEntries(path.join(tempRoot, 'dist'))).toThrow(
      /required legal files: TERMS\.md/
    );
  });

  test('parseArgs accepts --enterprise for release and dry-run', () => {
    expect(parseArgs(['release', '--enterprise'])).toEqual(
      expect.objectContaining({ command: 'release', dryRun: false, skipBuild: false, enterprise: true })
    );
    expect(parseArgs(['dry-run', '--enterprise'])).toEqual(
      expect.objectContaining({ command: 'dry-run', dryRun: true, skipBuild: true, enterprise: true })
    );
    expect(parseArgs(['release'])).toEqual(expect.objectContaining({ enterprise: false, cws: false }));
  });

  test('parseArgs accepts --cws for release and dry-run', () => {
    expect(parseArgs(['release', '--enterprise', '--cws'])).toEqual(
      expect.objectContaining({ command: 'release', enterprise: true, cws: true })
    );
    expect(parseArgs(['dry-run', '--enterprise', '--cws'])).toEqual(
      expect.objectContaining({ command: 'dry-run', dryRun: true, skipBuild: true, enterprise: true, cws: true })
    );
  });

  test('dry run validates package contents without requiring a clean Git worktree', () => {
    writeFile(path.join(tempRoot, 'untracked.txt'), 'dirty');
    fs.rmSync(path.join(tempRoot, 'generated'), { recursive: true, force: true });

    const result = createReleasePackage({
      rootDir: tempRoot,
      dryRun: true,
      skipBuild: true,
    });

    expect(result.dryRun).toBe(true);
    expect(result.zipPath).toBe(path.join(tempRoot, 'release', 'privacy-guardrail-0.2.0.zip'));
    expect(result.entries).toContain('manifest.json');
    expect(fs.existsSync(result.zipPath)).toBe(false);
  });

  test('enterprise dry run names the enterprise archive without writing it', () => {
    const result = createReleasePackage({
      rootDir: tempRoot,
      dryRun: true,
      skipBuild: true,
      enterprise: true,
    });

    expect(result.dryRun).toBe(true);
    expect(result.zipPath).toBe(path.join(tempRoot, 'release', 'ai-browser-protect-enterprise-0.2.0.zip'));
    expect(result.checksumPath).toBe(path.join(tempRoot, 'release', 'ai-browser-protect-enterprise-0.2.0.sha256'));
    expect(fs.existsSync(result.zipPath)).toBe(false);
  });

  test('enterprise CWS dry run names the store-upload archive without writing it', () => {
    const result = createReleasePackage({
      rootDir: tempRoot,
      dryRun: true,
      skipBuild: true,
      enterprise: true,
      cws: true,
    });

    expect(result.dryRun).toBe(true);
    expect(result.zipPath).toBe(path.join(tempRoot, 'release', 'ai-browser-protect-enterprise-0.2.0-cws.zip'));
    expect(result.checksumPath).toBe(path.join(tempRoot, 'release', 'ai-browser-protect-enterprise-0.2.0-cws.sha256'));
    expect(fs.existsSync(result.zipPath)).toBe(false);
  });

  test('release mode writes a versioned zip and matching SHA-256 checksum', () => {
    initCleanGitRepo(tempRoot);

    const result = createReleasePackage({
      rootDir: tempRoot,
      skipBuild: true,
    });

    const checksumText = fs.readFileSync(result.checksumPath, 'utf8');
    expect(path.basename(result.zipPath)).toBe('privacy-guardrail-0.2.0.zip');
    expect(path.basename(result.checksumPath)).toBe('privacy-guardrail-0.2.0.sha256');
    expect(checksumText).toBe(`${sha256File(result.zipPath)}  privacy-guardrail-0.2.0.zip\n`);

    const zip = new AdmZip(result.zipPath);
    const zipEntries = zip.getEntries().map((entry) => entry.entryName).sort();
    expect(zipEntries).toEqual([
      'LICENSE',
      'NOTICE',
      'TERMS.html',
      'TERMS.md',
      'THIRD_PARTY_NOTICES.md',
      'background/service-worker.js',
      'legal/logo-privacy-guardrail-black.png',
      'manifest.json',
      'models/ner/bardsai-eu-pii-anonimization-multilang/config.json',
      'vendor/onnxruntime-web/ort-wasm-simd-threaded.wasm',
    ]);
  });

  test('enterprise release writes its versioned zip and matching SHA-256 checksum', () => {
    initCleanGitRepo(tempRoot);

    const result = createReleasePackage({
      rootDir: tempRoot,
      skipBuild: true,
      enterprise: true,
    });

    const checksumText = fs.readFileSync(result.checksumPath, 'utf8');
    expect(path.basename(result.zipPath)).toBe('ai-browser-protect-enterprise-0.2.0.zip');
    expect(path.basename(result.checksumPath)).toBe('ai-browser-protect-enterprise-0.2.0.sha256');
    expect(checksumText).toBe(
      `${sha256File(result.zipPath)}  ai-browser-protect-enterprise-0.2.0.zip\n`
    );

    const zip = new AdmZip(result.zipPath);
    expect(zip.getEntries().map((entry) => entry.entryName)).toContain('manifest.json');
    const manifest = JSON.parse(zip.readFile('manifest.json').toString('utf8'));
    expect(manifest.key).toBe(ENTERPRISE_MANIFEST_KEY);
    expect(extensionIdFromKey(manifest.key)).toBe(EXPECTED_ENTERPRISE_EXTENSION_ID);
    expect(EXPECTED_ENTERPRISE_EXTENSION_ID).toBe('kbjpjdaankeccmhcpkcleimcmhlahhlk');
  });

  test('enterprise CWS release drops only the manifest key and matches the default archive', () => {
    initCleanGitRepo(tempRoot);

    const release = createReleasePackage({
      rootDir: tempRoot,
      skipBuild: true,
      enterprise: true,
    });
    childProcess.execFileSync('git', ['add', '.'], { cwd: tempRoot, stdio: 'ignore' });
    childProcess.execFileSync('git', ['commit', '-m', 'release artifact'], { cwd: tempRoot, stdio: 'ignore' });
    const cws = createReleasePackage({
      rootDir: tempRoot,
      skipBuild: true,
      enterprise: true,
      cws: true,
    });

    expect(path.basename(cws.zipPath)).toBe('ai-browser-protect-enterprise-0.2.0-cws.zip');
    expect(path.basename(cws.checksumPath)).toBe('ai-browser-protect-enterprise-0.2.0-cws.sha256');
    expect(fs.readFileSync(cws.checksumPath, 'utf8')).toBe(
      `${sha256File(cws.zipPath)}  ai-browser-protect-enterprise-0.2.0-cws.zip\n`
    );

    const releaseZip = new AdmZip(release.zipPath);
    const cwsZip = new AdmZip(cws.zipPath);
    const releaseEntries = releaseZip.getEntries().map((entry) => entry.entryName).sort();
    const cwsEntries = cwsZip.getEntries().map((entry) => entry.entryName).sort();
    expect(cwsEntries).toEqual(releaseEntries);

    for (const entryName of releaseEntries) {
      if (entryName === 'manifest.json') continue;
      expect(cwsZip.readFile(entryName).equals(releaseZip.readFile(entryName))).toBe(true);
    }

    const releaseManifest = JSON.parse(releaseZip.readFile('manifest.json').toString('utf8'));
    const cwsManifest = JSON.parse(cwsZip.readFile('manifest.json').toString('utf8'));
    expect(releaseManifest.key).toBe(ENTERPRISE_MANIFEST_KEY);
    expect('key' in cwsManifest).toBe(false);
    const { key: removedKey, ...expectedCwsManifest } = releaseManifest;
    expect(removedKey).toBe(ENTERPRISE_MANIFEST_KEY);
    expect(cwsManifest).toEqual(expectedCwsManifest);
  });

  test('enterprise build selects build:ext:enterprise and keeps WASM and pgscan builds', () => {
    writeFile(
      path.join(
        tempRoot,
        'crate',
        'target',
        'release',
        process.platform === 'win32' ? 'pgscan.exe' : 'pgscan'
      ),
      'binary'
    );
    initCleanGitRepo(tempRoot);
    const calls = [];
    jest.spyOn(childProcess, 'spawnSync').mockImplementation((command, args) => {
      calls.push({ command, args });
      return { status: 0 };
    });

    const result = createReleasePackage({
      rootDir: tempRoot,
      enterprise: true,
    });

    const npmRuns = calls.filter((call) => call.command.startsWith('npm')).map((call) => call.args);
    expect(npmRuns).toEqual([
      ['run', 'build:wasm'],
      ['run', 'build:ext:enterprise'],
    ]);
    expect(calls).toContainEqual(expect.objectContaining({ command: 'cargo' }));
    expect(path.basename(result.zipPath)).toBe('ai-browser-protect-enterprise-0.2.0.zip');
    expect(path.basename(result.pgscan.path)).toBe(pgscanArtifactName('0.2.0'));
    expect(result.pgscan.present).toBe(true);
  });
});
