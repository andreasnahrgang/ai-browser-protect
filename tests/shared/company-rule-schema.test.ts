import {
  COMPANY_RULE_SCHEMA_VERSION,
  normalizeCompanyRuleBundle,
  serializeCompanyRuleBundle,
} from '../../src/shared/company-rule-schema';
import { CompanyRuleBundleError } from '../../src/shared/company-rule-bundle';

const rule = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  pattern: 'PRJ-[A-Z]{3}',
  entityType: 'PROJECT_CODE',
  replacementTemplate: 'ANON_$1',
  priority: 150,
  enabled: true,
  source: 'intune',
  version: 1,
};

describe('company rule schema v2', () => {
  test('migrates a bare v1 rules array', () => {
    const bundle = normalizeCompanyRuleBundle([rule]);

    expect(bundle.schemaVersion).toBe(COMPANY_RULE_SCHEMA_VERSION);
    expect(bundle.rules).toHaveLength(1);
    expect(bundle.rules[0]).toMatchObject({ ...rule, lastSynced: 0 });
  });

  test('migrates a v1 object without schemaVersion', () => {
    const bundle = normalizeCompanyRuleBundle({ rules: [rule] });
    expect(bundle.schemaVersion).toBe(2);
    expect(bundle.rules).toHaveLength(1);
  });

  test('accepts v2 metadata and preserves it', () => {
    const bundle = normalizeCompanyRuleBundle({
      schemaVersion: 2,
      rules: [{ ...rule, description: 'Project codes', tags: ['finance', 'project'] }],
    });

    expect(bundle.rules[0].description).toBe('Project codes');
    expect(bundle.rules[0].tags).toEqual(['finance', 'project']);
  });

  test('preserves a known severity and rejects an unknown one', () => {
    const bundle = normalizeCompanyRuleBundle({
      schemaVersion: 2,
      rules: [{ ...rule, severity: 'high' }],
    });
    expect(bundle.rules[0].severity).toBe('high');

    expect(() => normalizeCompanyRuleBundle({
      schemaVersion: 2,
      rules: [{ ...rule, severity: 'critical' }],
    })).toThrow(CompanyRuleBundleError);
  });

  test('preserves a signed pack source instead of rejecting it', () => {
    const bundle = normalizeCompanyRuleBundle({
      schemaVersion: 2,
      rules: [{ ...rule, source: 'pack' }],
    });
    expect(bundle.rules[0].source).toBe('pack');
  });

  test('rejects unknown schema versions and malformed bundles', () => {
    expect(() => normalizeCompanyRuleBundle({ schemaVersion: 3, rules: [] })).toThrow(
      CompanyRuleBundleError,
    );
    expect(() => normalizeCompanyRuleBundle({ rules: 'nope' })).toThrow(CompanyRuleBundleError);
    expect(() => normalizeCompanyRuleBundle({ schemaVersion: 2 })).toThrow(CompanyRuleBundleError);
    expect(() => normalizeCompanyRuleBundle('nope')).toThrow(CompanyRuleBundleError);
  });

  test('rejects a rule with invalid core fields', () => {
    expect(() => normalizeCompanyRuleBundle([{ ...rule, entityType: 'NOPE' }])).toThrow(
      CompanyRuleBundleError,
    );
    expect(() => normalizeCompanyRuleBundle([{ ...rule, enabled: 'yes' }])).toThrow(
      CompanyRuleBundleError,
    );
    expect(() => normalizeCompanyRuleBundle([{ ...rule, tags: ['ok', 2] }])).toThrow(
      CompanyRuleBundleError,
    );
    expect(() => normalizeCompanyRuleBundle([{ ...rule, source: 'other' }])).toThrow(
      CompanyRuleBundleError,
    );
    expect(() => normalizeCompanyRuleBundle([{ ...rule, version: 0 }])).toThrow(
      CompanyRuleBundleError,
    );
  });

  test('preserves displayLabel and rejects an invalid one', () => {
    const bundle = normalizeCompanyRuleBundle({
      schemaVersion: 2,
      rules: [{ ...rule, displayLabel: 'Project code' }],
    });
    expect(bundle.rules[0].displayLabel).toBe('Project code');

    expect(() => normalizeCompanyRuleBundle({
      schemaVersion: 2,
      rules: [{ ...rule, displayLabel: '' }],
    })).toThrow(CompanyRuleBundleError);
  });

  test('preserves enforced context and allowlist, rejects invalid shapes', () => {
    const bundle = normalizeCompanyRuleBundle({
      schemaVersion: 2,
      rules: [{
        ...rule,
        context: { keywords: ['project'], window: 40 },
        allowlist: ['PRJ-PUBLIC'],
      }],
    });

    expect(bundle.rules[0].context).toEqual({ keywords: ['project'], window: 40 });
    expect(bundle.rules[0].allowlist).toEqual(['PRJ-PUBLIC']);

    expect(() => normalizeCompanyRuleBundle({
      schemaVersion: 2,
      rules: [{ ...rule, context: { keywords: ['project'], window: 0 } }],
    })).toThrow(CompanyRuleBundleError);

    expect(() => normalizeCompanyRuleBundle({
      schemaVersion: 2,
      rules: [{ ...rule, allowlist: [''] }],
    })).toThrow(CompanyRuleBundleError);
  });

  test('serializes a v2 bundle', () => {
    expect(serializeCompanyRuleBundle([rule as never])).toEqual({
      schemaVersion: 2,
      rules: [rule],
    });
  });
});
