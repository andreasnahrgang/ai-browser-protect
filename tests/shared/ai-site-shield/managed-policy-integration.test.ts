import {
  applyManagedPolicy,
  validateManagedPolicy,
  type ManagedPolicyState,
} from '../../../src/shared/managed-policy';
import { DEFAULT_AI_SITE_SHIELD_POLICY } from '../../../src/shared/ai-site-shield/policy';
import { DEFAULT_SETTINGS } from '../../../src/shared/constants';

function state(policy: ManagedPolicyState['policy']): ManagedPolicyState {
  return {
    active: true,
    policy,
    locked: Object.keys(policy) as ManagedPolicyState['locked'],
    errors: [],
  };
}

describe('ai site shield managed policy integration', () => {
  test('validates and normalizes the namespace', () => {
    const { policy, errors } = validateManagedPolicy({
      aiSiteShield: {
        enabled: true,
        mode: 'warn',
        allowlist: ['Example.com'],
        syncIntervalMinutes: 720,
      },
    });

    expect(errors).toEqual([]);
    expect(policy.aiSiteShield).toEqual({
      enabled: true,
      mode: 'warn',
      allowlist: ['example.com'],
      customBlocklist: [],
      syncIntervalMinutes: 720,
    });
  });

  test('rejects invalid nested values', () => {
    const { policy, errors } = validateManagedPolicy({
      aiSiteShield: { mode: 'other', syncIntervalMinutes: 5 },
    });

    expect(policy.aiSiteShield).toBeUndefined();
    expect(errors).toEqual([
      'mode must be block, warn or mixed.',
      'syncIntervalMinutes must be an integer between 60 and 1440.',
    ]);
  });

  test('merges a partial managed block over defaults and local values', () => {
    const local = DEFAULT_SETTINGS;
    const merged = applyManagedPolicy(
      local,
      state({ aiSiteShield: { enabled: true } as never }),
    );

    expect(merged.aiSiteShield).toEqual({ ...DEFAULT_AI_SITE_SHIELD_POLICY, enabled: true });
  });
});
