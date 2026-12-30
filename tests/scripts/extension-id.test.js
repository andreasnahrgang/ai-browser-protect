const { execFileSync } = require('child_process');
const path = require('path');
const {
  EXPECTED_PUBLIC_EXTENSION_ID,
  extensionIdFromKey,
  readManifest,
} = require('../../scripts/extension-id');
const { loadManifest } = require('../../scripts/build-manifest');

const ROOT = path.resolve(__dirname, '../..');

describe('extension id', () => {
  test('is derived from the public manifest key', () => {
    const manifest = readManifest(ROOT);

    expect(manifest.key).toBeTruthy();
    expect(extensionIdFromKey(manifest.key)).toBe(EXPECTED_PUBLIC_EXTENSION_ID);
    expect(EXPECTED_PUBLIC_EXTENSION_ID).toMatch(/^[a-p]{32}$/);
  });

  test('enterprise manifest has no key so the Chrome Web Store assigns its item ID', () => {
    const manifest = loadManifest({ rootDir: ROOT, enterprise: true });

    expect('key' in manifest).toBe(false);
    expect(loadManifest({ rootDir: ROOT }).key).toBeTruthy();
  });

  test('checks the public manifest key and the keyless enterprise manifest', () => {
    const output = execFileSync(process.execPath, [path.join(ROOT, 'scripts/extension-id.js')], {
      cwd: ROOT,
      encoding: 'utf8',
    });

    expect(output).toContain(`manifest.json extension ID: ${EXPECTED_PUBLIC_EXTENSION_ID}`);
    expect(output).toContain('manifest.enterprise.json has no "key"');
  });

  test('rejects a key that is not base64 DER', () => {
    expect(() => extensionIdFromKey('not a key')).toThrow();
  });

  test('rejects an empty key', () => {
    expect(() => extensionIdFromKey('')).toThrow('empty');
  });
});
