import {
  isCompanySecretsStatus,
  normalizeCompanySecretsStatus,
  type CompanySecretsStatus,
} from '../../../src/shared/company-secrets/status';

function status(overrides: Partial<CompanySecretsStatus> = {}): CompanySecretsStatus {
  return {
    hostState: 'reachable',
    source: 'native',
    packId: 'fixture-pack',
    packVersion: '1.0.0',
    signatureState: 'verified',
    activeRuleCount: 10,
    rejectedRules: [],
    lastSyncAt: 1_700_000_000_000,
    lastError: null,
    cacheAgeHours: null,
    ...overrides,
  };
}

describe('company-secrets status contract', () => {
  test('accepts a complete native status', () => {
    expect(normalizeCompanySecretsStatus(status())).toEqual(status());
    expect(isCompanySecretsStatus(status())).toBe(true);
  });

  test('accepts cache degradation and rejected-rule details', () => {
    const cached = status({
      hostState: 'not-installed',
      source: 'cache',
      signatureState: 'unsigned-legacy',
      rejectedRules: [{ index: 2, pattern: '(', reason: 'invalid regex' }],
      cacheAgeHours: 12,
      lastError: 'native host unavailable',
    });
    expect(normalizeCompanySecretsStatus(cached)).toEqual(cached);
  });

  test('rejects unknown enum members', () => {
    expect(normalizeCompanySecretsStatus(status({ hostState: 'weird' as never }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ source: 'remote' as never }))).toBeNull();
    expect(
      normalizeCompanySecretsStatus(status({ signatureState: 'trusted' as never })),
    ).toBeNull();
  });

  test('rejects malformed counts and rejected-rule entries', () => {
    expect(normalizeCompanySecretsStatus(status({ activeRuleCount: -1 }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ activeRuleCount: 1.5 }))).toBeNull();
    expect(
      normalizeCompanySecretsStatus(
        status({ rejectedRules: [{ index: -1, pattern: '(', reason: 'x' }] }),
      ),
    ).toBeNull();
    expect(
      normalizeCompanySecretsStatus(
        status({ rejectedRules: [{ index: 0, pattern: '(', reason: 7 as never }] }),
      ),
    ).toBeNull();
  });

  test('rejects malformed timestamps and errors', () => {
    expect(normalizeCompanySecretsStatus(status({ lastSyncAt: -1 }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ lastSyncAt: Number.NaN }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ cacheAgeHours: -1 }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ lastError: 7 as never }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ lastError: 'x'.repeat(501) }))).toBeNull();
  });

  test('rejects non-object and array inputs', () => {
    expect(normalizeCompanySecretsStatus(null)).toBeNull();
    expect(normalizeCompanySecretsStatus([])).toBeNull();
    expect(normalizeCompanySecretsStatus('status')).toBeNull();
  });
});
