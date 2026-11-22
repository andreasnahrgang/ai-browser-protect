import { companySecretsPill } from '../../src/popup/popup-company-secrets';
import type { CompanySecretsStatus } from '../../src/shared/company-secrets/status';

const NOW = 1_700_000_000_000;

function status(overrides: Partial<CompanySecretsStatus> = {}): CompanySecretsStatus {
  return {
    hostState: 'reachable',
    source: 'native',
    packId: 'tenant-pack',
    packVersion: '1.0.0',
    signatureState: 'verified',
    activeRuleCount: 10,
    rejectedRules: [],
    lastSyncAt: NOW - 5 * 60_000,
    lastError: null,
    lastErrorCode: null,
    cacheAgeHours: null,
    ...overrides,
  };
}

describe('popup Company Secrets pill', () => {
  test('is hidden when nothing has been configured', () => {
    expect(
      companySecretsPill(
        status({
          hostState: 'not-installed',
          source: 'none',
          packId: null,
          packVersion: null,
          signatureState: 'unknown',
          activeRuleCount: 0,
          lastSyncAt: null,
        }),
        NOW,
      ),
    ).toBeNull();
    expect(companySecretsPill(null, NOW)).toBeNull();
  });

  test('shows the active count, pack version, and sync age for a working layer', () => {
    const pill = companySecretsPill(status(), NOW);

    expect(pill).toEqual(
      expect.objectContaining({ label: '10 rules · v1.0.0 · 5m ago', tone: 'ok' }),
    );
    expect(pill?.title).toContain('tenant-pack v1.0.0');
    expect(pill?.title).toContain('5m ago');
  });

  test('marks a cache-backed set as degraded and includes its age', () => {
    const pill = companySecretsPill(
      status({ hostState: 'not-installed', source: 'cache', cacheAgeHours: 3.4 }),
      NOW,
    );

    expect(pill).toEqual(
      expect.objectContaining({ label: 'cached · v1.0.0 · 3h old', tone: 'muted' }),
    );
    expect(pill?.title).toContain('native host is not installed');
  });

  test('distinguishes a missing host, a bad signature, a rejected pack, and revocation', () => {
    expect(
      companySecretsPill(status({ hostState: 'not-installed', source: 'none' }), NOW)?.label,
    ).toBe('host not installed');

    const signature = companySecretsPill(
      status({
        source: 'none',
        signatureState: 'invalid',
        lastErrorCode: 'PACK_SIGNATURE_INVALID',
        lastError: 'PACK_SIGNATURE_INVALID: mismatch',
      }),
      NOW,
    );
    expect(signature).toEqual(
      expect.objectContaining({ label: 'signature invalid', tone: 'danger' }),
    );

    expect(
      companySecretsPill(
        status({
          signatureState: 'invalid',
          lastErrorCode: 'PACK_UNSUPPORTED',
          lastError: 'PACK_UNSUPPORTED: schema 3',
        }),
        NOW,
      )?.label,
    ).toBe('pack rejected');

    expect(
      companySecretsPill(
        status({
          source: 'none',
          activeRuleCount: 0,
          signatureState: 'invalid',
          lastErrorCode: 'PACK_REVOKED',
        }),
        NOW,
      ),
    ).toEqual(expect.objectContaining({ label: 'revoked', tone: 'danger' }));
  });

  test('surfaces runtime rule rejections before a generic working state', () => {
    const pill = companySecretsPill(
      status({
        activeRuleCount: 1,
        rejectedRules: [
          { index: 0, pattern: '(', reason: 'invalid regex' },
          { index: 1, pattern: 'x', reason: 'invalid regex' },
        ],
      }),
      NOW,
    );

    expect(pill).toEqual(expect.objectContaining({ label: '2 rejected', tone: 'danger' }));
    expect(pill?.title).toContain('1 rule active');
  });

  test('reports a non-pack host error without calling it a pack rejection', () => {
    const pill = companySecretsPill(
      status({ lastErrorCode: 'HOST_TIMEOUT', lastError: 'HOST_TIMEOUT: host did not answer' }),
      NOW,
    );

    expect(pill).toEqual(expect.objectContaining({ label: 'host error', tone: 'danger' }));
  });

  test('drops a missing pack version and sync time from the compact label', () => {
    expect(companySecretsPill(status({ packVersion: null, lastSyncAt: null }), NOW)?.label).toBe(
      '10 rules',
    );
    expect(
      companySecretsPill(
        status({ source: 'cache', hostState: 'not-installed', cacheAgeHours: null }),
        NOW,
      )?.label,
    ).toBe('cached · v1.0.0');
  });

  test('ages a sync in days once it is old enough', () => {
    const pill = companySecretsPill(status({ lastSyncAt: NOW - 2 * 24 * 60 * 60_000 }), NOW);

    expect(pill?.label).toContain('2d ago');
  });

  test('labels a sync from this minute and a rejection without a code', () => {
    expect(companySecretsPill(status({ lastSyncAt: NOW }), NOW)?.label).toContain('just now');

    const rejected = companySecretsPill(
      status({
        source: 'none',
        activeRuleCount: 0,
        signatureState: 'invalid',
        lastError: null,
        lastErrorCode: null,
      }),
      NOW,
    );
    expect(rejected).toEqual(expect.objectContaining({ label: 'pack rejected', tone: 'danger' }));
    expect(rejected?.title).toContain('the pack was rejected');
    expect(rejected?.title).toContain('No rules are active');
  });

  test('labels an authoritative empty tenant as no rules', () => {
    expect(
      companySecretsPill(
        status({ source: 'none', activeRuleCount: 0, packId: null, packVersion: null }),
        NOW,
      ),
    ).toEqual(expect.objectContaining({ label: 'no rules', tone: 'muted' }));
  });
});
