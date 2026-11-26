import { validateCompanyRuleBundle } from '../../src/shared/company-rule-bundle';
import type { CompanySecretRule } from '../../src/shared/company-secrets';
import { MAX_COMPANY_RULES } from '../../src/shared/regex-safety';

function rule(overrides: Partial<CompanySecretRule> = {}): CompanySecretRule {
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    pattern: 'PRJ-[A-Z]{3}',
    entityType: 'PROJECT_CODE',
    replacementTemplate: 'ANON_$1',
    priority: 150,
    enabled: true,
    source: 'intune',
    lastSynced: 1,
    version: 1,
    ...overrides,
  };
}

describe('company rule bundle', () => {
  test('accepts a valid bundle and counts disabled rules as skipped', () => {
    const result = validateCompanyRuleBundle([
      rule(),
      rule({ id: 'disabled', enabled: false }),
    ]);

    expect(result).toMatchObject({
      valid: true,
      skipped: 1,
      appliedRuleIds: [rule().id],
      rejectedRuleIds: [],
      errors: [],
    });
    expect(result.wasmRules).toHaveLength(1);
  });

  test('rejects the whole bundle when one rule is invalid', () => {
    const result = validateCompanyRuleBundle([
      rule(),
      rule({ id: 'bad-pattern', pattern: '(?=a)' }),
      rule({ id: 'bad-entity', entityType: 'NOPE' as never }),
      rule({ id: 'bad-priority', priority: 5 }),
      rule({ id: 'duplicate' }),
      rule({ id: 'duplicate' }),
    ]);

    expect(result.valid).toBe(false);
    expect(result.wasmRules).toEqual([]);
    expect(result.appliedRuleIds).toEqual([]);
    expect(result.rejectedRuleIds).toEqual(
      expect.arrayContaining([
        rule().id,
        'bad-pattern',
        'bad-entity',
        'bad-priority',
        'duplicate',
      ]),
    );
    expect(result.errors.length).toBeGreaterThanOrEqual(4);
  });

  test('rejects a bundle over the rule limit', () => {
    const rules = Array.from({ length: MAX_COMPANY_RULES + 1 }, (_, index) =>
      rule({ id: `rule-${index}` }),
    );
    const result = validateCompanyRuleBundle(rules);

    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatch(/rule limit/);
  });
});
