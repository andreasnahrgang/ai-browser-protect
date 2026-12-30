const { execFileSync } = require('child_process');
const path = require('path');
const {
  EXPECTED_PUBLIC_EXTENSION_ID,
  EXPECTED_ENTERPRISE_EXTENSION_ID,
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

  test('is derived from the enterprise manifest key', () => {
    const manifest = loadManifest({ rootDir: ROOT, enterprise: true });

    expect(manifest.key).toBeTruthy();
    expect(extensionIdFromKey(manifest.key)).toBe(EXPECTED_ENTERPRISE_EXTENSION_ID);
    expect(EXPECTED_ENTERPRISE_EXTENSION_ID).toMatch(/^[a-p]{32}$/);
  });

  test('keeps the public and enterprise extension ids distinct', () => {
    expect(EXPECTED_ENTERPRISE_EXTENSION_ID).not.toBe(EXPECTED_PUBLIC_EXTENSION_ID);
  });

  test('checks both manifests', () => {
    const output = execFileSync(process.execPath, [path.join(ROOT, 'scripts/extension-id.js')], {
      cwd: ROOT,
      encoding: 'utf8',
    });

    expect(output).toContain(`manifest.json extension ID: ${EXPECTED_PUBLIC_EXTENSION_ID}`);
    expect(output).toContain(
      `manifest.enterprise.json extension ID: ${EXPECTED_ENTERPRISE_EXTENSION_ID}`
    );
  });

  test('rejects a key that is not base64 DER', () => {
    expect(() => extensionIdFromKey('not a key')).toThrow();
  });

  test('rejects an empty key', () => {
    expect(() => extensionIdFromKey('')).toThrow('empty');
  });
});
