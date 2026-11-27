import {
  createPolicyBundle,
  diffPolicies,
  simulatePolicy,
  validatePolicy,
  validatePolicyBundle,
} from '../../src/shared/admin-policy';

function rule(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
    pattern: 'PRJ-[A-Z]{3}',
    entityType: 'PROJECT_CODE',
    replacementTemplate: 'ANON_$1',
    priority: 150,
    enabled: true,
    source: 'intune',
    version: 1,
    ...overrides,
  };
}

function policy(overrides: Record<string, unknown> = {}) {
  return {
    enabled: true,
    failClosed: true,
    companySecrets: {
      enabled: true,
      syncIntervalMinutes: 60,
      fallbackToCache: true,
      maxCacheAgeHours: 168,
      schemaVersion: 2,
      rules: [rule(1)],
    },
    ...overrides,
  };
}

describe('admin policy helpers', () => {
  test('validates a managed policy', () => {
    expect(validatePolicy(policy())).toEqual({
      valid: true,
      errors: [],
      locked: ['companySecrets', 'enabled', 'failClosed'],
    });
  });

  test('rejects unknown keys and invalid rules', () => {
    const result = validatePolicy({
      ...policy(),
      unexpected: true,
      companySecrets: {
        enabled: true,
        rules: [rule(1, { pattern: '(?=a)' })],
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/Unknown policy key/);
    expect(result.errors.join(' ')).toMatch(/unsafe/);
  });

  test('diffs values, lists, and rule fields without leaking values', () => {
    const before = policy();
    const after = policy({
      failClosed: false,
      minConfidence: 0.8,
      companySecrets: {
        ...before.companySecrets,
        rules: [
          rule(1, { pattern: 'PRJ-[A-Z]{4}' }),
          rule(2),
        ],
      },
    });

    const diff = diffPolicies(before, after);
    expect(diff).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: 'failClosed', change: 'changed', note: 'value redacted' }),
      expect.objectContaining({ path: 'minConfidence', change: 'added' }),
      expect.objectContaining({
        path: 'companySecrets.rules.00000000-0000-4000-8000-000000000001.pattern',
        change: 'changed',
        note: 'value redacted',
      }),
      expect.objectContaining({
        path: 'companySecrets.rules.00000000-0000-4000-8000-000000000002',
        change: 'added',
      }),
    ]));
    expect(JSON.stringify(diff)).not.toContain('PRJ-[A-Z]{4}');
  });

  test('reports list length changes without contents', () => {
    const diff = diffPolicies(
      { allowlist: [{ pattern: 'a.example' }] },
      { allowlist: [{ pattern: 'a.example' }, { pattern: 'b.example' }] },
    );
    expect(diff).toEqual([
      expect.objectContaining({ path: 'allowlist', change: 'changed', note: 'list contents redacted' }),
    ]);
    expect(JSON.stringify(diff)).not.toContain('b.example');
  });

  test('shows non-sensitive values only when requested', () => {
    const diff = diffPolicies({ failClosed: true }, { failClosed: false }, { showValues: true });
    expect(diff[0]).toMatchObject({ before: true, after: false });
  });

  test('simulates effective settings and rule matches', () => {
    const result = simulatePolicy(policy(), [
      { name: 'project.txt', text: 'PRJ-ABC and PRJ-XYZ' },
      { name: 'none.txt', text: 'nothing here' },
    ]);

    expect(result.valid).toBe(true);
    expect(result.effective).toMatchObject({
      enabled: true,
      failClosed: true,
      allowlistCount: 0,
      blocklistCount: 0,
      curatedUrlsCount: 8,
    });
    expect(result.rules).toMatchObject({ total: 1, enabled: 1, disabled: 0 });
    expect(result.rules.matches[0]).toMatchObject({ matches: 2 });
    expect(result.corpus).toEqual({ texts: 2, matches: 2 });
  });

  test('creates a policy bundle and validates expiry and rollback', () => {
    const now = 1_800_000_000_000;
    const bundle = createPolicyBundle(policy(), {
      policyVersion: 4,
      issuedAt: now,
      expiresAt: now + 86_400_000,
      rollbackCounter: 7,
    });

    expect(bundle).toMatchObject({ policyVersion: 4, rollbackCounter: 7 });
    expect(validatePolicyBundle(bundle, now, 6).valid).toBe(true);
    expect(validatePolicyBundle(bundle, now, 8).errors[0]).toMatch(/rollback/);
    expect(validatePolicyBundle(bundle, now + 86_400_001, null).errors[0]).toMatch(/expired/);
  });

  test('refuses to bundle an invalid policy', () => {
    expect(() => createPolicyBundle({ unexpected: true }, {
      policyVersion: 1,
      issuedAt: 1_800_000_000_000,
      expiresAt: 1_800_086_400_000,
      rollbackCounter: 1,
    })).toThrow(/policy is invalid/);
  });

  test('kill switch disables effective protection', () => {
    const result = simulatePolicy({ enabled: true, killSwitch: true });
    expect(result.valid).toBe(true);
    expect(result.effective).toMatchObject({ enabled: false, failClosed: false });
  });

  test('simulation rejects invalid rules without throwing', () => {
    const result = simulatePolicy({
      companySecrets: { rules: [rule(1, { priority: 5 })] },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/priority/);
  });
});
