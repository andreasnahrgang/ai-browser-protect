import { GROUP_NAMES } from '../../src/shared/category-groups';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import type { Settings } from '../../src/shared/message-types';
import {
  applyKillSwitchLock,
  applyManagedPolicy,
  validateManagedPolicy,
  type ManagedPolicyState,
} from '../../src/shared/managed-policy';

function state(policy: Partial<Settings>, locked: (keyof Settings)[] = []): ManagedPolicyState {
  return { active: true, policy, locked, errors: [] };
}

describe('managed policy group thresholds', () => {
  test('accepts thresholds between 0 and 1 for known groups', () => {
    const value = { [GROUP_NAMES[0]]: 0, [GROUP_NAMES[1]]: 1 };
    const { policy, errors } = validateManagedPolicy({ groupThresholds: value });

    expect(errors).toEqual([]);
    expect(policy.groupThresholds).toEqual(value);
  });

  test.each([
    ['a non-object', 0.5],
    ['an array', [0.5]],
    ['an unknown group', { notARealGroup: 0.5 }],
    ['a non-number threshold', { [GROUP_NAMES[0]]: '0.5' }],
    ['a negative threshold', { [GROUP_NAMES[0]]: -0.1 }],
    ['a threshold above one', { [GROUP_NAMES[0]]: 1.1 }],
    ['NaN', { [GROUP_NAMES[0]]: Number.NaN }],
  ])('rejects %s', (_label, value) => {
    const { policy, errors } = validateManagedPolicy({ groupThresholds: value });

    expect(errors).toEqual(['Invalid value for policy key "groupThresholds".']);
    expect(policy).toEqual({});
  });
});

describe('applyManagedPolicy custom sites', () => {
  test('folds custom sites into curated urls without duplicates', () => {
    const local: Settings = {
      ...DEFAULT_SETTINGS,
      customSites: ['chat.example.com', 'ai.example.org'],
      curatedUrls: ['https://chat.example.com', 'https://existing.example.com'],
    };

    const merged = applyManagedPolicy(local, state({}));

    expect(merged.curatedUrls).toEqual([
      'https://chat.example.com',
      'https://existing.example.com',
      'https://ai.example.org',
    ]);
  });

  test('keeps curated urls untouched without custom sites', () => {
    const local: Settings = {
      ...DEFAULT_SETTINGS,
      customSites: [],
      curatedUrls: ['https://existing.example.com'],
    };

    expect(applyManagedPolicy(local, state({})).curatedUrls).toEqual(['https://existing.example.com']);
  });

  test('returns local settings unchanged when the policy is inactive', () => {
    const local: Settings = { ...DEFAULT_SETTINGS };
    const inactive: ManagedPolicyState = { active: false, policy: {}, locked: [], errors: [] };

    expect(applyManagedPolicy(local, inactive)).toBe(local);
  });

  test('kill switch disables detection even when the bundle enables it', () => {
    const merged = applyManagedPolicy({ ...DEFAULT_SETTINGS, enabled: true }, state({ enabled: true, killSwitch: true }));

    expect(merged.enabled).toBe(false);
  });
});

describe('applyKillSwitchLock', () => {
  test('locks the master switch while the kill switch is active', () => {
    const locked = applyKillSwitchLock(state({ killSwitch: true }));

    expect(locked.locked).toEqual(['enabled']);
  });

  test('does not duplicate an existing enabled lock', () => {
    const input = state({ killSwitch: true }, ['minConfidence', 'enabled']);

    expect(applyKillSwitchLock(input)).toBe(input);
  });

  test('leaves the state untouched when the kill switch is off', () => {
    const input = state({ killSwitch: false });

    expect(applyKillSwitchLock(input)).toBe(input);
  });
});
