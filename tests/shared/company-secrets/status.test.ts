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
    lastErrorCode: null,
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
    expect(normalizeCompanySecretsStatus(status({ rejectedRules: ['nope' as never] }))).toBeNull();
    expect(
      normalizeCompanySecretsStatus(
        status({ rejectedRules: [{ index: 0, pattern: 'x'.repeat(513), reason: 'r' }] }),
      ),
    ).toBeNull();
    expect(
      normalizeCompanySecretsStatus(
        status({ rejectedRules: [{ index: 0, pattern: 'x', reason: 'r'.repeat(201) }] }),
      ),
    ).toBeNull();
  });

  test('rejects malformed timestamps and errors', () => {
    expect(normalizeCompanySecretsStatus(status({ lastSyncAt: -1 }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ lastSyncAt: Number.NaN }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ cacheAgeHours: -1 }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ lastError: 7 as never }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ lastError: 'x'.repeat(501) }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ lastErrorCode: 7 as never }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ lastErrorCode: 'x'.repeat(65) }))).toBeNull();
  });

  test('keeps a structured error code beside its message', () => {
    const rejected = status({
      source: 'none',
      signatureState: 'invalid',
      lastError: 'PACK_SIGNATURE_INVALID: signature mismatch',
      lastErrorCode: 'PACK_SIGNATURE_INVALID',
    });
    expect(normalizeCompanySecretsStatus(rejected)).toEqual(rejected);
  });

  test('rejects non-object and array inputs', () => {
    expect(normalizeCompanySecretsStatus(null)).toBeNull();
    expect(normalizeCompanySecretsStatus([])).toBeNull();
    expect(normalizeCompanySecretsStatus('status')).toBeNull();
  });

  test('rejects malformed optional identities and rejected-rule arrays', () => {
    expect(normalizeCompanySecretsStatus(status({ packId: 'x'.repeat(201) }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ packVersion: 'x'.repeat(65) }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ activeRuleCount: 1001 }))).toBeNull();
    expect(normalizeCompanySecretsStatus(status({ rejectedRules: 'none' as never }))).toBeNull();
    expect(
      normalizeCompanySecretsStatus(
        status({
          rejectedRules: Array.from({ length: 1001 }, (_, index) => ({
            index,
            pattern: 'x',
            reason: 'r',
          })),
        }),
      ),
    ).toBeNull();
  });

  test('accepts an integer cache age and a null error', () => {
    expect(normalizeCompanySecretsStatus(status({ cacheAgeHours: 0, lastError: null }))).toEqual(
      status({ cacheAgeHours: 0, lastError: null }),
    );
  });
});
