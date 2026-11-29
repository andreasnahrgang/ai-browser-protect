const path = require('path');
const {
  ENTERPRISE_PERMISSIONS,
  MANAGED_POLICY_FIELDS,
  MANAGED_POLICY_KEY,
  MANAGED_SCHEMA_FILE,
  REQUIRED_PERMISSIONS,
  SUPPORTED_HOST_PERMISSIONS,
  checkEnterpriseManifest,
  checkExtensionPermissions,
  checkManagedPolicySchema,
} = require('../../scripts/check-extension-permissions');

const ROOT_DIR = path.resolve(__dirname, '../..');

function validManifest(overrides = {}) {
  return {
    manifest_version: 3,
    minimum_chrome_version: '111',
    permissions: [...REQUIRED_PERMISSIONS],
    host_permissions: [...SUPPORTED_HOST_PERMISSIONS],
    content_scripts: [
      { matches: [...SUPPORTED_HOST_PERMISSIONS], js: ['content/content-script.js'] },
      { matches: [...SUPPORTED_HOST_PERMISSIONS], js: ['content/clipboard-interceptor-page.js'] },
    ],
    web_accessible_resources: [
      {
        resources: ['wasm/*.wasm', 'vendor/onnxruntime-web/*'],
        matches: [...SUPPORTED_HOST_PERMISSIONS],
      },
    ],
    ...overrides,
  };
}

function validEnterpriseManifest(overrides = {}) {
  return validManifest({
    permissions: [...ENTERPRISE_PERMISSIONS],
    optional_host_permissions: ['https://*/*'],
    storage: { managed_schema: MANAGED_SCHEMA_FILE },
    ...overrides,
  });
}

describe('extension permission audit', () => {
  test('accepts the public beta manifest permission surface', () => {
    expect(checkExtensionPermissions(validManifest())).toEqual([]);
  });

  test('requires the alarms permission for the top-level alarm listener', () => {
    const errors = checkExtensionPermissions(
      validManifest({ permissions: REQUIRED_PERMISSIONS.filter((permission) => permission !== 'alarms') })
    );

    expect(errors).toEqual([expect.stringContaining('permissions must be exactly')]);
  });

  test('requires a minimum Chrome version', () => {
    const manifest = validManifest();
    delete manifest.minimum_chrome_version;

    expect(checkExtensionPermissions(manifest)).toEqual([
      expect.stringContaining('minimum_chrome_version must be declared'),
    ]);
  });

  test('rejects activeTab and unsupported host permissions', () => {
    const errors = checkExtensionPermissions(
      validManifest({
        permissions: [...REQUIRED_PERMISSIONS, 'activeTab'],
        host_permissions: [...SUPPORTED_HOST_PERMISSIONS, 'https://example.com/*'],
      })
    );

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('permissions must be exactly'),
        'activeTab is not used by the extension and must not be declared.',
        expect.stringContaining('host_permissions must be exactly'),
      ])
    );
  });

  test('rejects enterprise-only permissions in the public manifest', () => {
    const errors = checkExtensionPermissions(
      validManifest({
        permissions: [...REQUIRED_PERMISSIONS, 'scripting', 'nativeMessaging'],
        optional_host_permissions: ['https://*/*'],
        storage: { managed_schema: MANAGED_SCHEMA_FILE },
      })
    );

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('permissions must be exactly'),
        'scripting belongs to the enterprise build and must not be declared in the public manifest.',
        'nativeMessaging belongs to the enterprise build and must not be declared in the public manifest.',
        'storage.managed_schema belongs to the enterprise build and must not be declared in the public manifest.',
        'optional_host_permissions belongs to the enterprise build and must not be declared in the public manifest.',
      ])
    );
  });

  test('rejects unsupported content script or web-accessible-resource matches', () => {
    const errors = checkExtensionPermissions(
      validManifest({
        content_scripts: [{ matches: ['<all_urls>'], js: ['content/content-script.js'] }],
        web_accessible_resources: [{ resources: ['wasm/*.wasm'], matches: ['<all_urls>'] }],
      })
    );

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('content_scripts[0].matches must be exactly'),
        expect.stringContaining('web_accessible_resources[0].matches must be exactly'),
      ])
    );
  });

  test('accepts the enterprise manifest with native messaging and managed policy', () => {
    expect(checkEnterpriseManifest(validEnterpriseManifest(), { rootDir: ROOT_DIR })).toEqual([]);
  });

  test('rejects an enterprise manifest without the managed schema declaration', () => {
    const manifest = validEnterpriseManifest();
    delete manifest.storage;

    expect(checkEnterpriseManifest(manifest, { rootDir: ROOT_DIR })).toEqual([
      expect.stringContaining('storage.managed_schema must be'),
    ]);
  });

  test('managed policy schema defines the company secret configuration', () => {
    expect(checkManagedPolicySchema(ROOT_DIR)).toEqual([]);

    const schema = require(path.join(ROOT_DIR, MANAGED_SCHEMA_FILE));
    const root = schema.schema ?? schema;
    const policy = root.properties[MANAGED_POLICY_KEY];

    expect(policy.type).toBe('object');
    expect(Object.keys(policy.properties)).toEqual(expect.arrayContaining(MANAGED_POLICY_FIELDS));
  });
});
