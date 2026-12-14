/**
 * Policy core: pure validation, diff, simulation, and bundle logic shared by
 * the admin CLI and the console API (ADR 0022, step 3.1).
 *
 * No Node, filesystem, CLI, or chrome APIs: data in, results or error objects
 * out. Validation reuses the same managed-policy validator as the extension.
 * Simulation uses the same settings merge as the extension and a JavaScript
 * dry run for company rules; the Go `rules:validate` command remains the exact
 * RE2 check. Diff output never carries list contents, and errors never echo
 * rule patterns or replacement values.
 */

import { DEFAULT_SETTINGS } from '../shared/constants';
import type { Settings } from '../shared/message-types';
import type { CompanySecretRule } from '../shared/company-secrets';
import { CompanyRuleBundleError, validateCompanyRuleBundle } from '../shared/company-rule-bundle';
import { normalizeCompanyRuleBundle } from '../shared/company-rule-schema';
import { applyManagedPolicy, validateManagedPolicy } from '../shared/managed-policy';
import {
  POLICY_BUNDLE_SCHEMA_VERSION,
  parsePolicyBundle,
  policyBundleErrors,
  type PolicyBundle,
} from './signing-core';

export interface PolicyValidation {
  valid: boolean;
  errors: string[];
  locked: string[];
}

export interface PolicyDiffEntry {
  path: string;
  change: 'added' | 'removed' | 'changed';
  beforeType?: string;
  afterType?: string;
  before?: unknown;
  after?: unknown;
  note?: string;
}

export interface PolicySimulation {
  valid: boolean;
  errors: string[];
  effective: {
    enabled: boolean;
    failClosed: boolean;
    identityVaultEnabled: boolean;
    auditEnabled: boolean;
    defaultReplacementMode: string;
    nerProvider: string;
    allowlistCount: number;
    blocklistCount: number;
    curatedUrlsCount: number;
    groupsEnabled: string[];
  };
  rules: {
    total: number;
    enabled: number;
    disabled: number;
    errors: string[];
    matches: Array<{ ruleId: string; matches: number }>;
  };
  corpus: {
    texts: number;
    matches: number;
  };
}

export interface CorpusText {
  name: string;
  text: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function typeOf(value: unknown): string {
  if (Array.isArray(value)) return `array(${value.length})`;
  if (value === null) return 'null';
  if (isRecord(value)) return `object(${Object.keys(value).length})`;
  return typeof value;
}

function sensitivePath(path: string): boolean {
  return (
    /(^|\.)(allowlist|blocklist|curatedUrls)(\.|$)/.test(path)
    || /companySecrets\.rules/.test(path)
  );
}

export interface PolicyBundleOptions {
  policyVersion: number;
  issuedAt: number;
  expiresAt: number;
  rollbackCounter: number;
}

/** Build a signed-policy envelope after validating the embedded policy. */
export function createPolicyBundle(policy: unknown, options: PolicyBundleOptions): PolicyBundle {
  const validation = validatePolicy(policy);
  if (!validation.valid) {
    throw new Error(`policy is invalid: ${validation.errors[0] ?? 'unknown error'}`);
  }
  if (!isRecord(policy)) throw new Error('policy must be an object');
  return parsePolicyBundle({
    schemaVersion: POLICY_BUNDLE_SCHEMA_VERSION,
    policyVersion: options.policyVersion,
    issuedAt: options.issuedAt,
    expiresAt: options.expiresAt,
    rollbackCounter: options.rollbackCounter,
    policy,
  });
}

/** Validate a bundle's shape, policy, expiry, and rollback counter. */
export function validatePolicyBundle(
  raw: unknown,
  now = Date.now(),
  lastRollbackCounter: number | null = null,
): { valid: boolean; errors: string[]; bundle?: PolicyBundle } {
  try {
    const bundle = parsePolicyBundle(raw);
    const errors = policyBundleErrors(bundle, now, lastRollbackCounter);
    return { valid: errors.length === 0, errors, bundle };
  } catch (error) {
    return {
      valid: false,
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }
}

export function validatePolicy(raw: unknown): PolicyValidation {
  const { policy, errors } = validateManagedPolicy(raw);
  return {
    valid: errors.length === 0,
    errors,
    locked: Object.keys(policy).sort(),
  };
}

function diffRuleArrays(
  oldRules: unknown,
  newRules: unknown,
  path: string,
): PolicyDiffEntry[] {
  if (!Array.isArray(oldRules) || !Array.isArray(newRules)) {
    return [{
      path,
      change: 'changed',
      beforeType: typeOf(oldRules),
      afterType: typeOf(newRules),
      note: 'value redacted',
    }];
  }

  const byId = (rules: unknown[]) => new Map(
    rules
      .filter((rule): rule is Record<string, unknown> => isRecord(rule) && typeof rule.id === 'string')
      .map((rule) => [rule.id as string, rule]),
  );
  const oldMap = byId(oldRules);
  const newMap = byId(newRules);
  const entries: PolicyDiffEntry[] = [];

  for (const id of oldMap.keys()) {
    if (!newMap.has(id)) {
      entries.push({ path: `${path}.${id}`, change: 'removed', beforeType: 'rule' });
    }
  }
  for (const id of newMap.keys()) {
    if (!oldMap.has(id)) {
      entries.push({ path: `${path}.${id}`, change: 'added', afterType: 'rule' });
    }
  }
  for (const [id, oldRule] of oldMap) {
    const newRule = newMap.get(id);
    if (!newRule) continue;
    for (const field of [
      'pattern',
      'entityType',
      'replacementTemplate',
      'priority',
      'enabled',
      'version',
      'description',
      'tags',
    ]) {
      if (JSON.stringify(oldRule[field]) !== JSON.stringify(newRule[field])) {
        entries.push({
          path: `${path}.${id}.${field}`,
          change: 'changed',
          beforeType: typeOf(oldRule[field]),
          afterType: typeOf(newRule[field]),
          note: 'value redacted',
        });
      }
    }
  }
  return entries;
}

/**
 * Structural diff. Values are omitted by default; list contents are never
 * printed. Rule arrays are compared by ID and field name only.
 */
export function diffPolicies(
  before: unknown,
  after: unknown,
  options: { showValues?: boolean } = {},
): PolicyDiffEntry[] {
  const showValues = options.showValues === true;
  const entries: PolicyDiffEntry[] = [];

  const walk = (oldValue: unknown, newValue: unknown, path: string): void => {
    if (Array.isArray(oldValue) && Array.isArray(newValue)) {
      if (path.endsWith('companySecrets.rules')) {
        entries.push(...diffRuleArrays(oldValue, newValue, path));
        return;
      }
      if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
        entries.push({
          path,
          change: 'changed',
          beforeType: typeOf(oldValue),
          afterType: typeOf(newValue),
          note: 'list contents redacted',
        });
      }
      return;
    }

    if (isRecord(oldValue) && isRecord(newValue)) {
      const keys = new Set([...Object.keys(oldValue), ...Object.keys(newValue)]);
      for (const key of [...keys].sort()) {
        const childPath = path ? `${path}.${key}` : key;
        if (!(key in oldValue)) {
          entries.push({
            path: childPath,
            change: 'added',
            afterType: typeOf(newValue[key]),
            ...(showValues && !sensitivePath(childPath) ? { after: newValue[key] } : {}),
          });
        } else if (!(key in newValue)) {
          entries.push({
            path: childPath,
            change: 'removed',
            beforeType: typeOf(oldValue[key]),
            ...(showValues && !sensitivePath(childPath) ? { before: oldValue[key] } : {}),
          });
        } else {
          walk(oldValue[key], newValue[key], childPath);
        }
      }
      return;
    }

    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
      entries.push({
        path,
        change: 'changed',
        beforeType: typeOf(oldValue),
        afterType: typeOf(newValue),
        ...(showValues && !sensitivePath(path)
          ? { before: oldValue, after: newValue }
          : { note: 'value redacted' }),
      });
    }
  };

  walk(before, after, '');
  return entries;
}

function loadRules(rawPolicy: unknown): {
  rules: CompanySecretRule[];
  errors: string[];
  total: number;
} {
  if (!isRecord(rawPolicy)) return { rules: [], errors: [], total: 0 };
  const company = rawPolicy.companySecrets;
  if (!isRecord(company) || company.rules === undefined) {
    return { rules: [], errors: [], total: 0 };
  }
  if (!Array.isArray(company.rules)) {
    return { rules: [], errors: ['companySecrets.rules must be an array.'], total: 0 };
  }

  try {
    const bundle = normalizeCompanyRuleBundle({
      schemaVersion: typeof company.schemaVersion === 'number' ? company.schemaVersion : undefined,
      rules: company.rules,
    });
    const validation = validateCompanyRuleBundle(bundle.rules);
    if (!validation.valid) {
      return { rules: [], errors: validation.errors, total: company.rules.length };
    }
    return { rules: bundle.rules, errors: [], total: bundle.rules.length };
  } catch (error) {
    if (error instanceof CompanyRuleBundleError) {
      return { rules: [], errors: error.errors, total: company.rules.length };
    }
    return {
      rules: [],
      errors: [error instanceof Error ? error.message : String(error)],
      total: company.rules.length,
    };
  }
}

function countMatches(pattern: string, text: string): number {
  const regex = new RegExp(pattern, 'g');
  let count = 0;
  for (const _match of text.matchAll(regex)) {
    count += 1;
    if (count >= 1000) break;
  }
  return count;
}

export function simulatePolicy(rawPolicy: unknown, corpus: CorpusText[] = []): PolicySimulation {
  const validation = validatePolicy(rawPolicy);
  const validated = validateManagedPolicy(rawPolicy);
  const state = {
    active: validation.locked.length > 0,
    policy: validated.policy,
    locked: validation.locked as (keyof Settings)[],
    errors: validation.errors,
  };
  const effective = applyManagedPolicy(DEFAULT_SETTINGS, state);
  const loaded = loadRules(rawPolicy);
  const enabledRules = loaded.rules.filter((rule) => rule.enabled);

  let totalMatches = 0;
  const matches: Array<{ ruleId: string; matches: number }> = [];
  if (corpus.length > 0 && loaded.errors.length === 0) {
    for (const rule of enabledRules) {
      let ruleMatches = 0;
      for (const entry of corpus) {
        ruleMatches += countMatches(rule.pattern, entry.text);
      }
      totalMatches += ruleMatches;
      matches.push({ ruleId: rule.id, matches: ruleMatches });
    }
  }

  return {
    valid: validation.valid && loaded.errors.length === 0,
    errors: [...validation.errors, ...loaded.errors],
    effective: {
      enabled: effective.enabled,
      failClosed: effective.failClosed,
      identityVaultEnabled: effective.identityVaultEnabled,
      auditEnabled: effective.auditEnabled,
      defaultReplacementMode: effective.defaultReplacementMode,
      nerProvider: effective.nerProvider,
      allowlistCount: effective.allowlist.length,
      blocklistCount: effective.blocklist.length,
      curatedUrlsCount: effective.curatedUrls.length,
      groupsEnabled: Object.entries(effective.groupsEnabled)
        .filter(([, enabled]) => enabled)
        .map(([group]) => group),
    },
    rules: {
      total: loaded.total,
      enabled: enabledRules.length,
      disabled: loaded.total - enabledRules.length,
      errors: loaded.errors,
      matches,
    },
    corpus: {
      texts: corpus.length,
      matches: totalMatches,
    },
  };
}
