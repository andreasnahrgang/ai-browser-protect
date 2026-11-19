#!/usr/bin/env node
'use strict';

/**
 * Company Secrets pack contract gate.
 *
 * Validates the published schema, the golden fixtures, and (once it exists)
 * the starter pack. It deliberately has no dependency on the extension build
 * or on a JSON-Schema library: the contract is small enough to state directly,
 * and a gate that needs a new runtime dependency to run is a gate that will be
 * skipped.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const SCHEMA_PATH = path.join(ROOT, 'packs/schema/company-secrets.schema.json');
const FIXTURES = path.join(ROOT, 'packs/fixtures');
const STARTER = path.join(ROOT, 'packs/starter/company-secrets.json');

const MAX_PACK_BYTES = 4 * 1024 * 1024;
const MAX_RULES = 1000;
const MAX_PATTERN = 512;
const ENTITY_TYPES = new Set(['PROJECT_CODE', 'TICKET_ID', 'INTERNAL_REF', 'CUSTOM_SECRET']);
const SEVERITIES = new Set(['high', 'medium', 'low']);

const PACK_KEYS = new Set([
  'schemaVersion',
  'packId',
  'packVersion',
  'publisher',
  'tenantId',
  'createdAt',
  'minExtensionVersion',
  'keyId',
  'rules',
]);

const RULE_KEYS = new Set([
  'id',
  'name',
  'description',
  'pattern',
  'entityType',
  'displayLabel',
  'replacementTemplate',
  'priority',
  'enabled',
  'severity',
  'context',
  'allowlist',
  'examples',
]);

const PACK_ID = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;
const VERSION = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/;
const KEY_ID = /^[A-Za-z0-9._-]{1,64}$/;

const errors = [];

function fail(file, message) {
  errors.push(`${path.relative(ROOT, file)}: ${message}`);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value, min, max) {
  return typeof value === 'string' && value.length >= min && value.length <= max;
}

function isStringArray(value, minItems, maxItems, minLength, maxLength) {
  return (
    Array.isArray(value) &&
    value.length >= minItems &&
    value.length <= maxItems &&
    value.every((entry) => isString(entry, minLength, maxLength))
  );
}

function checkUnknownKeys(file, label, value, allowed) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) fail(file, `${label} has unknown field "${key}"`);
  }
}

function checkVersion(file, label, value) {
  if (typeof value !== 'string' || !VERSION.test(value)) {
    fail(file, `${label} must be a semantic version`);
  }
}

function checkRule(file, index, rule) {
  const label = `rules[${index}]`;
  if (!isRecord(rule)) {
    fail(file, `${label} is not an object`);
    return;
  }
  checkUnknownKeys(file, label, rule, RULE_KEYS);

  if (!isString(rule.id, 1, 64) || !PACK_ID.test(rule.id)) {
    fail(file, `${label}.id is not a valid rule id`);
  }
  if (!isString(rule.name, 1, 120)) fail(file, `${label}.name must be 1-120 characters`);
  if (rule.description !== undefined && !isString(rule.description, 0, 1000)) {
    fail(file, `${label}.description must be at most 1,000 characters`);
  }
  if (!isString(rule.pattern, 1, MAX_PATTERN)) {
    fail(file, `${label}.pattern must be 1-${MAX_PATTERN} characters`);
  }
  if (!ENTITY_TYPES.has(rule.entityType)) {
    fail(file, `${label}.entityType is not a supported company-secret type`);
  }
  if (rule.displayLabel !== undefined && !isString(rule.displayLabel, 1, 80)) {
    fail(file, `${label}.displayLabel must be 1-80 characters`);
  }
  if (rule.replacementTemplate !== undefined && !isString(rule.replacementTemplate, 0, 200)) {
    fail(file, `${label}.replacementTemplate must be at most 200 characters`);
  }
  if (
    typeof rule.priority !== 'number' ||
    !Number.isInteger(rule.priority) ||
    rule.priority < 0 ||
    rule.priority > 1000
  ) {
    fail(file, `${label}.priority must be an integer 0-1000`);
  }
  if (typeof rule.enabled !== 'boolean') fail(file, `${label}.enabled must be a boolean`);
  if (rule.severity !== undefined && !SEVERITIES.has(rule.severity)) {
    fail(file, `${label}.severity must be high, medium, or low`);
  }
  if (rule.context !== undefined) {
    if (
      !isRecord(rule.context) ||
      !isStringArray(rule.context.keywords, 1, 32, 1, 64) ||
      !Number.isInteger(rule.context.window) ||
      rule.context.window < 1 ||
      rule.context.window > 2000
    ) {
      fail(file, `${label}.context must carry 1-32 keywords and a window of 1-2000`);
    } else {
      checkUnknownKeys(file, `${label}.context`, rule.context, new Set(['keywords', 'window']));
    }
  }
  if (rule.allowlist !== undefined && !isStringArray(rule.allowlist, 0, 100, 1, 256)) {
    fail(file, `${label}.allowlist must be at most 100 values of 1-256 characters`);
  }
  if (rule.examples !== undefined) {
    if (
      !isRecord(rule.examples) ||
      !isStringArray(rule.examples.positive, 1, 20, 1, 512) ||
      !isStringArray(rule.examples.negative, 1, 20, 1, 512)
    ) {
      fail(file, `${label}.examples must carry 1-20 positive and 1-20 negative strings`);
    } else {
      checkUnknownKeys(file, `${label}.examples`, rule.examples, new Set(['positive', 'negative']));
    }
  }
}

function validatePack(file, pack) {
  if (!isRecord(pack)) {
    fail(file, 'pack is not an object');
    return false;
  }
  checkUnknownKeys(file, 'pack', pack, PACK_KEYS);
  if (pack.schemaVersion !== 2) fail(file, 'schemaVersion must be 2');
  if (typeof pack.packId !== 'string' || !PACK_ID.test(pack.packId)) {
    fail(file, 'packId is not a valid pack id');
  }
  checkVersion(file, 'packVersion', pack.packVersion);
  if (!isString(pack.publisher, 1, 200)) fail(file, 'publisher must be 1-200 characters');
  if (pack.tenantId !== undefined && !isString(pack.tenantId, 1, 200)) {
    fail(file, 'tenantId must be 1-200 characters');
  }
  if (typeof pack.createdAt !== 'string' || Number.isNaN(Date.parse(pack.createdAt))) {
    fail(file, 'createdAt must be an ISO date-time');
  }
  checkVersion(file, 'minExtensionVersion', pack.minExtensionVersion);
  if (typeof pack.keyId !== 'string' || !KEY_ID.test(pack.keyId)) {
    fail(file, 'keyId is not a valid key id');
  }
  if (!Array.isArray(pack.rules) || pack.rules.length < 1) {
    fail(file, 'rules must be a non-empty array');
    return false;
  }
  if (pack.rules.length > MAX_RULES) {
    fail(file, `rules has ${pack.rules.length} entries; the limit is ${MAX_RULES}`);
  }
  const ids = new Set();
  pack.rules.forEach((rule, index) => {
    checkRule(file, index, rule);
    if (isRecord(rule) && typeof rule.id === 'string') {
      if (ids.has(rule.id)) fail(file, `duplicate rule id "${rule.id}"`);
      ids.add(rule.id);
    }
  });
  return true;
}

function validateLegacy(file, pack) {
  if (!isRecord(pack) || !Array.isArray(pack.rules)) {
    fail(file, 'legacy pack must be an object with a rules array');
    return;
  }
  if (pack.rules.length > MAX_RULES) {
    fail(file, `legacy pack has ${pack.rules.length} rules; the limit is ${MAX_RULES}`);
  }
  pack.rules.forEach((rule, index) => {
    const label = `rules[${index}]`;
    if (!isRecord(rule)) {
      fail(file, `${label} is not an object`);
      return;
    }
    if (typeof rule.id !== 'string' || rule.id.length === 0) {
      fail(file, `${label}.id must be a non-empty string`);
    }
    if (!isString(rule.pattern, 1, MAX_PATTERN)) {
      fail(file, `${label}.pattern must be 1-${MAX_PATTERN} characters`);
    }
    if (!ENTITY_TYPES.has(rule.entityType)) {
      fail(file, `${label}.entityType is not a supported company-secret type`);
    }
    if (typeof rule.replacementTemplate !== 'string') {
      fail(file, `${label}.replacementTemplate must be a string`);
    }
    if (typeof rule.priority !== 'number' || !Number.isFinite(rule.priority)) {
      fail(file, `${label}.priority must be a finite number`);
    }
    if (typeof rule.enabled !== 'boolean') {
      fail(file, `${label}.enabled must be a boolean`);
    }
  });
}

function readJson(file) {
  const bytes = fs.readFileSync(file);
  return { bytes, json: JSON.parse(bytes.toString('utf8')) };
}

function checkSchema() {
  if (!fs.existsSync(SCHEMA_PATH)) {
    fail(SCHEMA_PATH, 'schema file is missing');
    return;
  }
  let schema;
  try {
    schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  } catch (error) {
    fail(SCHEMA_PATH, `schema is not valid JSON: ${error.message}`);
    return;
  }
  const required = new Set(schema.required ?? []);
  for (const field of PACK_KEYS) {
    if (field === 'tenantId') continue;
    if (!required.has(field)) fail(SCHEMA_PATH, `schema does not require "${field}"`);
  }
  if (schema.properties?.schemaVersion?.const !== 2) {
    fail(SCHEMA_PATH, 'schema does not pin schemaVersion to 2');
  }
  if (schema.$defs?.rule?.properties?.pattern?.maxLength !== MAX_PATTERN) {
    fail(SCHEMA_PATH, `schema pattern maxLength must be ${MAX_PATTERN}`);
  }
  if (schema.$defs?.rule?.properties?.entityType?.enum?.length !== ENTITY_TYPES.size) {
    fail(SCHEMA_PATH, 'schema entityType enum does not name the four company-secret types');
  }
}

function checkFixtureBuckets() {
  const legacyPath = path.join(FIXTURES, 'legacy.json');
  const signedPath = path.join(FIXTURES, 'v2-signed.json');
  const unsignedPath = path.join(FIXTURES, 'v2-unsigned.json');
  const tamperedPath = path.join(FIXTURES, 'tampered.json');
  const malformedPath = path.join(FIXTURES, 'malformed.json');
  const overLimitPath = path.join(FIXTURES, 'over-limit.json');
  const signaturePath = path.join(FIXTURES, 'v2-signed.sig');
  const keyPath = path.join(FIXTURES, 'keys/fixture-1.pub');

  for (const file of [
    legacyPath,
    signedPath,
    unsignedPath,
    tamperedPath,
    malformedPath,
    overLimitPath,
    signaturePath,
    keyPath,
  ]) {
    if (!fs.existsSync(file)) fail(file, 'fixture is missing');
  }
  if (errors.length > 0) return;

  try {
    validateLegacy(legacyPath, readJson(legacyPath).json);
  } catch (error) {
    fail(legacyPath, `is not valid JSON: ${error.message}`);
  }

  let signedBytes = null;
  try {
    const { bytes, json } = readJson(signedPath);
    signedBytes = bytes;
    validatePack(signedPath, json);
  } catch (error) {
    fail(signedPath, `is not valid JSON: ${error.message}`);
  }

  try {
    const { json } = readJson(unsignedPath);
    validatePack(unsignedPath, json);
    if (fs.existsSync(path.join(FIXTURES, 'v2-unsigned.sig'))) {
      fail(unsignedPath, 'unsigned fixture must not have a signature file');
    }
  } catch (error) {
    fail(unsignedPath, `is not valid JSON: ${error.message}`);
  }

  try {
    const { bytes, json } = readJson(tamperedPath);
    validatePack(tamperedPath, json);
    if (signedBytes && bytes.equals(signedBytes)) {
      fail(tamperedPath, 'tampered fixture is byte-identical to the signed pack');
    }
  } catch (error) {
    fail(tamperedPath, `is not valid JSON: ${error.message}`);
  }

  try {
    readJson(malformedPath);
    fail(malformedPath, 'malformed fixture unexpectedly parses');
  } catch {
    // Expected: this fixture exists to prove the reader rejects bad JSON.
  }

  try {
    const { json } = readJson(overLimitPath);
    if (!Array.isArray(json.rules) || json.rules.length <= MAX_RULES) {
      fail(overLimitPath, `over-limit fixture must declare more than ${MAX_RULES} rules`);
    }
  } catch (error) {
    fail(overLimitPath, `is not valid JSON: ${error.message}`);
  }

  // Signature: base64, 64 bytes, and valid for the signed bytes under the
  // committed fixture key. Tampered bytes must fail the same check.
  const signature = Buffer.from(fs.readFileSync(signaturePath, 'utf8').trim(), 'base64');
  if (signature.length !== 64) fail(signaturePath, 'signature is not 64 bytes');
  const publicKey = fs.readFileSync(keyPath, 'utf8');
  if (signedBytes && signature.length === 64) {
    const verified = crypto.verify(null, signedBytes, publicKey, signature);
    if (!verified) fail(signaturePath, 'signature does not verify the signed pack');
    const tamperedBytes = fs.readFileSync(tamperedPath);
    if (crypto.verify(null, tamperedBytes, publicKey, signature)) {
      fail(tamperedPath, 'tampered bytes unexpectedly verify');
    }
  }
}

function checkStarterPack() {
  if (!fs.existsSync(STARTER)) {
    console.log('  starter pack not present yet (C2 will add it)');
    return;
  }
  try {
    const { bytes, json } = readJson(STARTER);
    if (bytes.length > MAX_PACK_BYTES) {
      fail(STARTER, `pack exceeds ${MAX_PACK_BYTES} bytes`);
    }
    if (!validatePack(STARTER, json)) return;
    const enabled = json.rules.filter((rule) => rule.enabled);
    if (enabled.length !== 10) {
      fail(STARTER, `starter pack must enable exactly 10 rules, found ${enabled.length}`);
    }
    checkStarterSignature(bytes, json);
  } catch (error) {
    fail(STARTER, `is not valid JSON: ${error.message}`);
  }
}

// The starter pack ships signed. A byte edit without re-signing must fail the
// gate; the host would reject the same pack at install time.
function checkStarterSignature(bytes, pack) {
  const signaturePath = path.join(ROOT, 'packs/starter/company-secrets.sig');
  const trustedKeyPath = path.join(ROOT, 'native-messaging-host/trusted-keys', `${pack.keyId}.pub`);
  if (!fs.existsSync(signaturePath)) {
    fail(STARTER, 'starter pack must ship its detached .sig');
    return;
  }
  if (!fs.existsSync(trustedKeyPath)) {
    fail(trustedKeyPath, `no trusted public key for keyId "${pack.keyId}"`);
    return;
  }
  const signature = Buffer.from(fs.readFileSync(signaturePath, 'utf8').trim(), 'base64');
  if (signature.length !== 64) {
    fail(signaturePath, 'signature is not 64 bytes');
    return;
  }
  if (!crypto.verify(null, bytes, fs.readFileSync(trustedKeyPath, 'utf8'), signature)) {
    fail(signaturePath, 'signature does not verify the starter pack bytes');
  }
}

console.log('> Company Secrets pack contract');
checkSchema();
checkFixtureBuckets();
checkStarterPack();

if (errors.length > 0) {
  console.error(`\nCompany Secrets pack check failed with ${errors.length} problem(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exitCode = 1;
} else {
  console.log('  schema, fixtures, and starter pack are contract-valid (signature verified)');
}
