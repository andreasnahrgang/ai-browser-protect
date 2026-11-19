import {
  getCompanySecretsStatus,
  resetCompanySecretsStatus,
  setCompanySecretsStatus,
} from '../../../src/background/company-secrets/company-secrets-status';
import type { CompanySecretsStatus } from '../../../src/shared/company-secrets/status';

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

describe('company secrets status store', () => {
  afterEach(() => {
    resetCompanySecretsStatus();
  });

  test('starts empty: no sync has completed', () => {
    expect(getCompanySecretsStatus()).toBeNull();
  });

  test('stores a complete status and returns the normalized copy', () => {
    const next = status();
    expect(setCompanySecretsStatus(next)).toBe(true);
    expect(getCompanySecretsStatus()).toEqual(next);
    expect(getCompanySecretsStatus()).not.toBe(next);
  });

  test('ignores a malformed status instead of replacing the known-good one', () => {
    const known = status();
    setCompanySecretsStatus(known);

    expect(setCompanySecretsStatus({ hostState: 'reachable' })).toBe(false);
    expect(getCompanySecretsStatus()).toEqual(known);
  });

  test('reset forgets the status', () => {
    setCompanySecretsStatus(status());
    resetCompanySecretsStatus();
    expect(getCompanySecretsStatus()).toBeNull();
  });
});
