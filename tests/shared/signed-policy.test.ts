import {
  POLICY_BUNDLE_SCHEMA_VERSION,
  SIGNED_POLICY_STORAGE_KEY,
  parsePolicyBundle,
  policyBundleErrors,
  selectPolicyState,
  signedPolicyState,
} from '../../src/shared/signed-policy';
import { EMPTY_MANAGED_POLICY_STATE, type ManagedPolicyState } from '../../src/shared/managed-policy';

const NOW = 1_800_000_000_000;

function bundle(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: POLICY_BUNDLE_SCHEMA_VERSION,
    policyVersion: 2,
    issuedAt: NOW - 1000,
    expiresAt: NOW + 86_400_000,
    rollbackCounter: 4,
    policy: { enabled: false, failClosed: true },
    ...overrides,
  };
}

function stored(overrides: Record<string, unknown> = {}) {
  return {
    ...bundle(),
    keyId: '00112233445566778899aabbccddeeff',
    verifiedAt: NOW,
    signatureRequired: true,
    ...overrides,
  };
}

describe('signed policy bundles', () => {
  test('parses a valid bundle', () => {
    expect(parsePolicyBundle(bundle())).toMatchObject({
      schemaVersion: 1,
      policyVersion: 2,
      rollbackCounter: 4,
      policy: { enabled: false, failClosed: true },
    });
    expect(SIGNED_POLICY_STORAGE_KEY).toBe('pg_signed_policy');
  });

  test.each([
    ['schema', { schemaVersion: 2 }],
    ['policyVersion', { policyVersion: 0 }],
    ['issuedAt', { issuedAt: 0 }],
    ['expiresAt', { expiresAt: NOW - 2000 }],
    ['counter', { rollbackCounter: -1 }],
    ['policy', { policy: [] }],
    ['policy missing', { policy: undefined }],
  ])('rejects an invalid %s', (_name, overrides) => {
    expect(() => parsePolicyBundle(bundle(overrides))).toThrow();
  });

  test('reports expiry, rollback, and policy errors', () => {
    const expired = parsePolicyBundle(bundle({ expiresAt: NOW - 1, issuedAt: NOW - 2000 }));
    expect(policyBundleErrors(expired, NOW, null)).toContain('policy bundle is expired');

    const current = parsePolicyBundle(bundle());
    expect(policyBundleErrors(current, NOW, 5)[0]).toMatch(/rollback rejected/);

    const invalid = parsePolicyBundle(bundle({ policy: { unexpected: true } }));
    expect(policyBundleErrors(invalid, NOW, null).join(' ')).toMatch(/Unknown policy key/);
  });

  test('turns a valid stored bundle into an active managed state', () => {
    const state = signedPolicyState(stored(), NOW);
    expect(state.active).toBe(true);
    expect(state.source).toBe('signed');
    expect(state.locked).toEqual(['enabled', 'failClosed'].sort());
    expect(state.bundle?.keyId).toBe('00112233445566778899aabbccddeeff');
  });

  test('deactivates expired, invalid, and missing state', () => {
    expect(signedPolicyState(undefined, NOW)).toMatchObject({ active: false, errors: [] });
    expect(signedPolicyState(stored({ expiresAt: NOW - 1, issuedAt: NOW - 2000 }), NOW)).toMatchObject({
      active: false,
      source: 'signed',
    });
    expect(signedPolicyState({ nope: true }, NOW)).toMatchObject({ active: false, source: 'signed' });
  });

  test('prefers an active Chrome managed policy over a signed bundle', () => {
    const chromeManaged: ManagedPolicyState = {
      active: true,
      policy: { enabled: true },
      locked: ['enabled'],
      errors: [],
    };
    const signed = signedPolicyState(stored(), NOW);
    expect(selectPolicyState(chromeManaged, signed)).toBe(chromeManaged);
    expect(selectPolicyState(EMPTY_MANAGED_POLICY_STATE, signed)).toBe(signed);
    expect(selectPolicyState(EMPTY_MANAGED_POLICY_STATE, signedPolicyState(undefined, NOW))).toBe(
      EMPTY_MANAGED_POLICY_STATE,
    );
  });
});
