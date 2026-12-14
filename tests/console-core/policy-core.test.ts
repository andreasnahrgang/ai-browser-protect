import {
  createPolicyBundle,
  diffPolicies,
  simulatePolicy,
  validatePolicy,
  validatePolicyBundle,
} from '../../src/console-core/policy-core';

const PII_SENTINEL = 'sk-live-SENTINEL-DO-NOT-ECHO';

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

const NOW = 1_800_000_000_000;
const BUNDLE_OPTIONS = {
  policyVersion: 4,
  issuedAt: NOW,
  expiresAt: NOW + 86_400_000,
  rollbackCounter: 7,
};

describe('policy core', () => {
  test('validates a managed policy and reports locked fields', () => {
    expect(validatePolicy(policy())).toEqual({
      valid: true,
      errors: [],
      locked: ['companySecrets', 'enabled', 'failClosed'],
    });
  });

  test('rejects unsafe rules without echoing rule content', () => {
    const result = validatePolicy({
      ...policy(),
      companySecrets: {
        enabled: true,
        rules: [rule(1, { pattern: '(?=a)', replacementTemplate: PII_SENTINEL })],
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/unsafe/);
    expect(result.errors.join(' ')).not.toContain(PII_SENTINEL);
    expect(result.errors.join(' ')).not.toContain('(?=a)');
  });

  test('diff redacts values and never prints list contents', () => {
    const before = policy();
    const after = policy({
      failClosed: false,
      minConfidence: 0.8,
      companySecrets: {
        ...before.companySecrets,
        rules: [rule(1, { pattern: 'PRJ-[A-Z]{4}' }), rule(2)],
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

  test('diff reports list length changes without contents', () => {
    const diff = diffPolicies(
      { allowlist: [{ pattern: 'a.example' }] },
      { allowlist: [{ pattern: 'a.example' }, { pattern: 'b.example' }] },
    );
    expect(diff).toEqual([
      expect.objectContaining({ path: 'allowlist', change: 'changed', note: 'list contents redacted' }),
    ]);
    expect(JSON.stringify(diff)).not.toContain('b.example');
  });

  test('diff shows non-sensitive scalars only on request', () => {
    expect(diffPolicies({ failClosed: true }, { failClosed: false })[0])
      .toMatchObject({ note: 'value redacted' });
    expect(diffPolicies({ failClosed: true }, { failClosed: false }, { showValues: true })[0])
      .toMatchObject({ before: true, after: false });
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
      curatedUrlsCount: 4,
    });
    expect(result.rules).toMatchObject({ total: 1, enabled: 1, disabled: 0 });
    expect(result.rules.matches[0]).toMatchObject({ matches: 2 });
    expect(result.corpus).toEqual({ texts: 2, matches: 2 });
  });

  test('simulation reports invalid rules as errors instead of throwing', () => {
    const result = simulatePolicy({ companySecrets: { rules: [rule(1, { priority: 5 })] } });
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/priority/);
    expect(result.rules.matches).toEqual([]);
  });

  test('kill switch disables effective protection', () => {
    const result = simulatePolicy({ enabled: true, killSwitch: true });
    expect(result.valid).toBe(true);
    expect(result.effective).toMatchObject({ enabled: false, failClosed: false });
  });

  test('builds a bundle and rejects expiry and rollback', () => {
    const bundle = createPolicyBundle(policy(), BUNDLE_OPTIONS);

    expect(bundle).toMatchObject({ policyVersion: 4, rollbackCounter: 7, policy: policy() });
    expect(validatePolicyBundle(bundle, NOW, 6).valid).toBe(true);
    expect(validatePolicyBundle(bundle, NOW, 8).errors[0]).toMatch(/rollback/);
    expect(validatePolicyBundle(bundle, NOW + 86_400_001, null).errors[0]).toMatch(/expired/);
    expect(validatePolicyBundle({ ...bundle, policyVersion: 0 }).errors[0]).toMatch(/policyVersion/);
  });

  test('refuses to bundle an invalid policy', () => {
    expect(() => createPolicyBundle({ unexpected: true }, BUNDLE_OPTIONS))
      .toThrow(/policy is invalid/);
  });

  test('bundle validation never echoes policy values', () => {
    const result = validatePolicyBundle({
      schemaVersion: 1,
      policyVersion: 1,
      issuedAt: NOW,
      expiresAt: NOW + 1000,
      rollbackCounter: 0,
      policy: {
        enabled: 'yes',
        siem: { authToken: PII_SENTINEL },
        companySecrets: { rules: [rule(1, { pattern: PII_SENTINEL })] },
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).not.toContain(PII_SENTINEL);
    expect(result.errors.join(' ')).toMatch(/companySecrets|enabled|siem/);
  });
});
