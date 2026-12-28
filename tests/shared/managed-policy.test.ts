import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import type { Settings } from '../../src/shared/message-types';
import {
  applyManagedPolicy,
  loadManagedPolicyState,
  stripLockedSettings,
  validateManagedPolicy,
  type ManagedPolicyState,
} from '../../src/shared/managed-policy';

describe('managed policy validation', () => {
  test('accepts valid values and keeps only those fields', () => {
    const { policy, errors } = validateManagedPolicy({
      enabled: false,
      minConfidence: 0.8,
      nerProvider: 'off',
      sensitivityMode: 'individual',
      failClosed: true,
      auditEnabled: false,
      auditRetentionDays: 30,
      auditMaxEntries: 5_000,
    });

    expect(errors).toEqual([]);
    expect(policy).toEqual({
      enabled: false,
      minConfidence: 0.8,
      nerProvider: 'off',
      sensitivityMode: 'individual',
      failClosed: true,
      auditEnabled: false,
      auditRetentionDays: 30,
      auditMaxEntries: 5_000,
    });
  });

  test('rejects out-of-range values instead of applying them', () => {
    const { policy, errors } = validateManagedPolicy({
      minConfidence: 2,
      contextBoost: -0.1,
      contextWindow: 40,
      enabled: 'yes',
      auditRetentionDays: -1,
      auditMaxEntries: 5,
    });

    expect(policy).toEqual({});
    expect(errors).toEqual(
      expect.arrayContaining([
        'Invalid value for policy key "minConfidence".',
        'Invalid value for policy key "contextBoost".',
        'Invalid value for policy key "contextWindow".',
        'Invalid value for policy key "enabled".',
        'Invalid value for policy key "auditRetentionDays".',
        'Invalid value for policy key "auditMaxEntries".',
      ])
    );
  });

  test('rejects unknown keys', () => {
    const { policy, errors } = validateManagedPolicy({ banana: true });

    expect(policy).toEqual({});
    expect(errors).toEqual(['Unknown policy key "banana".']);
  });

  test('accepts null for the Local AI idle timeout', () => {
    const { policy, errors } = validateManagedPolicy({ localAiUnloadTimeoutMs: null });

    expect(errors).toEqual([]);
    expect(policy.localAiUnloadTimeoutMs).toBeNull();
  });

  test('accepts complete group settings', () => {
    const groupsEnabled = {
      Identity: true,
      Contact: true,
      Financial: true,
      Network: false,
      Location: true,
      Password: true,
      Organization: true,
      'Low-signal': false,
    };
    const { policy, errors } = validateManagedPolicy({ groupsEnabled });

    expect(errors).toEqual([]);
    expect(policy.groupsEnabled).toEqual(groupsEnabled);
  });

  test('rejects a partial group map so a policy cannot silently drop groups', () => {
    const { policy, errors } = validateManagedPolicy({ groupsEnabled: { Identity: true } });

    expect(policy).toEqual({});
    expect(errors).toEqual(['Invalid value for policy key "groupsEnabled".']);
  });

  test('accepts company secrets configuration and rules', () => {
    const { policy, errors } = validateManagedPolicy({
      companySecrets: {
        enabled: true,
        syncIntervalMinutes: 30,
        fallbackToCache: true,
        maxCacheAgeHours: 24,
        rules: [
          {
            id: '550e8400-e29b-41d4-a716-446655440000',
            pattern: 'PRJ-[A-Z]{3}',
            entityType: 'PROJECT_CODE',
            replacementTemplate: 'ANON_PROJECT_$1',
            priority: 150,
            enabled: true,
            source: 'intune',
            version: 1,
          },
        ],
      },
    });

    expect(errors).toEqual([]);
    expect(policy.companySecrets).toEqual({
      enabled: true,
      syncIntervalMinutes: 30,
      fallbackToCache: true,
      maxCacheAgeHours: 24,
    });
  });

  test('rejects malformed company rules but reports them', () => {    const { errors } = validateManagedPolicy({
      companySecrets: {
        enabled: true,
        syncIntervalMinutes: 30,
        fallbackToCache: true,
        maxCacheAgeHours: 24,
        rules: [{ id: '', pattern: '', entityType: 'NOPE', priority: 5 }],
      },
    });

    expect(errors).toEqual(
      expect.arrayContaining([
        'companySecrets.rules[0].id must be a non-empty string.',
        'companySecrets.rules[0].pattern must be a non-empty string.',
        'companySecrets.rules[0].entityType is invalid.',
        'companySecrets.rules[0].priority must be between 100 and 200.',
      ])
    );
  });
  test('accepts v2 rule metadata and rejects unknown schema versions', () => {
    const base = {
      enabled: true,
      syncIntervalMinutes: 30,
      fallbackToCache: true,
      maxCacheAgeHours: 24,
      schemaVersion: 2,
    };
    const valid = validateManagedPolicy({
      companySecrets: {
        ...base,
        rules: [{
          id: '550e8400-e29b-41d4-a716-446655440000',
          pattern: 'PRJ-[A-Z]{3}',
          entityType: 'PROJECT_CODE',
          replacementTemplate: 'ANON_$1',
          priority: 150,
          enabled: true,
          source: 'intune',
          version: 1,
          description: 'Project codes',
          tags: ['finance'],
        }],
      },
    });
    expect(valid.errors).toEqual([]);

    const invalidVersion = validateManagedPolicy({
      companySecrets: { ...base, schemaVersion: 3, rules: [] },
    });
    expect(invalidVersion.errors).toEqual(
      expect.arrayContaining(['companySecrets.schemaVersion must be 1 or 2.'])
    );

    const invalidTags = validateManagedPolicy({
      companySecrets: { ...base, rules: [{
        id: '550e8400-e29b-41d4-a716-446655440000',
        pattern: 'PRJ-[A-Z]{3}',
        entityType: 'PROJECT_CODE',
        replacementTemplate: 'ANON_$1',
        priority: 150,
        enabled: true,
        source: 'intune',
        version: 1,
        tags: ['ok', 2],
      }] },
    });
    expect(invalidTags.errors).toEqual(
      expect.arrayContaining([expect.stringMatching(/tags must be an array of strings/)])
    );
  });

  test('validates enforcement modes and per-site hosts', () => {
    expect(validateManagedPolicy({
      enforcementMode: 'block',
      siteEnforcement: { 'chatgpt.com': 'block', 'claude.ai': 'warn' },
    }).errors).toEqual([]);

    expect(validateManagedPolicy({ enforcementMode: 'nope' }).errors).toEqual([
      'Invalid value for policy key "enforcementMode".',
    ]);
    expect(validateManagedPolicy({
      siteEnforcement: { 'https://chatgpt.com': 'block' },
    }).errors).toEqual(['Invalid value for policy key "siteEnforcement".']);
    expect(validateManagedPolicy({
      siteEnforcement: { 'chatgpt.com': 'nope' },
    }).errors).toEqual(['Invalid value for policy key "siteEnforcement".']);
  });

  test('validates and locks the typing review mode', () => {
    for (const mode of ['off', 'assistive', 'warn', 'block']) {
      expect(validateManagedPolicy({ typingReview: mode })).toEqual({
        policy: { typingReview: mode },
        errors: [],
      });
    }
    expect(validateManagedPolicy({ typingReview: 'shout' }).errors).toEqual([
      'Invalid value for policy key "typingReview".',
    ]);

    const merged = applyManagedPolicy(
      { ...DEFAULT_SETTINGS, typingReview: 'off' },
      {
        active: true,
        policy: { typingReview: 'block' },
        locked: ['typingReview'],
        errors: [],
      },
    );
    expect(merged.typingReview).toBe('block');
    expect(stripLockedSettings({ typingReview: 'warn' }, ['typingReview'])).toEqual({});
  });

  test('validates policy-provided custom sites', () => {
    expect(validateManagedPolicy({ customSites: ['chat.example.com', 'ai.example.org'] }).errors).toEqual([]);
    expect(validateManagedPolicy({ customSites: ['https://chat.example.com'] }).errors).toEqual([
      'Invalid value for policy key "customSites".',
    ]);
    expect(validateManagedPolicy({ customSites: ['chat.example.com', 'chat.example.com'] }).errors).toEqual([
      'Invalid value for policy key "customSites".',
    ]);
    expect(validateManagedPolicy({ customSites: Array.from({ length: 21 }, (_, i) => `site${i}.example.com`) }).errors).toEqual([
      'Invalid value for policy key "customSites".',
    ]);
  });

  test('validates custom entity labels on company rules', () => {
    const base = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      pattern: 'EMP-\\d{6}',
      entityType: 'CUSTOM_SECRET',
      replacementTemplate: 'ANON_$1',
      priority: 150,
      enabled: true,
      source: 'intune',
      version: 1,
    };
    expect(validateManagedPolicy({ companySecrets: { rules: [
      { ...base, customEntityType: 'EMPLOYEE_ID' },
    ] } }).errors).toEqual([]);

    expect(validateManagedPolicy({ companySecrets: { rules: [
      { ...base, customEntityType: 'PERSON' },
    ] } }).errors.join(' ')).toMatch(/customEntityType is invalid/);

    expect(validateManagedPolicy({ companySecrets: { rules: [
      { ...base, entityType: 'PROJECT_CODE', customEntityType: 'EMPLOYEE_ID' },
    ] } }).errors.join(' ')).toMatch(/requires entityType CUSTOM_SECRET/);
  });

  test('accepts paired HTTPS rule URLs and rejects invalid pairs', () => {
    expect(validateManagedPolicy({
      companySecrets: {
        rulesUrl: 'https://rules.example.com/company-secrets.json',
        rulesSignatureUrl: 'https://rules.example.com/company-secrets.json.sig',
      },
    }).errors).toEqual([]);

    expect(validateManagedPolicy({
      companySecrets: { rulesUrl: 'http://rules.example.com/company-secrets.json' },
    }).errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/rulesUrl must be an HTTPS URL/),
    ]));

    expect(validateManagedPolicy({
      companySecrets: { rulesUrl: 'https://rules.example.com/company-secrets.json' },
    }).errors).toEqual(expect.arrayContaining([
      'companySecrets.rulesUrl and rulesSignatureUrl must be configured together.',
    ]));
  });

  test('validates the severity review enforcement level', () => {
    const applied = validateManagedPolicy({
      companySecrets: { enforceSeverity: 'medium' },
    });
    expect(applied.errors).toEqual([]);
    expect(applied.policy.companySecrets?.enforceSeverity).toBe('medium');

    expect(validateManagedPolicy({
      companySecrets: { enforceSeverity: 'high' },
    }).errors).toEqual([]);

    expect(validateManagedPolicy({
      companySecrets: { enforceSeverity: 'low' },
    }).errors).toEqual(['companySecrets.enforceSeverity must be "high" or "medium".']);
  });

  test('validates the company-secrets baseline', () => {
    for (const baseline of ['none', 'core10', 'extended20'] as const) {
      const result = validateManagedPolicy({ companySecrets: { baseline } });
      expect(result.errors).toEqual([]);
      expect(result.policy.companySecrets?.baseline).toBe(baseline);
    }

    const absent = validateManagedPolicy({ companySecrets: { enabled: true } });
    expect(absent.errors).toEqual([]);
    expect(absent.policy.companySecrets).not.toHaveProperty('baseline');

    expect(validateManagedPolicy({
      companySecrets: { baseline: 'everything' },
    }).errors).toEqual(['companySecrets.baseline must be "none", "core10", or "extended20".']);
  });

  test('validates the signed-policy sync interval', () => {
    expect(validateManagedPolicy({ policySyncIntervalMinutes: 15 }).errors).toEqual([]);
    expect(validateManagedPolicy({ policySyncIntervalMinutes: 4 }).errors).toEqual([
      'Invalid value for policy key "policySyncIntervalMinutes".',
    ]);
    expect(validateManagedPolicy({ policySyncIntervalMinutes: 1441 }).errors).toEqual([
      'Invalid value for policy key "policySyncIntervalMinutes".',
    ]);
  });

  test('rejects unsafe or oversized company rule patterns', () => {
    const base = {
      enabled: true,
      syncIntervalMinutes: 30,
      fallbackToCache: true,
      maxCacheAgeHours: 24,
    };
    const rule = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      entityType: 'PROJECT_CODE',
      replacementTemplate: 'ANON_$1',
      priority: 150,
      enabled: true,
      source: 'intune',
      version: 1,
    };
    const lookahead = validateManagedPolicy({
      companySecrets: { ...base, rules: [{ ...rule, pattern: '(?=a)' }] },
    });
    expect(lookahead.errors).toEqual(
      expect.arrayContaining([expect.stringMatching(/unsafe: lookahead/)])
    );

    const oversized = validateManagedPolicy({
      companySecrets: { ...base, rules: [{ ...rule, pattern: 'a'.repeat(2049) }] },
    });
    expect(oversized.errors).toEqual(
      expect.arrayContaining([expect.stringMatching(/exceeds 2048 characters/)])
    );
  });

  test('rejects managed confidence below the schema floor', () => {
    expect(validateManagedPolicy({ minConfidence: 0.01 }).errors).toEqual([
      'Invalid value for policy key "minConfidence".',
    ]);
  });
});

describe('precedence and locks', () => {
  const state: ManagedPolicyState = {
    active: true,
    policy: { enabled: false, minConfidence: 0.9 },
    locked: ['enabled', 'minConfidence'],
    errors: [],
  };

  test('managed values win over local values per field', () => {
    const merged = applyManagedPolicy({ ...DEFAULT_SETTINGS, enabled: true, minConfidence: 0.4 }, state);

    expect(merged.enabled).toBe(false);
    expect(merged.minConfidence).toBe(0.9);
    expect(merged.nerProvider).toBe(DEFAULT_SETTINGS.nerProvider);
  });

  test('merges a partial companySecrets block over the local config', () => {
    const merged = applyManagedPolicy(
      { ...DEFAULT_SETTINGS, companySecrets: { ...DEFAULT_SETTINGS.companySecrets, syncIntervalMinutes: 30 } },
      {
        active: true,
        policy: { companySecrets: { enabled: false } as Settings['companySecrets'] },
        locked: ['companySecrets'],
        errors: [],
      }
    );

    expect(merged.companySecrets).toEqual({
      ...DEFAULT_SETTINGS.companySecrets,
      syncIntervalMinutes: 30,
      enabled: false,
    });
  });

  test('local writes to locked fields are dropped', () => {
    expect(stripLockedSettings({ enabled: true, debug: false }, state.locked)).toEqual({ debug: false });
  });

  test('unlocked fields pass through untouched', () => {
    expect(stripLockedSettings({ theme: 'light' }, [])).toEqual({ theme: 'light' });
  });
});

describe('loadManagedPolicyState', () => {
  const managedGet = chrome.storage.managed.get as jest.Mock;

  beforeEach(() => {
    managedGet.mockReset();
    managedGet.mockResolvedValue({});
  });

  test('is inactive without policy values', async () => {
    await expect(loadManagedPolicyState()).resolves.toEqual({
      active: false,
      policy: {},
      locked: [],
      errors: [],
    });
  });

  test('returns validated values and the locked field list', async () => {
    managedGet.mockResolvedValueOnce({ enabled: false, theme: 'light' });

    const state = await loadManagedPolicyState();

    expect(state.active).toBe(true);
    expect(state.policy).toEqual({ enabled: false, theme: 'light' });
    expect(state.locked).toEqual(['enabled', 'theme']);
    expect(state.errors).toEqual([]);
  });

  test('keeps valid fields while reporting rejected ones', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    managedGet.mockResolvedValueOnce({ enabled: false, minConfidence: 9 });

    const state = await loadManagedPolicyState();

    expect(state.policy).toEqual({ enabled: false });
    expect(state.locked).toEqual(['enabled']);
    expect(state.errors).toEqual(['Invalid value for policy key "minConfidence".']);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  test('logs a repeated rejected policy only once', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    managedGet.mockResolvedValue({ contextBoost: 9 });

    await loadManagedPolicyState();
    await loadManagedPolicyState();

    expect(consoleError).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });

  test('treats an unavailable managed area as no policy', async () => {
    const original = (chrome.storage as unknown as { managed?: unknown }).managed;
    delete (chrome.storage as unknown as { managed?: unknown }).managed;

    await expect(loadManagedPolicyState()).resolves.toEqual({
      active: false,
      policy: {},
      locked: [],
      errors: [],
    });

    (chrome.storage as unknown as { managed?: unknown }).managed = original;
  });
});
