/**
 * Atomic validation for a company-rule bundle.
 *
 * A bundle is applied as a whole or not at all. One invalid pattern, entity
 * type, priority, or duplicate ID rejects the bundle before it reaches WASM,
 * so the last known good rules stay active. Disabled rules are valid and are
 * counted as skipped, not as errors.
 */

import { isCompanySecretSeverity, type CompanySecretRule, type WasmCompanyRule } from './company-secrets';
import { isValidCustomEntityType } from './custom-entity-types';
import {
  MAX_COMPANY_RULE_PATTERN_LENGTH,
  MAX_COMPANY_RULES,
  checkCompanyRulePattern,
} from './regex-safety';

const MAX_REPLACEMENT_LENGTH = 256;
const ENTITY_TYPES = new Set(['PROJECT_CODE', 'TICKET_ID', 'INTERNAL_REF', 'CUSTOM_SECRET']);

export class CompanyRuleBundleError extends Error {
  constructor(
    readonly errors: string[],
    readonly rejectedRuleIds: string[],
  ) {
    super(`Company rule bundle rejected: ${errors[0] ?? 'unknown error'}`);
    this.name = 'CompanyRuleBundleError';
  }
}

export interface CompanyRuleBundleValidation {
  valid: boolean;
  wasmRules: WasmCompanyRule[];
  /** Disabled rules in a valid bundle. */
  skipped: number;
  appliedRuleIds: string[];
  rejectedRuleIds: string[];
  errors: string[];
}

export function validateCompanyRuleBundle(rules: CompanySecretRule[]): CompanyRuleBundleValidation {
  const result: CompanyRuleBundleValidation = {
    valid: false,
    wasmRules: [],
    skipped: 0,
    appliedRuleIds: [],
    rejectedRuleIds: [],
    errors: [],
  };

  if (!Array.isArray(rules)) {
    result.errors.push('Rule bundle must be an array.');
    return result;
  }
  if (rules.length > MAX_COMPANY_RULES) {
    result.errors.push(`Rule bundle exceeds the ${MAX_COMPANY_RULES}-rule limit.`);
    result.rejectedRuleIds = rules.map((rule) => (rule && typeof rule.id === 'string' ? rule.id : ''));
    return result;
  }

  const seenIds = new Set<string>();
  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index];
    if (!rule || typeof rule !== 'object') {
      result.errors.push(`rules[${index}] must be an object.`);
      result.rejectedRuleIds.push('');
      continue;
    }
    const id = typeof rule.id === 'string' ? rule.id : '';
    if (!id) {
      result.errors.push(`rules[${index}].id must be a non-empty string.`);
      result.rejectedRuleIds.push('');
    } else if (seenIds.has(id)) {
      result.errors.push(`rules[${index}].id is duplicated.`);
      result.rejectedRuleIds.push(id);
    } else {
      seenIds.add(id);
    }

    if (typeof rule.enabled !== 'boolean') {
      result.errors.push(`rules[${index}].enabled must be a boolean.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (!rule.enabled) {
      result.skipped += 1;
      continue;
    }

    if (
      typeof rule.pattern !== 'string'
      || rule.pattern.length === 0
      || rule.pattern.length > MAX_COMPANY_RULE_PATTERN_LENGTH
      || !checkCompanyRulePattern(rule.pattern).ok
    ) {
      result.errors.push(`rules[${index}].pattern is missing, oversized, or unsafe.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (!ENTITY_TYPES.has(rule.entityType)) {
      result.errors.push(`rules[${index}].entityType is invalid.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (
      typeof rule.replacementTemplate !== 'string'
      || rule.replacementTemplate.length === 0
      || rule.replacementTemplate.length > MAX_REPLACEMENT_LENGTH
    ) {
      result.errors.push(`rules[${index}].replacementTemplate is invalid.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (typeof rule.priority !== 'number' || rule.priority < 100 || rule.priority > 200) {
      result.errors.push(`rules[${index}].priority must be between 100 and 200.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (rule.source !== 'intune' && rule.source !== 'pack') {
      result.errors.push(`rules[${index}].source must be "intune" or "pack".`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (typeof rule.version !== 'number' || rule.version < 1) {
      result.errors.push(`rules[${index}].version must be at least 1.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (
      rule.description !== undefined
      && (typeof rule.description !== 'string' || rule.description.length > 500)
    ) {
      result.errors.push(`rules[${index}].description is invalid.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (
      rule.tags !== undefined
      && (
        !Array.isArray(rule.tags)
        || rule.tags.length > 20
        || rule.tags.some((tag) => typeof tag !== 'string' || tag.length > 64)
      )
    ) {
      result.errors.push(`rules[${index}].tags is invalid.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (rule.customEntityType !== undefined) {
      if (rule.entityType !== 'CUSTOM_SECRET') {
        result.errors.push(`rules[${index}].customEntityType requires entityType CUSTOM_SECRET.`);
        result.rejectedRuleIds.push(id);
        continue;
      }
      if (!isValidCustomEntityType(rule.customEntityType)) {
        result.errors.push(`rules[${index}].customEntityType is invalid.`);
        result.rejectedRuleIds.push(id);
        continue;
      }
    }
    if (rule.severity !== undefined && !isCompanySecretSeverity(rule.severity)) {
      result.errors.push(`rules[${index}].severity must be high, medium, or low.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (
      rule.context !== undefined
      && (
        !Array.isArray(rule.context.keywords)
        || rule.context.keywords.length === 0
        || rule.context.keywords.length > 32
        || rule.context.keywords.some(
          (keyword) => typeof keyword !== 'string' || keyword.length === 0 || keyword.length > 64,
        )
        || !Number.isInteger(rule.context.window)
        || rule.context.window < 1
        || rule.context.window > 2000
      )
    ) {
      result.errors.push(`rules[${index}].context is invalid.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (
      rule.allowlist !== undefined
      && (
        !Array.isArray(rule.allowlist)
        || rule.allowlist.length > 100
        || rule.allowlist.some((entry) => typeof entry !== 'string' || entry.length === 0 || entry.length > 256)
      )
    ) {
      result.errors.push(`rules[${index}].allowlist is invalid.`);
      result.rejectedRuleIds.push(id);
      continue;
    }
    if (
      rule.displayLabel !== undefined
      && (typeof rule.displayLabel !== 'string' || rule.displayLabel.length === 0 || rule.displayLabel.length > 80)
    ) {
      result.errors.push(`rules[${index}].displayLabel is invalid.`);
      result.rejectedRuleIds.push(id);
      continue;
    }

    result.wasmRules.push({
      id,
      pattern: rule.pattern,
      ...(rule.customEntityType ? { custom_entity_type: rule.customEntityType } : {}),
      entity_type: rule.entityType,
      replacement: rule.replacementTemplate,
      priority: rule.priority,
      ...(rule.context ? { context: rule.context } : {}),
      ...(rule.allowlist ? { allowlist: rule.allowlist } : {}),
      ...(rule.displayLabel ? { display_label: rule.displayLabel } : {}),
      ...(rule.severity ? { severity: rule.severity } : {}),
      source: 'company-secret',
    });
    result.appliedRuleIds.push(id);
  }

  result.valid = result.errors.length === 0;
  if (!result.valid) {
    // Atomic rejection: the whole bundle is not applied, so every rule ID in
    // it is rejected, not just the one that failed validation.
    result.rejectedRuleIds = rules.map((rule) => (
      rule && typeof rule.id === 'string' ? rule.id : ''
    ));
    result.wasmRules = [];
    result.appliedRuleIds = [];
  }
  return result;
}
