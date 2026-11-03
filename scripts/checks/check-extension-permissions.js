const fs = require('fs');
const path = require('path');

// The curated site list is shared with the extension itself (see
// src/shared/protocol/constants.ts), so a site added to the manifest is a site
// the content script and settings already know about.
const CURATED_SITE_HOSTS = require('../../src/shared/protocol/curated-sites.json');

const SUPPORTED_HOST_PERMISSIONS = CURATED_SITE_HOSTS.map((host) => `https://${host}/*`);

// `nativeMessaging` is required: the company-secrets tenant sync runs through
// the locally deployed com.privacyguardrail.secrets native host; without the
// permission the whole B2B feature fails silently. The permission carries no install-time warning.
//
// `alarms` is required: the service worker registers chrome.alarms.onAlarm at
// top level and the company-secrets sync schedules a periodic alarm. Without
// the permission chrome.alarms is undefined, which throws during service-worker
// evaluation and takes down every background feature, not just the alarm.
//
// `tabs` is deliberately absent: the only tab fields the extension reads are
// `tab.id` and `tab.url`, and host_permissions already expose `tab.url` for
// every curated origin. For any other page `tab.url` is undefined, which
// isSupportedPageUrl already treats as unsupported — the same outcome as an
// explicit URL that fails the origin check. Granting `tabs` would only widen
// access to the URLs of every other site and add a browsing-history warning.
const REQUIRED_PERMISSIONS = ['storage', 'offscreen', 'nativeMessaging', 'alarms'];

function readManifest(rootDir = process.cwd()) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
}

function sameStringSet(actual, expected) {
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    expected.every((value) => actual.includes(value))
  );
}

function describeMismatch(label, actual, expected) {
  return `${label} must be exactly ${JSON.stringify(expected)}; found ${JSON.stringify(actual)}.`;
}

function checkExtensionPermissions(manifest) {
  const errors = [];

  if (!sameStringSet(manifest.permissions, REQUIRED_PERMISSIONS)) {
    errors.push(describeMismatch('permissions', manifest.permissions, REQUIRED_PERMISSIONS));
  }

  if (manifest.permissions?.includes('activeTab')) {
    errors.push('activeTab is not used by the extension and must not be declared.');
  }

  if (manifest.permissions?.includes('tabs')) {
    errors.push(
      'tabs is redundant: host_permissions already expose tab.url for the curated origins, and ' +
        'isSupportedPageUrl treats a missing url as unsupported.',
    );
  }

  if (!sameStringSet(manifest.host_permissions, SUPPORTED_HOST_PERMISSIONS)) {
    errors.push(
      describeMismatch('host_permissions', manifest.host_permissions, SUPPORTED_HOST_PERMISSIONS),
    );
  }

  for (const [index, entry] of (manifest.content_scripts || []).entries()) {
    if (!sameStringSet(entry.matches, SUPPORTED_HOST_PERMISSIONS)) {
      errors.push(
        describeMismatch(
          `content_scripts[${index}].matches`,
          entry.matches,
          SUPPORTED_HOST_PERMISSIONS,
        ),
      );
    }
  }

  for (const [index, entry] of (manifest.web_accessible_resources || []).entries()) {
    if (!sameStringSet(entry.matches, SUPPORTED_HOST_PERMISSIONS)) {
      errors.push(
        describeMismatch(
          `web_accessible_resources[${index}].matches`,
          entry.matches,
          SUPPORTED_HOST_PERMISSIONS,
        ),
      );
    }
  }

  return errors;
}

function main() {
  const errors = checkExtensionPermissions(readManifest());
  if (errors.length > 0) {
    console.error(
      ['Chrome permission audit failed:', ...errors.map((error) => `- ${error}`)].join('\n'),
    );
    process.exitCode = 1;
    return;
  }

  console.log('Chrome permission audit passed.');
}

if (require.main === module) {
  main();
}

module.exports = {
  REQUIRED_PERMISSIONS,
  SUPPORTED_HOST_PERMISSIONS,
  checkExtensionPermissions,
};
