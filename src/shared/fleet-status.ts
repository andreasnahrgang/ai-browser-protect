/**
 * Redacted fleet-status snapshot.
 *
 * The snapshot is written to a local file by the native host so an MDM tool can
 * read version, policy, rule-sync, and signature state. It must never contain
 * prompts, responses, original PII, URLs, rule patterns, vault data, or free
 * text. Only fixed enums, counts, timestamps, hashes, and version strings are
 * allowed.
 */

export const FLEET_STATUS_SCHEMA_VERSION = 1;
export const FLEET_STATUS_KEY = 'pg_fleet_status';
export const FLEET_STATUS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type FleetPolicySource = 'managed' | 'signed' | 'local';
export type FleetRuleSyncSource = 'intune' | 'cache' | 'none';

export interface FleetStatusSnapshot {
  schemaVersion: number;
  generatedAt: number;
  extensionVersion: string;
  hostVersion: string | null;
  policySource: FleetPolicySource;
  policyHash: string;
  policyLockedFields: number;
  policyErrors: number;
  companyRulesEnabled: boolean;
  rulesSchemaVersion: number | null;
  rulesCount: number;
  rulesSkipped: number;
  rulesKeyId: string | null;
  signatureValid: boolean;
  signatureRequired: boolean;
  lastRulesSyncAt: number | null;
  lastRulesSyncSuccess: boolean | null;
  lastRulesSyncSource: FleetRuleSyncSource;
  lastSuccessfulRulesSyncAt: number | null;
  protectionEnabled: boolean;
  failClosed: boolean;
}

export type FleetStatusInput = FleetStatusSnapshot;

export class FleetStatusValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FleetStatusValidationError';
  }
}

const MAX_RULES = 5000;
const MAX_POLICY_FIELDS = 200;
const VERSION_PATTERN = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$/;
const HASH_PATTERN = /^[0-9a-f]{0,64}$/;
const KEY_ID_PATTERN = /^[0-9a-f]{32}$/;

function fail(message: string): never {
  throw new FleetStatusValidationError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCount(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
}

function optionalTimestamp(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value > 0);
}

function optionalVersion(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && VERSION_PATTERN.test(value));
}

function optionalBoolean(value: unknown): value is boolean | null {
  return value === null || typeof value === 'boolean';
}

function optionalKeyId(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && KEY_ID_PATTERN.test(value));
}

/**
 * Canonical JSON with sorted object keys. FNV-1a is used as a change detector,
 * not as a security hash; the output is never used for authentication.
 */
export function canonicalize(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`;
  }
  if (isRecord(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function hashPolicy(value: unknown): string {
  const text = canonicalize(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Strict whitelist. Unknown fields are dropped, so a caller cannot smuggle
 * content into the file by adding extra properties.
 */
export function validateFleetStatus(raw: unknown): FleetStatusSnapshot {
  if (!isRecord(raw)) fail('status must be an object');
  if (raw.schemaVersion !== FLEET_STATUS_SCHEMA_VERSION) fail('unsupported schemaVersion');
  if (!optionalTimestamp(raw.generatedAt) || raw.generatedAt === null) fail('generatedAt is invalid');
  if (typeof raw.extensionVersion !== 'string' || !VERSION_PATTERN.test(raw.extensionVersion)) {
    fail('extensionVersion is invalid');
  }
  if (!optionalVersion(raw.hostVersion)) fail('hostVersion is invalid');
  if (raw.policySource !== 'managed' && raw.policySource !== 'signed' && raw.policySource !== 'local') {
    fail('policySource is invalid');
  }
  if (typeof raw.policyHash !== 'string' || !HASH_PATTERN.test(raw.policyHash)) fail('policyHash is invalid');
  if (!isCount(raw.policyLockedFields, MAX_POLICY_FIELDS)) fail('policyLockedFields is invalid');
  if (!isCount(raw.policyErrors, MAX_POLICY_FIELDS)) fail('policyErrors is invalid');
  if (typeof raw.companyRulesEnabled !== 'boolean') fail('companyRulesEnabled is invalid');
  if (
    raw.rulesSchemaVersion !== null
    && (typeof raw.rulesSchemaVersion !== 'number'
      || !Number.isInteger(raw.rulesSchemaVersion)
      || raw.rulesSchemaVersion < 1
      || raw.rulesSchemaVersion > 2)
  ) {
    fail('rulesSchemaVersion is invalid');
  }
  if (!isCount(raw.rulesCount, MAX_RULES)) fail('rulesCount is invalid');
  if (!isCount(raw.rulesSkipped, MAX_RULES)) fail('rulesSkipped is invalid');
  if (!optionalKeyId(raw.rulesKeyId)) fail('rulesKeyId is invalid');
  if (typeof raw.signatureValid !== 'boolean') fail('signatureValid is invalid');
  if (typeof raw.signatureRequired !== 'boolean') fail('signatureRequired is invalid');
  if (!optionalTimestamp(raw.lastRulesSyncAt)) fail('lastRulesSyncAt is invalid');
  if (!optionalBoolean(raw.lastRulesSyncSuccess)) fail('lastRulesSyncSuccess is invalid');
  if (
    raw.lastRulesSyncSource !== 'intune'
    && raw.lastRulesSyncSource !== 'cache'
    && raw.lastRulesSyncSource !== 'none'
  ) {
    fail('lastRulesSyncSource is invalid');
  }
  if (!optionalTimestamp(raw.lastSuccessfulRulesSyncAt)) fail('lastSuccessfulRulesSyncAt is invalid');
  if (typeof raw.protectionEnabled !== 'boolean') fail('protectionEnabled is invalid');
  if (typeof raw.failClosed !== 'boolean') fail('failClosed is invalid');

  return {
    schemaVersion: FLEET_STATUS_SCHEMA_VERSION,
    generatedAt: raw.generatedAt,
    extensionVersion: raw.extensionVersion,
    hostVersion: raw.hostVersion,
    policySource: raw.policySource,
    policyHash: raw.policyHash,
    policyLockedFields: raw.policyLockedFields,
    policyErrors: raw.policyErrors,
    companyRulesEnabled: raw.companyRulesEnabled,
    rulesSchemaVersion: raw.rulesSchemaVersion,
    rulesCount: raw.rulesCount,
    rulesSkipped: raw.rulesSkipped,
    rulesKeyId: raw.rulesKeyId,
    signatureValid: raw.signatureValid,
    signatureRequired: raw.signatureRequired,
    lastRulesSyncAt: raw.lastRulesSyncAt,
    lastRulesSyncSuccess: raw.lastRulesSyncSuccess,
    lastRulesSyncSource: raw.lastRulesSyncSource,
    lastSuccessfulRulesSyncAt: raw.lastSuccessfulRulesSyncAt,
    protectionEnabled: raw.protectionEnabled,
    failClosed: raw.failClosed,
  };
}

export function buildFleetStatus(input: FleetStatusInput): FleetStatusSnapshot {
  return validateFleetStatus(input);
}

export function isFleetStatusStale(
  snapshot: Pick<FleetStatusSnapshot, 'generatedAt'>,
  now = Date.now(),
  maxAgeMs = FLEET_STATUS_MAX_AGE_MS,
): boolean {
  if (!Number.isFinite(snapshot.generatedAt) || snapshot.generatedAt <= 0) return true;
  return now - snapshot.generatedAt > maxAgeMs;
}
