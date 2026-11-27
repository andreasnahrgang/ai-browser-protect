import {
  COMPANY_SECRET_STORAGE_KEYS,
  isVersionAtLeast,
  parseCompanySecretsPackStatus,
} from '../../src/shared/company-secrets';

describe('company pack status', () => {
  test('owns a storage key separate from the rule cache', () => {
    expect(COMPANY_SECRET_STORAGE_KEYS.STATUS).toBe('companySecretsStatus');
  });

  test('round-trips a verified pack', () => {
    const parsed = parseCompanySecretsPackStatus({
      packId: 'acme-pack',
      packVersion: '1.2.0',
      publisher: 'ACME',
      tenantId: 'acme',
      signatureState: 'verified',
      ruleCount: 10,
      enabledCount: 8,
      minExtensionVersion: '0.5.0',
      versionUnsupported: false,
      receivedAt: 1_700_000_000_000,
    });

    expect(parsed).toEqual({
      packId: 'acme-pack',
      packVersion: '1.2.0',
      publisher: 'ACME',
      tenantId: 'acme',
      signatureState: 'verified',
      ruleCount: 10,
      enabledCount: 8,
      minExtensionVersion: '0.5.0',
      versionUnsupported: false,
      receivedAt: 1_700_000_000_000,
    });
  });

  test('keeps a rejection that carries no pack metadata', () => {
    const parsed = parseCompanySecretsPackStatus({
      packId: '',
      packVersion: '',
      publisher: '',
      signatureState: 'unknown',
      ruleCount: 0,
      enabledCount: 0,
      versionUnsupported: false,
      rejectionCode: 'PACK_REVOKED',
      rejectionReason: 'pack "acme" or its key is revoked',
      receivedAt: 5,
    });

    expect(parsed?.rejectionCode).toBe('PACK_REVOKED');
    expect(parsed?.versionUnsupported).toBe(false);
  });

  test('refuses a record without a pack and without a rejection', () => {
    expect(parseCompanySecretsPackStatus({ ruleCount: 3 })).toBeNull();
    expect(parseCompanySecretsPackStatus(null)).toBeNull();
    expect(parseCompanySecretsPackStatus('nope')).toBeNull();
  });

  test('refuses an unknown signature state rather than trusting it', () => {
    const parsed = parseCompanySecretsPackStatus({
      packId: 'acme-pack',
      packVersion: '1.0.0',
      publisher: 'ACME',
      signatureState: 'probably-fine',
      ruleCount: 1,
      enabledCount: 1,
      receivedAt: 1,
    });

    expect(parsed).toBeNull();
  });

  test('bounds the fields it reads from storage', () => {
    const parsed = parseCompanySecretsPackStatus({
      packId: 'x'.repeat(200),
      packVersion: '1.0.0',
      publisher: 'ACME',
      signatureState: 'verified',
      ruleCount: 99_999,
      enabledCount: 1,
      receivedAt: 1,
    });

    // An over-long id fails the bound, so the record is not a pack.
    expect(parsed).toBeNull();
  });

  test('round-trips a severity distribution and drops an incomplete one', () => {
    const base = {
      packId: 'acme-pack',
      packVersion: '1.2.0',
      publisher: 'ACME',
      signatureState: 'verified',
      ruleCount: 10,
      enabledCount: 8,
      versionUnsupported: false,
      receivedAt: 1,
    };

    expect(
      parseCompanySecretsPackStatus({ ...base, severityCounts: { high: 5, medium: 2, low: 1 } })
        ?.severityCounts,
    ).toEqual({ high: 5, medium: 2, low: 1 });

    expect(
      parseCompanySecretsPackStatus({ ...base, severityCounts: { high: 5, medium: 2 } })
        ?.severityCounts,
    ).toBeUndefined();
  });
});

describe('isVersionAtLeast', () => {
  test('compares part by part, not as strings', () => {
    expect(isVersionAtLeast('0.10.0', '0.9.9')).toBe(true);
    expect(isVersionAtLeast('0.9.9', '0.10.0')).toBe(false);
    expect(isVersionAtLeast('1.0.0', '1.0.0')).toBe(true);
    expect(isVersionAtLeast('1.0.1', '1.0.0')).toBe(true);
    expect(isVersionAtLeast('1.0.0', '1.0.1')).toBe(false);
  });

  test('treats a missing part as zero', () => {
    expect(isVersionAtLeast('1.0', '1.0.0')).toBe(true);
    expect(isVersionAtLeast('1', '1.0.0')).toBe(true);
    expect(isVersionAtLeast('1.0.0', '1')).toBe(true);
  });

  test('ignores a pre-release or build suffix', () => {
    expect(isVersionAtLeast('1.2.3-beta.1', '1.2.3')).toBe(true);
    expect(isVersionAtLeast('1.2.3+build.7', '1.2.3')).toBe(true);
  });

  test('is fail-closed for an unparseable version', () => {
    expect(isVersionAtLeast('', '1.0.0')).toBe(false);
    expect(isVersionAtLeast('dev', '1.0.0')).toBe(false);
    expect(isVersionAtLeast('1.0.0', 'dev')).toBe(false);
  });
});
