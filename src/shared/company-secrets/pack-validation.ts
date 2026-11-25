import {
  COMPANY_SECRET_MAX_PATTERN_LENGTH,
  COMPANY_SECRET_MAX_RULES,
  COMPANY_SECRET_SEVERITIES,
  isCompanySecretEntityType,
  type CompanySecretsPackMeta,
  type CompanySecretsSignatureState,
} from '../protocol/company-secrets';

/**
 * Structural validation for the Company Secrets pack contract.
 *
 * This module has no runtime state and compiles no regexes: it answers "is this
 * document a pack the reader can trust structurally?" The reader and the
 * `check:company-packs` gate share it, so a fixture cannot be valid in CI and
 * invalid at install time.
 *
 * Validity here is not trust. A structurally valid pack still has to pass the
 * signature check before `signatureState` may become `verified`.
 */

export type CompanySecretsPackValidation =
  { ok: true; errors: [] } | { ok: false; errors: string[] };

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

const SIGNATURE_STATES: readonly CompanySecretsSignatureState[] = [
  'verified',
  'unsigned-legacy',
  'invalid',
  'unknown',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown, min: number, max: number): value is string {
  return typeof value === 'string' && value.length >= min && value.length <= max;
}

function isStringArray(
  value: unknown,
  minItems: number,
  maxItems: number,
  minLength: number,
  maxLength: number,
): value is string[] {
  return (
    Array.isArray(value) &&
    value.length >= minItems &&
    value.length <= maxItems &&
    value.every((entry) => isString(entry, minLength, maxLength))
  );
}

function unknownKeys(value: Record<string, unknown>, allowed: Set<string>): string[] {
  return Object.keys(value).filter((key) => !allowed.has(key));
}

function validateRule(rule: unknown, index: number, errors: string[]): void {
  const label = `rules[${index}]`;
  if (!isRecord(rule)) {
    errors.push(`${label} is not an object`);
    return;
  }
  for (const key of unknownKeys(rule, RULE_KEYS)) {
    errors.push(`${label} has unknown field "${key}"`);
  }
  if (!isString(rule.id, 1, 64) || !PACK_ID.test(rule.id)) {
    errors.push(`${label}.id is not a valid rule id`);
  }
  if (!isString(rule.name, 1, 120)) errors.push(`${label}.name must be 1-120 characters`);
  if (rule.description !== undefined && !isString(rule.description, 0, 1000)) {
    errors.push(`${label}.description must be at most 1,000 characters`);
  }
  if (!isString(rule.pattern, 1, COMPANY_SECRET_MAX_PATTERN_LENGTH)) {
    errors.push(`${label}.pattern must be 1-${COMPANY_SECRET_MAX_PATTERN_LENGTH} characters`);
  }
  if (!isCompanySecretEntityType(rule.entityType)) {
    errors.push(`${label}.entityType is not a supported company-secret type`);
  }
  if (rule.displayLabel !== undefined && !isString(rule.displayLabel, 1, 80)) {
    errors.push(`${label}.displayLabel must be 1-80 characters`);
  }
  if (rule.replacementTemplate !== undefined && !isString(rule.replacementTemplate, 0, 200)) {
    errors.push(`${label}.replacementTemplate must be at most 200 characters`);
  }
  if (
    typeof rule.priority !== 'number' ||
    !Number.isInteger(rule.priority) ||
    rule.priority < 0 ||
    rule.priority > 1000
  ) {
    errors.push(`${label}.priority must be an integer 0-1000`);
  }
  if (typeof rule.enabled !== 'boolean') errors.push(`${label}.enabled must be a boolean`);
  if (
    rule.severity !== undefined &&
    !(COMPANY_SECRET_SEVERITIES as readonly unknown[]).includes(rule.severity)
  ) {
    errors.push(`${label}.severity must be high, medium, or low`);
  }
  if (rule.context !== undefined) {
    const context = rule.context;
    if (
      !isRecord(context) ||
      !isStringArray(context.keywords, 1, 32, 1, 64) ||
      !Number.isInteger(context.window) ||
      (context.window as number) < 1 ||
      (context.window as number) > 2000
    ) {
      errors.push(`${label}.context must carry 1-32 keywords and a window of 1-2000`);
    } else {
      for (const key of unknownKeys(context, new Set(['keywords', 'window']))) {
        errors.push(`${label}.context has unknown field "${key}"`);
      }
    }
  }
  if (rule.allowlist !== undefined && !isStringArray(rule.allowlist, 0, 100, 1, 256)) {
    errors.push(`${label}.allowlist must be at most 100 values of 1-256 characters`);
  }
  if (rule.examples !== undefined) {
    const examples = rule.examples;
    if (
      !isRecord(examples) ||
      !isStringArray(examples.positive, 1, 20, 1, 512) ||
      !isStringArray(examples.negative, 1, 20, 1, 512)
    ) {
      errors.push(`${label}.examples must carry 1-20 positive and 1-20 negative strings`);
    } else {
      for (const key of unknownKeys(examples, new Set(['positive', 'negative']))) {
        errors.push(`${label}.examples has unknown field "${key}"`);
      }
    }
  }
}

/** Structural validation of a v2 pack. No regex compilation happens here. */
export function validateCompanySecretsPack(value: unknown): CompanySecretsPackValidation {
  const errors: string[] = [];
  if (!isRecord(value)) {
    return { ok: false, errors: ['pack is not an object'] };
  }
  for (const key of unknownKeys(value, PACK_KEYS)) {
    errors.push(`pack has unknown field "${key}"`);
  }
  if (value.schemaVersion !== 2) errors.push('schemaVersion must be 2');
  if (!isString(value.packId, 1, 64) || !PACK_ID.test(value.packId)) {
    errors.push('packId is not a valid pack id');
  }
  if (!isString(value.packVersion, 1, 64) || !VERSION.test(value.packVersion)) {
    errors.push('packVersion must be a semantic version');
  }
  if (!isString(value.publisher, 1, 200)) errors.push('publisher must be 1-200 characters');
  if (value.tenantId !== undefined && !isString(value.tenantId, 1, 200)) {
    errors.push('tenantId must be 1-200 characters');
  }
  if (typeof value.createdAt !== 'string' || Number.isNaN(Date.parse(value.createdAt))) {
    errors.push('createdAt must be an ISO date-time');
  }
  if (!isString(value.minExtensionVersion, 1, 64) || !VERSION.test(value.minExtensionVersion)) {
    errors.push('minExtensionVersion must be a semantic version');
  }
  if (!isString(value.keyId, 1, 64) || !KEY_ID.test(value.keyId)) {
    errors.push('keyId is not a valid key id');
  }
  if (!Array.isArray(value.rules) || value.rules.length < 1) {
    errors.push('rules must be a non-empty array');
  } else {
    if (value.rules.length > COMPANY_SECRET_MAX_RULES) {
      errors.push(
        `rules has ${value.rules.length} entries; the limit is ${COMPANY_SECRET_MAX_RULES}`,
      );
    }
    const ids = new Set<string>();
    value.rules.forEach((rule, index) => {
      validateRule(rule, index, errors);
      if (isRecord(rule) && typeof rule.id === 'string') {
        if (ids.has(rule.id)) errors.push(`duplicate rule id "${rule.id}"`);
        ids.add(rule.id);
      }
    });
  }
  return errors.length === 0 ? { ok: true, errors: [] } : { ok: false, errors };
}

/**
 * Normalize the metadata block a host returns alongside its rules. The host
 * may be older than the extension, so a missing or partial block becomes
 * `null` rather than failing the whole sync.
 */
export function normalizeCompanySecretsPackMeta(value: unknown): CompanySecretsPackMeta | null {
  if (!isRecord(value)) return null;
  const {
    schemaVersion,
    packId,
    packVersion,
    publisher,
    tenantId,
    createdAt,
    minExtensionVersion,
    keyId,
    signatureState,
  } = value;
  if (schemaVersion !== 1 && schemaVersion !== 2) return null;
  if (!isString(packId, 1, 64)) return null;
  if (!isString(packVersion, 1, 64)) return null;
  if (!isString(publisher, 0, 200)) return null;
  if (tenantId !== undefined && !isString(tenantId, 1, 200)) return null;
  if (!isString(createdAt, 0, 64)) return null;
  if (!isString(minExtensionVersion, 0, 64)) return null;
  if (!isString(keyId, 0, 64)) return null;
  if (!SIGNATURE_STATES.includes(signatureState as CompanySecretsSignatureState)) return null;

  return {
    schemaVersion,
    packId,
    packVersion,
    publisher,
    ...(tenantId !== undefined ? { tenantId } : {}),
    createdAt,
    minExtensionVersion,
    keyId,
    signatureState: signatureState as CompanySecretsSignatureState,
  };
}

const CORE_VERSION = /^(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/;

function coreVersion(value: string): [number, number, number] | null {
  const match = CORE_VERSION.exec(value);
  if (match === null) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Whether `extensionVersion` satisfies a pack's `minExtensionVersion`.
 *
 * Only the numeric core is compared; a prerelease tag on either side is
 * treated as the same core. That is the conservative direction for a minimum:
 * a `0.6.0` extension satisfies a `0.6.0-beta` requirement, while a pack that
 * requires `0.6.1` is still rejected. An unparseable extension version returns
 * true because the packaged manifest is trusted and a malformed value must not
 * silently disable managed rules; an unparseable minimum fails closed.
 */
export function meetsMinExtensionVersion(minVersion: string, extensionVersion: string): boolean {
  const current = coreVersion(extensionVersion);
  if (current === null) return true;
  const minimum = coreVersion(minVersion);
  if (minimum === null) return false;
  for (let index = 0; index < 3; index += 1) {
    if (current[index] !== minimum[index]) return current[index] > minimum[index];
  }
  return true;
}
