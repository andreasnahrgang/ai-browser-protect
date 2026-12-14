import {
  POLICY_BUNDLE_MAX_BYTES,
  POLICY_BUNDLE_SCHEMA_VERSION,
  SIGNED_POLICY_STORAGE_KEY,
  SignedPolicyError,
  isPolicyBundleExpired,
  parsePolicyBundle,
  policyBundleErrors,
  selectPolicyState,
  signedPolicyState,
} from '../../src/console-core/signing-core';
import { EMPTY_MANAGED_POLICY_STATE } from '../../src/shared/managed-policy';

const NOW = 1_800_000_000_000;
const PII_SENTINEL = 'sk-live-SENTINEL-DO-NOT-ECHO';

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

describe('signing core', () => {
  test('parses a valid bundle and keeps the storage key stable', () => {
    expect(parsePolicyBundle(bundle())).toMatchObject({
      schemaVersion: 1,
      policyVersion: 2,
      rollbackCounter: 4,
      policy: { enabled: false, failClosed: true },
    });
    expect(SIGNED_POLICY_STORAGE_KEY).toBe('pg_signed_policy');
  });

  test.each([
    ['schema', bundle({ schemaVersion: 2 })],
    ['policyVersion', bundle({ policyVersion: 0 })],
    ['issuedAt', bundle({ issuedAt: 0 })],
    ['expiresAt', bundle({ expiresAt: NOW - 2000 })],
    ['counter', bundle({ rollbackCounter: -1 })],
    ['policy', bundle({ policy: [] })],
    ['policy missing', bundle({ policy: undefined })],
    ['oversized policy', bundle({ policy: { blob: 'x'.repeat(POLICY_BUNDLE_MAX_BYTES) } })],
    ['missing bundle', null],
  ])('rejects an invalid %s', (_name, raw) => {
    expect(() => parsePolicyBundle(raw)).toThrow(SignedPolicyError);
  });

  test('parse errors name the field without echoing policy or secret values', () => {
    const error = (() => {
      try {
        parsePolicyBundle(bundle({ schemaVersion: 2, policy: { siem: { authToken: PII_SENTINEL } } }));
      } catch (cause) {
        return cause as Error;
      }
      throw new Error('expected a parse failure');
    })();
    expect(error.message).toMatch(/schemaVersion/);
    expect(error.message).not.toContain(PII_SENTINEL);
  });

  test('reports expiry, rollback, and policy errors', () => {
    const expired = parsePolicyBundle(bundle({ expiresAt: NOW - 1, issuedAt: NOW - 2000 }));
    expect(policyBundleErrors(expired, NOW, null)).toEqual(['policy bundle is expired']);

    expect(policyBundleErrors(parsePolicyBundle(bundle()), NOW, null)).toEqual([]);
    expect(policyBundleErrors(parsePolicyBundle(bundle()), NOW, 5)).toEqual([
      'policy rollback rejected: bundle counter 4 is below 5',
    ]);
    expect(policyBundleErrors(
      parsePolicyBundle(bundle({ policy: { unexpected: true } })),
      NOW,
      null,
    ).join(' ')).toMatch(/Unknown policy key/);
    expect(isPolicyBundleExpired(expired, NOW)).toBe(true);
    expect(isPolicyBundleExpired(parsePolicyBundle(bundle()), NOW)).toBe(false);
  });

  test('signedPolicyState is inactive without a bundle and for invalid storage', () => {
    expect(signedPolicyState(undefined, NOW)).toEqual({
      active: false, policy: {}, locked: [], errors: [],
    });
    expect(signedPolicyState({ schemaVersion: 7 }, NOW)).toMatchObject({
      active: false,
      locked: [],
      source: 'signed',
    });
  });

  test('signedPolicyState keeps an expired bundle visible but inactive', () => {
    const expired = stored({ expiresAt: NOW - 1 });
    const state = signedPolicyState(expired, NOW);
    expect(state).toMatchObject({ active: false, errors: ['policy bundle is expired'], source: 'signed' });
    expect(state.bundle).toMatchObject({ keyId: stored().keyId, signatureRequired: true });
  });

  test('signedPolicyState locks the fields of a valid bundle and normalizes a bad key id', () => {
    expect(signedPolicyState(stored(), NOW)).toMatchObject({
      active: true,
      locked: ['enabled', 'failClosed'],
      errors: [],
      source: 'signed',
    });
    expect(signedPolicyState(stored({ keyId: 'not-a-key-id' }), NOW).bundle?.keyId).toBeNull();
  });

  test('selectPolicyState prefers an active chrome policy, then a signed bundle', () => {
    const chromeManaged = {
      ...EMPTY_MANAGED_POLICY_STATE,
      active: true,
      policy: { enabled: true },
      locked: ['enabled' as const],
    };
    expect(selectPolicyState(chromeManaged, signedPolicyState(stored(), NOW))).toBe(chromeManaged);
    expect(selectPolicyState(EMPTY_MANAGED_POLICY_STATE, signedPolicyState(stored(), NOW)))
      .toMatchObject({ source: 'signed', active: true });
  });
});
