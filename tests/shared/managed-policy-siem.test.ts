import { applyManagedPolicy, EMPTY_MANAGED_POLICY_STATE, validateManagedPolicy } from '../../src/shared/managed-policy';
import type { Settings } from '../../src/shared/message-types';

const baseSettings = { customSites: [], curatedUrls: [] } as unknown as Settings;

describe('managed policy siem block', () => {
  test('accepts a valid siem block with enabled and authMode, applies and locks it', () => {
    const { policy, errors } = validateManagedPolicy({
      siem: { enabled: true, authMode: 'mtls' },
    });
    expect(errors).toEqual([]);
    expect(policy.siem).toEqual({ enabled: true, authMode: 'mtls' });

    const merged = applyManagedPolicy(baseSettings, {
      ...EMPTY_MANAGED_POLICY_STATE,
      active: true,
      policy,
      locked: ['siem'],
    });
    expect(merged.siem).toEqual({ enabled: true, authMode: 'mtls' });
  });

  test('rejects legacy endpoint and authToken keys fail-closed without echoing values', () => {
    const secret = 'synthetic-token-value';
    const endpoint = 'https://siem.example/ingest';
    const { policy, errors } = validateManagedPolicy({
      siem: { enabled: true, endpoint, authToken: secret },
    });

    expect(errors).toEqual(expect.arrayContaining([
      'Unknown siem key "endpoint".',
      'Unknown siem key "authToken".',
    ]));
    expect(errors.join(' ')).not.toContain(secret);
    expect(errors.join(' ')).not.toContain(endpoint);
    expect(policy.siem).toBeUndefined();
  });

  test('accepts a valid authMode and rejects an unknown one', () => {
    const ok = validateManagedPolicy({ siem: { enabled: true, authMode: 'mtls' } });
    expect(ok.errors).toEqual([]);
    expect(ok.policy.siem).toEqual({ enabled: true, authMode: 'mtls' });

    const bad = validateManagedPolicy({ siem: { enabled: true, authMode: 'none' } });
    expect(bad.errors).toEqual(['siem.authMode must be "bearer" or "mtls".']);
    expect(bad.policy.siem).toBeUndefined();
  });

  test('rejects unknown keys and a non-boolean enabled', () => {
    const { errors } = validateManagedPolicy({ siem: { enabled: 'yes', batch: 1 } });
    expect(errors).toEqual(expect.arrayContaining([
      'siem.enabled must be a boolean.',
      'Unknown siem key "batch".',
    ]));
  });

  test('an invalid siem block does not block other policy fields', () => {
    const { policy, errors } = validateManagedPolicy({
      failClosed: true,
      siem: { enabled: true, authMode: 'none' },
    });
    expect(errors).toContain('siem.authMode must be "bearer" or "mtls".');
    expect(policy.failClosed).toBe(true);
    expect(policy.siem).toBeUndefined();
  });

  test('a missing siem block leaves settings untouched', () => {
    const merged = applyManagedPolicy(baseSettings, {
      ...EMPTY_MANAGED_POLICY_STATE,
      active: true,
      policy: {},
    });
    expect(merged.siem).toBeUndefined();
  });
});
