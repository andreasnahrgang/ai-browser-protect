import { validateCompanyRuleBundle } from '../../src/shared/company-rule-bundle';
import type { CompanySecretRule } from '../../src/shared/company-secrets';
import { MAX_COMPANY_RULE_PATTERN_LENGTH, MAX_COMPANY_RULES } from '../../src/shared/regex-safety';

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

describe('company rule bundle reject branches', () => {
  test('rejects a non-array bundle', () => {
    const result = validateCompanyRuleBundle(null as unknown as CompanySecretRule[]);

    expect(result).toMatchObject({
      valid: false,
      wasmRules: [],
      rejectedRuleIds: [],
      errors: ['Rule bundle must be an array.'],
    });
  });

  test('rejects non-object entries with an empty rejected id', () => {
    const result = validateCompanyRuleBundle([null as unknown as CompanySecretRule]);

    expect(result.errors).toEqual(['rules[0] must be an object.']);
    expect(result.rejectedRuleIds).toEqual(['']);
  });

  test('rejects a missing or non-string id', () => {
    expect(validateCompanyRuleBundle([rule({ id: '' })]).errors).toEqual([
      'rules[0].id must be a non-empty string.',
    ]);
    expect(validateCompanyRuleBundle([rule({ id: 42 as unknown as string })]).errors).toEqual([
      'rules[0].id must be a non-empty string.',
    ]);
  });

  test('rejects a duplicate id', () => {
    const result = validateCompanyRuleBundle([rule(), rule()]);

    expect(result.errors).toEqual(['rules[1].id is duplicated.']);
  });

  test('rejects a non-boolean enabled flag', () => {
    const result = validateCompanyRuleBundle([rule({ enabled: 'yes' as unknown as boolean })]);

    expect(result.errors).toEqual(['rules[0].enabled must be a boolean.']);
    expect(result.rejectedRuleIds).toEqual([rule().id]);
  });

  test.each<[string, Partial<CompanySecretRule>, string]>([
    ['oversized pattern', { pattern: 'a'.repeat(MAX_COMPANY_RULE_PATTERN_LENGTH + 1) }, 'pattern is missing, oversized, or unsafe.'],
    ['unknown entity type', { entityType: 'UNKNOWN' as CompanySecretRule['entityType'] }, 'entityType is invalid.'],
    ['empty replacement', { replacementTemplate: '' }, 'replacementTemplate is invalid.'],
    ['oversized replacement', { replacementTemplate: 'x'.repeat(257) }, 'replacementTemplate is invalid.'],
    ['priority below range', { priority: 99 }, 'priority must be between 100 and 200.'],
    ['priority above range', { priority: 201 }, 'priority must be between 100 and 200.'],
    ['non-numeric priority', { priority: '150' as unknown as number }, 'priority must be between 100 and 200.'],
    ['unknown source', { source: 'other' as CompanySecretRule['source'] }, 'source must be "intune" or "pack".'],
    ['zero version', { version: 0 }, 'version must be at least 1.'],
    ['non-numeric description', { description: 42 as unknown as string }, 'description is invalid.'],
    ['oversized description', { description: 'x'.repeat(501) }, 'description is invalid.'],
    ['non-array tags', { tags: 'x' as unknown as string[] }, 'tags is invalid.'],
    ['too many tags', { tags: Array.from({ length: 21 }, (_, index) => `t${index}`) }, 'tags is invalid.'],
    ['non-string tag', { tags: [42 as unknown as string] }, 'tags is invalid.'],
    ['custom label without CUSTOM_SECRET', { customEntityType: 'EMP_ID' as CompanySecretRule['customEntityType'] }, 'customEntityType requires entityType CUSTOM_SECRET.'],
    ['invalid custom label', { entityType: 'CUSTOM_SECRET', customEntityType: 'not valid!' as CompanySecretRule['customEntityType'] }, 'customEntityType is invalid.'],
    ['empty context keywords', { context: { keywords: [], window: 5 } }, 'context is invalid.'],
    ['zero context window', { context: { keywords: ['k'], window: 0 } }, 'context is invalid.'],
    ['oversized context window', { context: { keywords: ['k'], window: 2001 } }, 'context is invalid.'],
    ['fractional context window', { context: { keywords: ['k'], window: 1.5 } }, 'context is invalid.'],
    ['too many context keywords', { context: { keywords: Array.from({ length: 33 }, () => 'k'), window: 1 } }, 'context is invalid.'],
    ['oversized allowlist entry', { allowlist: ['x'.repeat(257)] }, 'allowlist is invalid.'],
    ['too many allowlist entries', { allowlist: Array.from({ length: 101 }, () => 'x') }, 'allowlist is invalid.'],
    ['empty display label', { displayLabel: '' }, 'displayLabel is invalid.'],
    ['oversized display label', { displayLabel: 'x'.repeat(81) }, 'displayLabel is invalid.'],
  ])('rejects %s', (_name, overrides, expectedError) => {
    const result = validateCompanyRuleBundle([rule(overrides)]);

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([`rules[0].${expectedError}`]);
    expect(result.rejectedRuleIds).toEqual([rule().id]);
  });

  test('atomically rejects every id, including valid and disabled rules', () => {
    const result = validateCompanyRuleBundle([
      rule({ id: 'good' }),
      rule({ id: 'bad', pattern: '(?=a)' }),
      rule({ id: 'off', enabled: false }),
    ]);

    expect(result).toMatchObject({
      valid: false,
      wasmRules: [],
      appliedRuleIds: [],
      rejectedRuleIds: ['good', 'bad', 'off'],
    });
  });

  test('maps every id when the bundle is over the rule limit', () => {
    const rules = Array.from({ length: MAX_COMPANY_RULES + 1 }, (_, index) => rule({ id: `r-${index}` }));
    rules[0] = rule({ id: undefined as unknown as string });

    const result = validateCompanyRuleBundle(rules);

    expect(result.errors).toEqual([`Rule bundle exceeds the ${MAX_COMPANY_RULES}-rule limit.`]);
    expect(result.rejectedRuleIds).toHaveLength(MAX_COMPANY_RULES + 1);
    expect(result.rejectedRuleIds[0]).toBe('');
    expect(result.rejectedRuleIds[1]).toBe('r-1');
  });
});
