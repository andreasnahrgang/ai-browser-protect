const fs = require('fs');
const path = require('path');
const {
  BASE_MANIFEST_FILE,
  MANAGED_SCHEMA_FILE,
  loadManifest,
} = require('./build-manifest');

const SUPPORTED_HOST_PERMISSIONS = [
  'https://chat.openai.com/*',
  'https://chatgpt.com/*',
  'https://claude.ai/*',
  'https://gemini.google.com/*',
];

// `alarms` is required because the service worker registers an alarm listener
// at top level. Without the permission Chrome throws while loading the worker.
// `scripting` and optional host permissions are enterprise-only: the public
// store build must stay on the already reviewed permission surface.
const REQUIRED_PERMISSIONS = ['storage', 'offscreen', 'tabs', 'alarms'];

// Only the enterprise build registers content scripts on managed-policy custom
// sites and talks to the native messaging host.
const ENTERPRISE_PERMISSIONS = [...REQUIRED_PERMISSIONS, 'scripting', 'nativeMessaging'];

const MINIMUM_CHROME_VERSION = 111; // content_scripts[].world = "MAIN"

const MANAGED_POLICY_KEY = 'companySecrets';

const MANAGED_POLICY_FIELDS = ['enabled', 'syncIntervalMinutes', 'fallbackToCache', 'maxCacheAgeHours'];

function readManifest(rootDir = process.cwd()) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, BASE_MANIFEST_FILE), 'utf8'));
}

function sameStringSet(actual, expected) {
  return Array.isArray(actual)
    && actual.length === expected.length
    && expected.every((value) => actual.includes(value));
}

function describeMismatch(label, actual, expected) {
  return `${label} must be exactly ${JSON.stringify(expected)}; found ${JSON.stringify(actual)}.`;
}

function checkMinimumChromeVersion(manifest) {
  const raw = manifest.minimum_chrome_version;
  if (raw === undefined) {
    return [`minimum_chrome_version must be declared (>= ${MINIMUM_CHROME_VERSION}).`];
  }
  const major = Number.parseInt(String(raw).split('.')[0], 10);
  if (!Number.isFinite(major) || major < MINIMUM_CHROME_VERSION) {
    return [`minimum_chrome_version must be >= ${MINIMUM_CHROME_VERSION}; found ${raw}.`];
  }
  return [];
}

function checkExtensionPermissions(manifest) {
  const errors = [];

  if (!sameStringSet(manifest.permissions, REQUIRED_PERMISSIONS)) {
    errors.push(describeMismatch('permissions', manifest.permissions, REQUIRED_PERMISSIONS));
  }

  if (manifest.permissions?.includes('activeTab')) {
    errors.push('activeTab is not used by the extension and must not be declared.');
  }

  if (manifest.permissions?.includes('scripting')) {
    errors.push('scripting belongs to the enterprise build and must not be declared in the public manifest.');
  }

  if (manifest.permissions?.includes('nativeMessaging')) {
    errors.push('nativeMessaging belongs to the enterprise build and must not be declared in the public manifest.');
  }

  if (manifest.storage?.managed_schema) {
    errors.push('storage.managed_schema belongs to the enterprise build and must not be declared in the public manifest.');
  }

  if (!sameStringSet(manifest.host_permissions, SUPPORTED_HOST_PERMISSIONS)) {
    errors.push(describeMismatch('host_permissions', manifest.host_permissions, SUPPORTED_HOST_PERMISSIONS));
  }

  if (manifest.optional_host_permissions) {
    errors.push('optional_host_permissions belongs to the enterprise build and must not be declared in the public manifest.');
  }

  for (const [index, entry] of (manifest.content_scripts || []).entries()) {
    if (!sameStringSet(entry.matches, SUPPORTED_HOST_PERMISSIONS)) {
      errors.push(describeMismatch(`content_scripts[${index}].matches`, entry.matches, SUPPORTED_HOST_PERMISSIONS));
    }
  }

  for (const [index, entry] of (manifest.web_accessible_resources || []).entries()) {
    if (!sameStringSet(entry.matches, SUPPORTED_HOST_PERMISSIONS)) {
      errors.push(
        describeMismatch(`web_accessible_resources[${index}].matches`, entry.matches, SUPPORTED_HOST_PERMISSIONS)
      );
    }
  }

  errors.push(...checkMinimumChromeVersion(manifest));

  return errors;
}

function checkManagedPolicySchema(rootDir) {
  const errors = [];
  const schemaPath = path.join(rootDir, MANAGED_SCHEMA_FILE);

  if (!fs.existsSync(schemaPath)) {
    return [`managed policy schema missing: ${MANAGED_SCHEMA_FILE}`];
  }

  let schema;
  try {
    schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  } catch (error) {
    return [`managed policy schema is not valid JSON: ${error.message}`];
  }

  // The repository currently ships the Intune policy template shape
  // ({ name, description, version, schema }). Issue #16 converts it to the
  // plain Chrome JSON schema. Accept both so the audit works in between.
  const root = schema.schema ?? schema;

  if (root.type !== 'object') {
    errors.push('managed policy schema must have type "object".');
  }

  const policy = root.properties?.[MANAGED_POLICY_KEY];
  if (!policy || policy.type !== 'object') {
    errors.push(`managed policy schema must define object property "${MANAGED_POLICY_KEY}".`);
    return errors;
  }

  for (const field of MANAGED_POLICY_FIELDS) {
    if (!policy.properties?.[field]) {
      errors.push(`${MANAGED_POLICY_KEY}.properties.${field} is missing.`);
    }
  }

  if (Array.isArray(root.required) && !root.required.includes(MANAGED_POLICY_KEY)) {
    errors.push(`managed policy schema required list must include "${MANAGED_POLICY_KEY}".`);
  }

  return errors;
}

function checkEnterpriseManifest(manifest, { rootDir = process.cwd() } = {}) {
  const errors = [];

  if (!sameStringSet(manifest.permissions, ENTERPRISE_PERMISSIONS)) {
    errors.push(describeMismatch('permissions', manifest.permissions, ENTERPRISE_PERMISSIONS));
  }

  if (manifest.storage?.managed_schema !== MANAGED_SCHEMA_FILE) {
    errors.push(
      `storage.managed_schema must be "${MANAGED_SCHEMA_FILE}"; found ${JSON.stringify(manifest.storage?.managed_schema)}.`
    );
  }

  if (!sameStringSet(manifest.host_permissions, SUPPORTED_HOST_PERMISSIONS)) {
    errors.push(describeMismatch('host_permissions', manifest.host_permissions, SUPPORTED_HOST_PERMISSIONS));
  }

  if (!sameStringSet(manifest.optional_host_permissions, ['https://*/*'])) {
    errors.push(describeMismatch('optional_host_permissions', manifest.optional_host_permissions, ['https://*/*']));
  }

  errors.push(...checkMinimumChromeVersion(manifest));
  errors.push(...checkManagedPolicySchema(rootDir));

  return errors;
}

function main() {
  const rootDir = process.cwd();
  const errors = [];

  const publicManifest = readManifest(rootDir);
  errors.push(...checkExtensionPermissions(publicManifest));

  let enterpriseManifest;
  try {
    enterpriseManifest = loadManifest({ rootDir, enterprise: true });
  } catch (error) {
    errors.push(`enterprise manifest: ${error.message}`);
  }

  if (enterpriseManifest) {
    errors.push(...checkEnterpriseManifest(enterpriseManifest, { rootDir }));
  }

  if (errors.length > 0) {
    console.error(['Chrome permission audit failed:', ...errors.map((error) => `- ${error}`)].join('\n'));
    process.exitCode = 1;
    return;
  }

  console.log('Chrome permission audit passed (public and enterprise builds).');
}

if (require.main === module) {
  main();
}

module.exports = {
  ENTERPRISE_PERMISSIONS,
  MANAGED_POLICY_FIELDS,
  MANAGED_POLICY_KEY,
  MANAGED_SCHEMA_FILE,
  MINIMUM_CHROME_VERSION,
  REQUIRED_PERMISSIONS,
  SUPPORTED_HOST_PERMISSIONS,
  checkEnterpriseManifest,
  checkExtensionPermissions,
  checkManagedPolicySchema,
  readManifest,
};
