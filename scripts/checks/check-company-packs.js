#!/usr/bin/env node
'use strict';

/**
 * Company Secrets pack contract gate.
 *
 * Structural validation, signature verification, and fixture buckets for the
 * signed pack artifact. The JSON-Schema subset used by the pack contract is
 * implemented here directly: a gate that needs a new runtime dependency is a
 * gate that will be skipped.
 *
 * Run: node scripts/checks/check-company-packs.js
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const SCHEMA_PATH = path.join(ROOT, 'packs/schema/company-secrets.schema.json');
const STARTER_PACK = path.join(ROOT, 'packs/starter/company-secrets.json');
// The signature sits next to the pack under the name the host looks for.
const STARTER_SIGNATURE = `${STARTER_PACK}.sig`;
const FIXTURES = path.join(ROOT, 'packs/fixtures');
const FIXTURE_KEY = path.join(FIXTURES, 'keys/fixture-1.pub');
const TRUSTED_KEYS = path.join(ROOT, 'native-messaging-host/trusted-keys');
const REVOCATIONS = path.join(TRUSTED_KEYS, 'revoked.json');

const LIMITS = Object.freeze({
  packBytes: 4 * 1024 * 1024,
  rules: 1000,
  pattern: 512,
});

const ERROR_CODES = Object.freeze({
  MISSING: 'PACK_SIGNATURE_MISSING',
  INVALID: 'PACK_SIGNATURE_INVALID',
  KEY_UNKNOWN: 'PACK_KEY_UNKNOWN',
  REVOKED: 'PACK_REVOKED',
  UNSUPPORTED: 'PACK_UNSUPPORTED',
  MALFORMED: 'PACK_MALFORMED',
});

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resolveRef(root, ref) {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) {
    throw new Error(`unsupported schema reference ${JSON.stringify(ref)}`);
  }
  return ref
    .slice(2)
    .split('/')
    .reduce((node, part) => (node === undefined ? undefined : node[part]), root);
}

/** Validate a value against the JSON-Schema subset the pack contract uses. */
function validateAgainstSchema(value, schema, root = schema, at = '$') {
  if (schema.$ref !== undefined) {
    return validateAgainstSchema(value, resolveRef(root, schema.$ref), root, at);
  }

  const errors = [];
  if ('const' in schema && value !== schema.const) {
    errors.push(`${at} must be ${JSON.stringify(schema.const)}`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    errors.push(`${at} must be one of ${schema.enum.join(', ')}`);
  }

  if (schema.type !== undefined) {
    const matches =
      schema.type === 'integer'
        ? Number.isInteger(value)
        : Array.isArray(value)
          ? schema.type === 'array'
          : value === null
            ? schema.type === 'null'
            : typeof value === schema.type;
    if (!matches) {
      errors.push(`${at} must be a ${schema.type}`);
      return errors;
    }
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${at} must be at least ${schema.minLength} characters`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${at} must be at most ${schema.maxLength} characters`);
    }
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${at} does not match ${schema.pattern}`);
    }
    if (schema.format === 'date-time' && Number.isNaN(Date.parse(value))) {
      errors.push(`${at} must be an ISO date-time`);
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${at} must be >= ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${at} must be <= ${schema.maximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${at} must have at least ${schema.minItems} items`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${at} must have at most ${schema.maxItems} items`);
    }
    if (schema.items !== undefined) {
      value.forEach((item, index) => {
        errors.push(...validateAgainstSchema(item, schema.items, root, `${at}[${index}]`));
      });
    }
  }

  if (isRecord(value)) {
    for (const key of schema.required ?? []) {
      if (!(key in value)) errors.push(`${at}.${key} is required`);
    }
    const properties = schema.properties ?? {};
    for (const [key, property] of Object.entries(properties)) {
      if (key in value) {
        errors.push(...validateAgainstSchema(value[key], property, root, `${at}.${key}`));
      }
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!(key in properties)) errors.push(`${at}.${key} is not allowed`);
      }
    }
  }

  return errors;
}

/** Limits the schema cannot express (file size) and a duplicate of the count
 * and pattern limits so a schema edit cannot silently drop them. */
function packLimitErrors(pack, bytes) {
  const errors = [];
  if (bytes && bytes.length > LIMITS.packBytes) {
    errors.push(`pack is ${bytes.length} bytes; limit is ${LIMITS.packBytes}`);
  }
  if (!isRecord(pack) || !Array.isArray(pack.rules)) return errors;
  if (pack.rules.length > LIMITS.rules) {
    errors.push(`pack has ${pack.rules.length} rules; limit is ${LIMITS.rules}`);
  }
  pack.rules.forEach((rule, index) => {
    if (isRecord(rule) && typeof rule.pattern === 'string' && rule.pattern.length > LIMITS.pattern) {
      errors.push(
        `rules[${index}].pattern is ${rule.pattern.length} characters; limit is ${LIMITS.pattern}`,
      );
    }
  });
  // JSON Schema cannot express uniqueness. The extension rejects duplicate
  // IDs, so the gate must catch them before signing.
  const seenIds = new Set();
  pack.rules.forEach((rule, index) => {
    if (!isRecord(rule) || typeof rule.id !== 'string') return;
    if (seenIds.has(rule.id)) {
      errors.push(`rules[${index}].id is duplicated (${rule.id})`);
    }
    seenIds.add(rule.id);
  });
  return errors;
}

/** First extension build whose matcher enforces context and allowlist. */
const FEATURE_MIN_EXTENSION_VERSION = '0.6.0';

function versionAtLeast(actual, required) {
  const parse = (value) => String(value).split('.').map((part) => Number.parseInt(part, 10) || 0);
  const left = parse(actual);
  const right = parse(required);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return true;
}

/**
 * A pack that uses context or allowlist must declare a minExtensionVersion at
 * or above the first enforcing build. An older extension silently drops the
 * fields and would apply the rule without its narrowing; the floor makes the
 * version gate refuse the pack instead.
 */
function featureFloorErrors(pack) {
  if (!isRecord(pack) || !Array.isArray(pack.rules)) return [];
  const usesFeature = pack.rules.some(
    (rule) => isRecord(rule) && (('context' in rule) || ('allowlist' in rule)),
  );
  if (!usesFeature) return [];
  if (
    typeof pack.minExtensionVersion !== 'string'
    || !versionAtLeast(pack.minExtensionVersion, FEATURE_MIN_EXTENSION_VERSION)
  ) {
    return [
      `pack uses context/allowlist, so minExtensionVersion must be at least ${FEATURE_MIN_EXTENSION_VERSION}`,
    ];
  }
  return [];
}

/**
 * Semantic authoring gate: every positive example must match the rule's
 * pattern and no negative example may. The Rust engine stays authoritative
 * at runtime; this check exists so a rule that does not do what its author
 * documented fails the gate instead of shipping.
 */
function exampleErrors(pack) {
  if (!isRecord(pack) || !Array.isArray(pack.rules)) return [];
  const errors = [];
  pack.rules.forEach((rule, index) => {
    if (!isRecord(rule) || rule.examples === undefined || typeof rule.pattern !== 'string') return;
    if (!isRecord(rule.examples)) return;
    let regex;
    try {
      regex = new RegExp(rule.pattern);
    } catch {
      return; // pattern syntax is a schema and host concern
    }
    const positives = Array.isArray(rule.examples.positive) ? rule.examples.positive : [];
    positives.forEach((example, position) => {
      if (typeof example === 'string' && !regex.test(example)) {
        errors.push(`rules[${index}].examples.positive[${position}] does not match the pattern`);
      }
    });
    const negatives = Array.isArray(rule.examples.negative) ? rule.examples.negative : [];
    negatives.forEach((example, position) => {
      if (typeof example === 'string' && regex.test(example)) {
        errors.push(`rules[${index}].examples.negative[${position}] matches the pattern`);
      }
    });
  });
  return errors;
}

/** An example written as TSV documents a table paste (ADR 0012 §3). */
const CELL_BOUNDARY = /[\t\n\r]/;

/** Cells of a TSV-shaped example, in the cell mode's scan order. */
function exampleCells(example) {
  return example.split(/[\t\n\r]+/).filter((cell) => cell !== '');
}

/**
 * Cell-semantics gate (ADR 0012 §3/§4): a company rule runs per table cell and
 * never over the flow text, so a positive example written as TSV has to match
 * inside one cell. A pattern that only matches across a cell boundary
 * documents flow-text behaviour; shipping it as "positive" would promise a
 * detection the cell mode cannot produce. That is an error, not a warning.
 */
function cellSemanticsErrors(pack) {
  if (!isRecord(pack) || !Array.isArray(pack.rules)) return [];
  const errors = [];
  pack.rules.forEach((rule, index) => {
    if (!isRecord(rule) || !isRecord(rule.examples) || typeof rule.pattern !== 'string') return;
    let regex;
    try {
      regex = new RegExp(rule.pattern);
    } catch {
      return; // pattern syntax is a schema and host concern
    }
    const positives = Array.isArray(rule.examples.positive) ? rule.examples.positive : [];
    positives.forEach((example, position) => {
      if (typeof example !== 'string' || !CELL_BOUNDARY.test(example)) return;
      if (!regex.test(example)) return;
      if (exampleCells(example).some((cell) => regex.test(cell))) return;
      errors.push(
        `rules[${index}].examples.positive[${position}] matches only across cell boundaries; `
          + 'the cell mode scans each cell alone (ADR 0012 §3)',
      );
    });
  });
  return errors;
}

function loadSchema() {
  return JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
}

/** Schema plus documented limits. Returns human-readable errors. */
function validatePack(pack, { bytes } = {}) {
  const schema = loadSchema();
  return [...validateAgainstSchema(pack, schema), ...packLimitErrors(pack, bytes)];
}

/** Fingerprint: first 16 bytes of SHA-256 over the raw 32-byte Ed25519 key. */
function fingerprintOfPem(publicKey) {
  const key = typeof publicKey === 'string' ? crypto.createPublicKey(publicKey) : publicKey;
  if (key.type !== 'public' || key.asymmetricKeyType !== 'ed25519') {
    throw new Error(`expected an Ed25519 public key, got ${key.asymmetricKeyType ?? key.type}`);
  }
  const der = key.export({ type: 'spki', format: 'der' });
  return crypto.createHash('sha256').update(der.subarray(-32)).digest('hex').slice(0, 32);
}

/** Parse `PG-SIG-1 <keyId> <base64>` exactly as the Go host does. */
function parseSignature(text) {
  const fields = String(text).trim().split(/\s+/);
  if (fields.length !== 3 || fields[0] !== 'PG-SIG-1') {
    throw new Error('signature must be "PG-SIG-1 <keyId> <base64 signature>"');
  }
  const [, keyId, encoded] = fields;
  if (!/^[0-9a-f]{32}$/.test(keyId)) {
    throw new Error('signature key id must be 32 lowercase hex characters');
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new Error('signature is not valid base64');
  }
  const signature = Buffer.from(encoded, 'base64');
  if (signature.length !== 64) {
    throw new Error(`signature has ${signature.length} bytes, expected 64`);
  }
  return { keyId, signature };
}

function verifyDetached(packBytes, signatureText, publicKeyPem) {
  const { keyId, signature } = parseSignature(signatureText);
  const publicKey = crypto.createPublicKey(publicKeyPem);
  return {
    valid: crypto.verify(null, packBytes, publicKey, signature),
    keyId,
    fingerprint: fingerprintOfPem(publicKey),
  };
}

function rejection(code, detail) {
  return { status: 'reject', code, detail };
}

/**
 * Classify a pack exactly as the contract promises: accepted only when the
 * schema, limits, revocation state, and detached signature all hold.
 */
function classifyPack(packBytes, signatureText, { trustedKeys = {}, revoked = {} } = {}) {
  let pack;
  try {
    pack = JSON.parse(packBytes.toString('utf8'));
  } catch (error) {
    return rejection(ERROR_CODES.MALFORMED, `pack is not valid JSON: ${error.message}`);
  }
  if (!isRecord(pack)) {
    return rejection(ERROR_CODES.MALFORMED, 'pack is not a JSON object');
  }
  if (pack.schemaVersion === undefined && Array.isArray(pack.rules)) {
    return rejection(ERROR_CODES.UNSUPPORTED, 'legacy v1 pack has no pack metadata');
  }
  if (pack.schemaVersion !== 2) {
    return rejection(
      ERROR_CODES.UNSUPPORTED,
      `unsupported schemaVersion ${JSON.stringify(pack.schemaVersion)}`,
    );
  }

  const errors = [
    ...validatePack(pack, { bytes: packBytes }),
    ...exampleErrors(pack),
    ...cellSemanticsErrors(pack),
    ...featureFloorErrors(pack),
  ];
  if (errors.length > 0) return rejection(ERROR_CODES.MALFORMED, errors[0]);

  if ((revoked.keyIds ?? []).includes(pack.keyId)) {
    return rejection(ERROR_CODES.REVOKED, `key id ${pack.keyId} is revoked`);
  }
  if ((revoked.packIds ?? []).includes(pack.packId)) {
    return rejection(ERROR_CODES.REVOKED, `pack id ${pack.packId} is revoked`);
  }

  if (!signatureText) {
    return rejection(ERROR_CODES.MISSING, 'v2 pack has no detached signature');
  }

  let parsed;
  try {
    parsed = parseSignature(signatureText);
  } catch (error) {
    return rejection(ERROR_CODES.INVALID, error.message);
  }
  if (parsed.keyId !== pack.keyId) {
    return rejection(ERROR_CODES.INVALID, 'signature key id does not match the pack keyId');
  }
  const publicKeyPem = trustedKeys[parsed.keyId];
  if (!publicKeyPem) {
    return rejection(ERROR_CODES.KEY_UNKNOWN, `no trusted key for key id ${parsed.keyId}`);
  }
  if (!crypto.verify(null, packBytes, crypto.createPublicKey(publicKeyPem), parsed.signature)) {
    return rejection(ERROR_CODES.INVALID, 'signature does not verify the pack bytes');
  }

  return { status: 'accept', code: null, keyId: parsed.keyId, pack };
}

function loadTrustedKeys() {
  const keys = {};
  for (const file of fs.readdirSync(TRUSTED_KEYS).filter((name) => name.endsWith('.pub')).sort()) {
    const pem = fs.readFileSync(path.join(TRUSTED_KEYS, file), 'utf8');
    const fingerprint = fingerprintOfPem(pem);
    if (file !== `${fingerprint}.pub`) {
      throw new Error(`trusted key ${file} holds the key ${fingerprint}`);
    }
    keys[fingerprint] = pem;
  }
  return keys;
}

function loadRevocations() {
  if (!fs.existsSync(REVOCATIONS)) return { keyIds: [], packIds: [] };
  const parsed = JSON.parse(fs.readFileSync(REVOCATIONS, 'utf8'));
  if (!isRecord(parsed)) throw new Error('revoked.json must be a JSON object');
  for (const field of ['keyIds', 'packIds']) {
    const list = parsed[field];
    if (!Array.isArray(list) || list.some((entry) => typeof entry !== 'string')) {
      throw new Error(`revoked.json ${field} must be an array of strings`);
    }
  }
  for (const key of Object.keys(parsed)) {
    if (key !== 'keyIds' && key !== 'packIds') {
      throw new Error(`revoked.json has unknown field "${key}"`);
    }
  }
  return parsed;
}

function expectBucket(label, result, code) {
  if (result.status !== 'reject' || result.code !== code) {
    throw new Error(`${label} must be ${code}, got ${result.status}:${result.code} ${result.detail}`);
  }
  return `${code} (${result.detail})`;
}

function readFixture(name) {
  return fs.readFileSync(path.join(FIXTURES, name));
}

function fixtureTrustedKeys() {
  const pem = fs.readFileSync(FIXTURE_KEY, 'utf8');
  return { [fingerprintOfPem(pem)]: pem };
}

function main() {
  const steps = [];
  const step = (name, fn) => steps.push({ name, fn });

  step('pack schema is valid JSON', () => {
    loadSchema();
    return 'draft 2020-12 subset';
  });

  step('starter pack is schema-valid', () => {
    const bytes = fs.readFileSync(STARTER_PACK);
    const pack = JSON.parse(bytes.toString('utf8'));
    const errors = validatePack(pack, { bytes });
    if (errors.length > 0) throw new Error(errors[0]);
    return `${pack.rules.length} rules, ${bytes.length} bytes`;
  });

  step('starter pack declares exactly 10 enabled rules', () => {
    const pack = JSON.parse(fs.readFileSync(STARTER_PACK, 'utf8'));
    const enabled = pack.rules.filter((rule) => rule.enabled).length;
    if (enabled !== 10) throw new Error(`expected 10 enabled rules, found ${enabled}`);
    return '10 enabled';
  });

  step('starter keyId is the installed key fingerprint', () => {
    const pack = JSON.parse(fs.readFileSync(STARTER_PACK, 'utf8'));
    const keyPath = path.join(TRUSTED_KEYS, `${pack.keyId}.pub`);
    if (!fs.existsSync(keyPath)) throw new Error(`${path.basename(keyPath)} is missing`);
    const fingerprint = fingerprintOfPem(fs.readFileSync(keyPath, 'utf8'));
    if (pack.keyId !== fingerprint) {
      throw new Error(`pack keyId ${pack.keyId} does not match ${fingerprint}`);
    }
    return `${path.basename(keyPath)}`;
  });

  step('starter signature verifies over the exact pack bytes', () => {
    const pack = JSON.parse(fs.readFileSync(STARTER_PACK, 'utf8'));
    const keyPath = path.join(TRUSTED_KEYS, `${pack.keyId}.pub`);
    const result = verifyDetached(
      fs.readFileSync(STARTER_PACK),
      fs.readFileSync(STARTER_SIGNATURE, 'utf8'),
      fs.readFileSync(keyPath, 'utf8'),
    );
    if (!result.valid) throw new Error('signature does not verify');
    if (result.keyId !== pack.keyId) throw new Error('signature key id does not match the pack');
    if (result.fingerprint !== pack.keyId) throw new Error('signing key fingerprint mismatch');
    return result.keyId;
  });

  step('starter signature sits next to the pack under the host lookup name', () => {
    const hostPath = `${STARTER_PACK}.sig`;
    if (!fs.existsSync(hostPath)) throw new Error(`${path.basename(hostPath)} is missing`);
    if (!fs.readFileSync(hostPath).equals(fs.readFileSync(STARTER_SIGNATURE))) {
      throw new Error('the pack signature and the starter signature differ');
    }
    return path.basename(hostPath);
  });

  step('trusted key directory loads', () => {
    const keys = loadTrustedKeys();
    const count = Object.keys(keys).length;
    if (count === 0) throw new Error('no trusted keys found');
    return `${count} Ed25519 key(s)`;
  });

  step('revocation list is well-formed', () => {
    const revoked = loadRevocations();
    return `${revoked.keyIds.length} key id(s), ${revoked.packIds.length} pack id(s) revoked`;
  });

  step('fixture v2-signed pack is schema-valid', () => {
    const bytes = readFixture('v2-signed.json');
    const errors = validatePack(JSON.parse(bytes.toString('utf8')), { bytes });
    if (errors.length > 0) throw new Error(errors[0]);
    return '2 rules';
  });

  step('fixture signature verifies with the fixture public key', () => {
    const result = verifyDetached(
      readFixture('v2-signed.json'),
      readFixture('v2-signed.sig').toString('utf8'),
      fs.readFileSync(FIXTURE_KEY, 'utf8'),
    );
    if (!result.valid) throw new Error('signature does not verify');
    if (result.keyId !== result.fingerprint) {
      throw new Error('signature key id is not the public key fingerprint');
    }
    return result.keyId;
  });

  step('fixture pack keyId is the fixture key fingerprint', () => {
    const pack = JSON.parse(readFixture('v2-signed.json').toString('utf8'));
    const fingerprint = fingerprintOfPem(fs.readFileSync(FIXTURE_KEY, 'utf8'));
    if (pack.keyId !== fingerprint) {
      throw new Error(`pack keyId ${pack.keyId} does not match ${fingerprint}`);
    }
    return pack.keyId;
  });

  step('tampered fixture is rejected', () => {
    const result = classifyPack(
      readFixture('tampered.json'),
      readFixture('v2-signed.sig').toString('utf8'),
      { trustedKeys: fixtureTrustedKeys() },
    );
    return expectBucket('tampered.json', result, ERROR_CODES.INVALID);
  });

  step('unsigned fixture is rejected', () => {
    const result = classifyPack(readFixture('v2-unsigned.json'), null, {
      trustedKeys: fixtureTrustedKeys(),
    });
    return expectBucket('v2-unsigned.json', result, ERROR_CODES.MISSING);
  });

  step('legacy fixture is rejected', () => {
    const result = classifyPack(readFixture('legacy.json'), null, {
      trustedKeys: fixtureTrustedKeys(),
    });
    return expectBucket('legacy.json', result, ERROR_CODES.UNSUPPORTED);
  });

  step('malformed fixture is rejected', () => {
    const result = classifyPack(readFixture('malformed.json'), null, {
      trustedKeys: fixtureTrustedKeys(),
    });
    return expectBucket('malformed.json', result, ERROR_CODES.MALFORMED);
  });

  step('over-limit fixture is rejected', () => {
    const result = classifyPack(readFixture('over-limit.json'), null, {
      trustedKeys: fixtureTrustedKeys(),
    });
    return expectBucket('over-limit.json', result, ERROR_CODES.MALFORMED);
  });

  step('context and allowlist fixture is accepted', () => {
    const result = classifyPack(
      readFixture('context-allowlist.json'),
      readFixture('context-allowlist.sig').toString('utf8'),
      { trustedKeys: fixtureTrustedKeys() },
    );
    if (result.status !== 'accept') {
      throw new Error(`context-allowlist.json must be accepted, got ${result.status} ${result.detail}`);
    }
    return 'context narrows, allowlist suppresses';
  });

  step('feature packs must declare the minExtensionVersion floor', () => {
    const pack = JSON.parse(readFixture('context-allowlist.json').toString('utf8'));
    pack.minExtensionVersion = '0.5.0';
    const result = classifyPack(Buffer.from(JSON.stringify(pack)), null, {
      trustedKeys: fixtureTrustedKeys(),
    });
    return expectBucket('context-allowlist below the floor', result, ERROR_CODES.MALFORMED);
  });

  step('starter pack examples match their patterns', () => {
    const pack = JSON.parse(fs.readFileSync(STARTER_PACK, 'utf8'));
    const errors = exampleErrors(pack);
    if (errors.length > 0) throw new Error(errors[0]);
    const withExamples = pack.rules.filter((rule) => rule.examples).length;
    return `${withExamples} rules with examples`;
  });

  step('starter pack examples respect the cell boundaries', () => {
    const pack = JSON.parse(fs.readFileSync(STARTER_PACK, 'utf8'));
    const errors = cellSemanticsErrors(pack);
    if (errors.length > 0) throw new Error(errors[0]);
    return 'no TSV example matches only across cells';
  });

  step('bad-examples fixture fails the cell-semantics gate as an error', () => {
    const pack = JSON.parse(readFixture('bad-examples.json').toString('utf8'));
    const boundary = cellSemanticsErrors(pack).find((error) => error.includes('across cell boundaries'));
    if (!boundary) throw new Error('no cross-cell example was reported');
    // One offending rule alone must already be a hard MALFORMED rejection.
    const rule = pack.rules.find((entry) => entry.examples?.positive?.some((example) => /[\t\n]/.test(example)));
    if (!rule) throw new Error('fixture has no TSV example');
    const result = classifyPack(
      Buffer.from(JSON.stringify({ ...pack, rules: [rule] })),
      null,
      { trustedKeys: fixtureTrustedKeys() },
    );
    if (result.status !== 'reject' || result.code !== ERROR_CODES.MALFORMED) {
      throw new Error(`cross-cell example must be MALFORMED, got ${result.status}:${result.code}`);
    }
    if (!String(result.detail).includes('across cell boundaries')) {
      throw new Error(`rejection must name the cell boundaries, got ${result.detail}`);
    }
    return `${boundary.slice(0, 80)}… (isolated pack: ${result.code})`;
  });

  step('bad-examples fixture is rejected', () => {
    const result = classifyPack(readFixture('bad-examples.json'), null, {
      trustedKeys: fixtureTrustedKeys(),
    });
    return expectBucket('bad-examples.json', result, ERROR_CODES.MALFORMED);
  });

  let executed = 0;
  for (const { name, fn } of steps) {
    executed += 1;
    try {
      const detail = fn();
      process.stdout.write(`PASS ${name}${detail ? ` — ${detail}` : ''}\n`);
    } catch (error) {
      process.stderr.write(`FAIL ${name} — ${error.message}\n`);
      process.stderr.write(
        `\nCompany Secrets pack check stopped after ${executed}/${steps.length} checks.\n`,
      );
      process.exitCode = 1;
      return;
    }
  }
  process.stdout.write(`\nCompany Secrets pack checks passed (${executed} checks).\n`);
}

if (require.main === module) main();

module.exports = {
  FEATURE_MIN_EXTENSION_VERSION,
  LIMITS,
  ERROR_CODES,
  exampleErrors,
  cellSemanticsErrors,
  featureFloorErrors,
  validateAgainstSchema,
  validatePack,
  fingerprintOfPem,
  parseSignature,
  verifyDetached,
  classifyPack,
};
