const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  ENTERPRISE_OVERLAY_FILE,
  loadManifest,
  mergeManifest,
  validateOverlay,
} = require('../../scripts/build-manifest');

describe('manifest variants', () => {
  test('unions permissions instead of replacing them', () => {
    const manifest = mergeManifest(
      { manifest_version: 3, permissions: ['storage', 'tabs'] },
      { permissions: ['nativeMessaging'] }
    );

    expect(manifest.permissions).toEqual(['storage', 'tabs', 'nativeMessaging']);
  });

  test('merges nested objects such as storage', () => {
    const manifest = mergeManifest(
      { manifest_version: 3, storage: { managed_schema: 'a.json' } },
      { storage: { managed_schema: 'schemas/managed-policy.json' } }
    );

    expect(manifest.storage.managed_schema).toBe('schemas/managed-policy.json');
  });

  test('rejects overlays that change identity fields', () => {
    expect(validateOverlay({ version: '9.9.9' })).toEqual([
      'Enterprise overlay must not set "version".',
      'Enterprise overlay must not change identity fields.',
      'Enterprise overlay adds nothing.',
    ]);
  });

  test('loads the public manifest unchanged', () => {
    const rootDir = path.resolve(__dirname, '../..');
    const base = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));

    expect(loadManifest({ rootDir })).toEqual(base);
  });

  test('loads the enterprise manifest with native messaging and managed schema', () => {
    const rootDir = path.resolve(__dirname, '../..');
    const manifest = loadManifest({ rootDir, enterprise: true });

    expect(manifest.permissions).toEqual(
      expect.arrayContaining(['storage', 'offscreen', 'tabs', 'alarms', 'nativeMessaging'])
    );
    expect(manifest.storage.managed_schema).toBe('schemas/managed-policy.json');
  });

  test('both builds carry the same local-only extension CSP', () => {
    const rootDir = path.resolve(__dirname, '../..');
    const base = loadManifest({ rootDir });
    const enterprise = loadManifest({ rootDir, enterprise: true });
    const csp = base.content_security_policy.extension_pages;

    expect(csp).toBe("script-src 'self' 'wasm-unsafe-eval'; object-src 'self'");
    expect(enterprise.content_security_policy.extension_pages).toBe(csp);
    // Remote script sources stay out of both builds; the enterprise overlay
    // cannot fork the CSP because it is not an allowed overlay key.
    expect(csp).not.toMatch(/https?:\/\//);
  });

  test('fails when the enterprise overlay is missing', () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-manifest-'));
    fs.writeFileSync(path.join(rootDir, 'manifest.json'), '{"manifest_version":3}');

    expect(() => loadManifest({ rootDir, enterprise: true })).toThrow();
    expect(fs.existsSync(path.join(rootDir, ENTERPRISE_OVERLAY_FILE))).toBe(false);
  });
});
