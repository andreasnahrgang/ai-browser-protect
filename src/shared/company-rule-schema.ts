/**
 * Company rule bundle schema v2 and the v1 -> v2 migration.
 *
 * v1 was a bare `{ rules: [...] }` file (or, in managed policy, a rules array)
 * with no schema marker. v2 wraps the same rule objects in an explicit
 * envelope:
 *
 *   { "schemaVersion": 2, "rules": [...] }
 *
 * Rules may carry optional `description`, `tags`, `customEntityType` and
 * `severity` in v2. They are metadata only; they do not change matching.
 */

import {
  isCompanySecretSeverity,
  type CompanyRuleContext,
  type CompanySecretRule,
} from './company-secrets';
import { isValidCustomEntityType } from './custom-entity-types';
import {
  CompanyRuleBundleError,
  validateCompanyRuleBundle,
} from './company-rule-bundle';

export const COMPANY_RULE_SCHEMA_VERSION = 2;
export const LEGACY_COMPANY_RULE_SCHEMA_VERSION = 1;

export interface CompanyRuleBundleV2 {
  schemaVersion: 2;
  rules: CompanySecretRule[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readVersion(value: unknown): number {
  if (value === undefined || value === null) return LEGACY_COMPANY_RULE_SCHEMA_VERSION;
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new CompanyRuleBundleError(['schemaVersion must be an integer.'], []);
  }
  return value;
}

/**
 * Accept a v1 or v2 bundle and return a normalized v2 bundle.
 *
 * v1 input: `{ rules: [...] }` or a bare rules array.
 * v2 input: `{ schemaVersion: 2, rules: [...] }`.
 * Unknown/newer versions are rejected; there is no silent downgrade.
 */
export function normalizeCompanyRuleBundle(input: unknown): CompanyRuleBundleV2 {
  let version: number;
  let rawRules: unknown;

  if (Array.isArray(input)) {
    version = LEGACY_COMPANY_RULE_SCHEMA_VERSION;
    rawRules = input;
  } else if (isRecord(input)) {
    version = readVersion(input.schemaVersion);
    rawRules = input.rules;
  } else {
    throw new CompanyRuleBundleError(['Rule bundle must be an object or an array.'], []);
  }

  if (version !== LEGACY_COMPANY_RULE_SCHEMA_VERSION && version !== COMPANY_RULE_SCHEMA_VERSION) {
    throw new CompanyRuleBundleError([`Unsupported company rule schemaVersion ${version}.`], []);
  }
  if (!Array.isArray(rawRules)) {
    throw new CompanyRuleBundleError(['Rule bundle must contain a rules array.'], []);
  }

  const rules: CompanySecretRule[] = rawRules.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new CompanyRuleBundleError([`rules[${index}] must be an object.`], []);
    }
    if (typeof raw.id !== 'string' || raw.id.length === 0) {
      throw new CompanyRuleBundleError([`rules[${index}].id must be a non-empty string.`], []);
    }
    if (typeof raw.pattern !== 'string' || raw.pattern.length === 0) {
      throw new CompanyRuleBundleError([`rules[${index}].pattern must be a non-empty string.`], []);
    }
    if (
      raw.entityType !== 'PROJECT_CODE'
      && raw.entityType !== 'TICKET_ID'
      && raw.entityType !== 'INTERNAL_REF'
      && raw.entityType !== 'CUSTOM_SECRET'
    ) {
      throw new CompanyRuleBundleError([`rules[${index}].entityType is invalid.`], []);
    }
    if (typeof raw.replacementTemplate !== 'string' || raw.replacementTemplate.length === 0) {
      throw new CompanyRuleBundleError([
        `rules[${index}].replacementTemplate must be a non-empty string.`,
      ], []);
    }
    if (typeof raw.priority !== 'number') {
      throw new CompanyRuleBundleError([`rules[${index}].priority must be a number.`], []);
    }
    if (typeof raw.enabled !== 'boolean') {
      throw new CompanyRuleBundleError([`rules[${index}].enabled must be a boolean.`], []);
    }

    if (raw.source !== undefined && raw.source !== 'intune' && raw.source !== 'pack') {
      throw new CompanyRuleBundleError([`rules[${index}].source must be "intune" or "pack".`], []);
    }
    if (raw.version !== undefined && (typeof raw.version !== 'number' || raw.version < 1)) {
      throw new CompanyRuleBundleError([`rules[${index}].version must be at least 1.`], []);
    }
    if (raw.lastSynced !== undefined && typeof raw.lastSynced !== 'number') {
      throw new CompanyRuleBundleError([`rules[${index}].lastSynced must be a number.`], []);
    }

    if (raw.description !== undefined && typeof raw.description !== 'string') {
      throw new CompanyRuleBundleError([`rules[${index}].description must be a string.`], []);
    }
    if (
      raw.tags !== undefined
      && (!Array.isArray(raw.tags) || raw.tags.some((tag) => typeof tag !== 'string'))
    ) {
      throw new CompanyRuleBundleError([`rules[${index}].tags must be an array of strings.`], []);
    }
    if (raw.customEntityType !== undefined && !isValidCustomEntityType(raw.customEntityType)) {
      throw new CompanyRuleBundleError([`rules[${index}].customEntityType is invalid.`], []);
    }
    if (raw.customEntityType !== undefined && raw.entityType !== 'CUSTOM_SECRET') {
      throw new CompanyRuleBundleError([
        `rules[${index}].customEntityType requires entityType CUSTOM_SECRET.`,
      ], []);
    }
    if (raw.severity !== undefined && !isCompanySecretSeverity(raw.severity)) {
      throw new CompanyRuleBundleError([
        `rules[${index}].severity must be high, medium, or low.`,
      ], []);
    }
    if (raw.context !== undefined) {
      const context = raw.context;
      if (
        !isRecord(context)
        || !Array.isArray(context.keywords)
        || context.keywords.length === 0
        || context.keywords.length > 32
        || context.keywords.some(
          (keyword) => typeof keyword !== 'string' || keyword.length === 0 || keyword.length > 64,
        )
        || typeof context.window !== 'number'
        || !Number.isInteger(context.window)
        || context.window < 1
        || context.window > 2000
      ) {
        throw new CompanyRuleBundleError([`rules[${index}].context is invalid.`], []);
      }
    }
    if (
      raw.allowlist !== undefined
      && (
        !Array.isArray(raw.allowlist)
        || raw.allowlist.length > 100
        || raw.allowlist.some((entry) => typeof entry !== 'string' || entry.length === 0 || entry.length > 256)
      )
    ) {
      throw new CompanyRuleBundleError([`rules[${index}].allowlist is invalid.`], []);
    }
    if (
      raw.displayLabel !== undefined
      && (typeof raw.displayLabel !== 'string' || raw.displayLabel.length === 0 || raw.displayLabel.length > 80)
    ) {
      throw new CompanyRuleBundleError([`rules[${index}].displayLabel is invalid.`], []);
    }

    return {
      id: raw.id,
      pattern: raw.pattern,
      entityType: raw.entityType,
      replacementTemplate: raw.replacementTemplate,
      priority: raw.priority,
      enabled: raw.enabled,
      source: raw.source === 'pack' ? 'pack' : 'intune',
      lastSynced: typeof raw.lastSynced === 'number' ? raw.lastSynced : 0,
      version: typeof raw.version === 'number' ? raw.version : 1,
      ...(typeof raw.description === 'string' ? { description: raw.description } : {}),
      ...(Array.isArray(raw.tags) ? { tags: raw.tags as string[] } : {}),
      ...(typeof raw.customEntityType === 'string' ? { customEntityType: raw.customEntityType } : {}),
      ...(typeof raw.displayLabel === 'string' ? { displayLabel: raw.displayLabel } : {}),
      ...(isCompanySecretSeverity(raw.severity) ? { severity: raw.severity } : {}),
      ...(isRecord(raw.context)
        ? { context: raw.context as unknown as CompanyRuleContext }
        : {}),
      ...(Array.isArray(raw.allowlist) ? { allowlist: raw.allowlist as string[] } : {}),
    };
  });

  const validation = validateCompanyRuleBundle(rules);
  if (!validation.valid) {
    throw new CompanyRuleBundleError(validation.errors, validation.rejectedRuleIds);
  }

  return { schemaVersion: COMPANY_RULE_SCHEMA_VERSION, rules };
}

/** Serialize normalized rules as a v2 bundle. */
export function serializeCompanyRuleBundle(rules: CompanySecretRule[]): CompanyRuleBundleV2 {
  return { schemaVersion: COMPANY_RULE_SCHEMA_VERSION, rules };
}
