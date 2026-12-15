import {
  DEFAULT_AI_SITE_SHIELD_POLICY,
  isAiSiteAllowed,
  normalizeAiSiteShieldPolicy,
} from '../../../src/shared/ai-site-shield/policy';

describe('ai site shield policy', () => {
  test('returns defaults for an absent value', () => {
    expect(normalizeAiSiteShieldPolicy(undefined)).toEqual({
      config: DEFAULT_AI_SITE_SHIELD_POLICY,
      errors: [],
    });
  });

  test('rejects non-object values and wrong field types', () => {
    expect(normalizeAiSiteShieldPolicy([]).errors).toEqual(['aiSiteShield must be an object.']);
    expect(normalizeAiSiteShieldPolicy({ enabled: 'yes', mode: 'other' }).errors).toEqual([
      'enabled must be a boolean.',
      'mode must be block, warn or mixed.',
    ]);
    expect(normalizeAiSiteShieldPolicy({ syncIntervalMinutes: 59 }).errors).toHaveLength(1);
    expect(normalizeAiSiteShieldPolicy({ syncIntervalMinutes: 1.5 }).errors).toHaveLength(1);
    expect(normalizeAiSiteShieldPolicy({ allowlist: 'x.com' }).errors).toEqual([
      'allowlist must be an array.',
    ]);
    expect(normalizeAiSiteShieldPolicy({ customBlocklist: ['bad_domain'] }).errors).toEqual([
      'customBlocklist contains an invalid domain.',
    ]);
  });

  test('normalizes valid values and dedupes domains', () => {
    const { config, errors } = normalizeAiSiteShieldPolicy({
      enabled: true,
      mode: 'block',
      syncIntervalMinutes: 60,
      allowlist: ['B.example.com', 'b.example.com', 'a.example'],
      customBlocklist: ['c.example'],
    });

    expect(errors).toEqual([]);
    expect(config).toEqual({
      enabled: true,
      mode: 'block',
      syncIntervalMinutes: 60,
      allowlist: ['a.example', 'b.example.com'],
      customBlocklist: ['c.example'],
    });
  });

  test('allowlist matches on a label boundary', () => {
    expect(isAiSiteAllowed('chat.example.com', ['example.com'])).toBe(true);
    expect(isAiSiteAllowed('notexample.com', ['example.com'])).toBe(false);
    expect(isAiSiteAllowed('other.com', ['example.com'])).toBe(false);
  });
});
