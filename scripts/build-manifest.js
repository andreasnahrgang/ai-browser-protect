const fs = require('fs');
const path = require('path');

const BASE_MANIFEST_FILE = 'manifest.json';
const ENTERPRISE_OVERLAY_FILE = 'manifest.enterprise.json';
const MANAGED_SCHEMA_FILE = 'schemas/managed-policy.json';

// Only these keys may be added or changed by the enterprise overlay. Anything
// else would silently fork the product surface between both builds.
const ENTERPRISE_OVERLAY_KEYS = new Set(['name', 'description', 'permissions', 'optional_host_permissions', 'storage']);

// Arrays that are merged instead of replaced.
const UNION_KEYS = new Set(['permissions', 'host_permissions']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepMerge(base, overlay) {
  const merged = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    if (isPlainObject(value) && isPlainObject(merged[key])) {
      merged[key] = deepMerge(merged[key], value);
    } else {
      merged[key] = value;
    }
  }
  return merged;
}

function mergeManifest(base, overlay) {
  const merged = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    if (UNION_KEYS.has(key)) {
      merged[key] = [...new Set([...(merged[key] || []), ...value])];
    } else if (isPlainObject(value) && isPlainObject(merged[key])) {
      merged[key] = deepMerge(merged[key], value);
    } else {
      merged[key] = value;
    }
  }
  return merged;
}

function validateOverlay(overlay) {
  const errors = [];
  for (const key of Object.keys(overlay)) {
    if (!ENTERPRISE_OVERLAY_KEYS.has(key)) {
      errors.push(`Enterprise overlay must not set "${key}".`);
    }
  }
  if ('manifest_version' in overlay || 'version' in overlay) {
    errors.push('Enterprise overlay must not change "manifest_version" or "version".');
  }
  if ('name' in overlay && (typeof overlay.name !== 'string' || overlay.name.trim().length === 0)) {
    errors.push('Enterprise overlay "name" must be a non-empty string.');
  }
  if ('description' in overlay && (typeof overlay.description !== 'string' || overlay.description.trim().length === 0)) {
    errors.push('Enterprise overlay "description" must be a non-empty string.');
  }
  if (
    !Array.isArray(overlay.permissions)
    && !isPlainObject(overlay.storage)
    && !('name' in overlay)
    && !('description' in overlay)
  ) {
    errors.push('Enterprise overlay adds nothing.');
  }
  return errors;
}

function readJson(rootDir, fileName) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, fileName), 'utf8'));
}

function loadManifest({ rootDir = process.cwd(), enterprise = false } = {}) {
  const base = readJson(rootDir, BASE_MANIFEST_FILE);
  if (!enterprise) return base;

  const overlay = readJson(rootDir, ENTERPRISE_OVERLAY_FILE);
  const errors = validateOverlay(overlay);
  if (errors.length > 0) {
    throw new Error(`Invalid enterprise manifest overlay:\n${errors.map((e) => `- ${e}`).join('\n')}`);
  }
  const merged = mergeManifest(base, overlay);
  // Chrome Web Store rejects a manifest `key`; the store assigns the item ID.
  // Never inherit the public build's dev key into the Enterprise manifest.
  delete merged.key;
  return merged;
}

module.exports = {
  BASE_MANIFEST_FILE,
  ENTERPRISE_OVERLAY_FILE,
  MANAGED_SCHEMA_FILE,
  ENTERPRISE_OVERLAY_KEYS,
  mergeManifest,
  validateOverlay,
  loadManifest,
};
