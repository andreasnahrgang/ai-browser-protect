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

  test('validates optional description and tags metadata', () => {
    expect(validateCompanyRuleBundle([
      rule({ description: 'Project codes', tags: ['finance', 'project'] }),
    ]).valid).toBe(true);

    const invalid = validateCompanyRuleBundle([
      rule({ id: 'bad-description', description: 123 as never }),
      rule({ id: 'bad-tags', tags: ['ok', 2 as never] }),
      rule({ id: 'too-many-tags', tags: Array.from({ length: 21 }, (_, i) => `tag-${i}`) }),
    ]);
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThanOrEqual(3);
  });

  test('accepts a rule from a signed pack', () => {
    const result = validateCompanyRuleBundle([rule({ source: 'pack' })]);
    expect(result.valid).toBe(true);
    expect(result.wasmRules).toHaveLength(1);
  });

  test('keeps severity as metadata and rejects an unknown level', () => {
    const result = validateCompanyRuleBundle([rule({ severity: 'high' })]);
    expect(result.valid).toBe(true);
    expect(result.wasmRules[0]).not.toHaveProperty('severity');

    const invalid = validateCompanyRuleBundle([rule({ severity: 'critical' as never })]);
    expect(invalid.valid).toBe(false);
    expect(invalid.errors[0]).toContain('severity');
  });

  test('accepts a custom label on a CUSTOM_SECRET rule', () => {
    const result = validateCompanyRuleBundle([
      rule({ id: 'custom', entityType: 'CUSTOM_SECRET', customEntityType: 'EMPLOYEE_ID' }),
    ]);

    expect(result.valid).toBe(true);
    expect(result.wasmRules[0]).toMatchObject({ custom_entity_type: 'EMPLOYEE_ID' });
  });

  test('rejects invalid custom labels and non-CUSTOM_SECRET use', () => {
    for (const candidate of [
      rule({ id: 'lower', entityType: 'CUSTOM_SECRET', customEntityType: 'employee_id' }),
      rule({ id: 'builtin', entityType: 'CUSTOM_SECRET', customEntityType: 'PERSON' }),
      rule({ id: 'wrong-entity', entityType: 'PROJECT_CODE', customEntityType: 'EMPLOYEE_ID' }),
    ]) {
      expect(validateCompanyRuleBundle([candidate]).valid).toBe(false);
    }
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
