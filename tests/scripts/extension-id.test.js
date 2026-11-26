const path = require('path');
const {
  EXPECTED_EXTENSION_ID,
  extensionIdFromKey,
  readManifest,
} = require('../../scripts/extension-id');
const { loadManifest } = require('../../scripts/build-manifest');

const ROOT = path.resolve(__dirname, '../..');

describe('extension id', () => {
  test('is derived from the manifest key', () => {
    const manifest = readManifest(ROOT);

    expect(manifest.key).toBeTruthy();
    expect(extensionIdFromKey(manifest.key)).toBe(EXPECTED_EXTENSION_ID);
    expect(EXPECTED_EXTENSION_ID).toMatch(/^[a-p]{32}$/);
  });

  test('is identical for the public and enterprise builds', () => {
    const publicManifest = loadManifest({ rootDir: ROOT });
    const enterpriseManifest = loadManifest({ rootDir: ROOT, enterprise: true });

    expect(extensionIdFromKey(publicManifest.key)).toBe(EXPECTED_EXTENSION_ID);
    expect(extensionIdFromKey(enterpriseManifest.key)).toBe(EXPECTED_EXTENSION_ID);
  });

  test('rejects a key that is not base64 DER', () => {
    expect(() => extensionIdFromKey('not a key')).toThrow();
  });

  test('rejects an empty key', () => {
    expect(() => extensionIdFromKey('')).toThrow('empty');
  });
});
