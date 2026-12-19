import { GROUP_DEFAULT_ON } from '../../src/shared/category-groups';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { SIGNED_POLICY_STORAGE_KEY } from '../../src/shared/signed-policy';
import {
  loadEffectiveManagedPolicyState,
  loadSettings,
  loadSettingsWithManaged,
  saveSettings,
} from '../../src/shared/storage-settings';

const SETTINGS_KEY = 'pg_settings';
const NOW = 1_700_000_000_000;

function signedPolicy(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    policyVersion: 2,
    issuedAt: NOW - 1_000,
    expiresAt: NOW + 86_400_000,
    rollbackCounter: 1,
    policy: { enabled: false, failClosed: true },
    keyId: '00112233445566778899aabbccddeeff',
    verifiedAt: NOW,
    signatureRequired: true,
  };
}

describe('storage-settings', () => {
  const backing: Record<string, unknown> = {};
  let dateSpy: { mockRestore(): void };

  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(backing)) delete backing[key];
    dateSpy = jest.spyOn(Date, 'now').mockReturnValue(NOW);
    (chrome.storage.local.get as jest.Mock).mockReset().mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (key in backing) result[key] = backing[key];
      return result;
    });
    (chrome.storage.local.set as jest.Mock)
      .mockReset()
      .mockImplementation(async (data: Record<string, unknown>) => {
        Object.assign(backing, data);
      });
    (chrome.storage.managed.get as jest.Mock).mockReset().mockResolvedValue({});
  });

  afterEach(() => {
    dateSpy.mockRestore();
  });

  async function loadStored(raw: unknown) {
    backing[SETTINGS_KEY] = raw;
    return loadSettings();
  }

  test.each([null, 'broken', 42, []])(
    'falls back to defaults for non-object stored settings %p',
    async (raw) => {
      await expect(loadStored(raw)).resolves.toEqual(DEFAULT_SETTINGS);
    },
  );

  describe('minConfidence', () => {
    test.each([0.05, 1])('keeps valid minConfidence %p', async (value) => {
      const settings = await loadStored({ ...DEFAULT_SETTINGS, minConfidence: value });
      expect(settings.minConfidence).toBe(value);
    });

    test.each([0, -0.1, 1.01, Infinity, '0.5'])(
      'normalizes invalid minConfidence %p to the default',
      async (value) => {
        const settings = await loadStored({ ...DEFAULT_SETTINGS, minConfidence: value });
        expect(settings.minConfidence).toBe(DEFAULT_SETTINGS.minConfidence);
      },
    );

    // BUG(pinned): NaN minConfidence passes validation (dokumentiert, nicht gefixt)
    test('keeps a NaN minConfidence instead of falling back to the default', async () => {
      const settings = await loadStored({
        ...DEFAULT_SETTINGS,
        minConfidence: Number.NaN,
      });
      expect(Number.isNaN(settings.minConfidence)).toBe(true);
    });
  });

  test('keeps valid enum and boolean settings', async () => {
    const settings = await loadStored({
      ...DEFAULT_SETTINGS,
      killSwitch: true,
      enforcementMode: 'block',
      sensitivityMode: 'individual',
      defaultReplacementMode: 'synthetic',
      identityVaultEnabled: false,
      theme: 'light',
      clipboardInterceptEnabled: false,
      skipCodeBlocks: true,
      failClosed: true,
      auditEnabled: false,
    });

    expect(settings).toEqual(
      expect.objectContaining({
        killSwitch: true,
        enforcementMode: 'block',
        sensitivityMode: 'individual',
        defaultReplacementMode: 'synthetic',
        identityVaultEnabled: false,
        theme: 'light',
        clipboardInterceptEnabled: false,
        skipCodeBlocks: true,
        failClosed: true,
        auditEnabled: false,
      }),
    );
  });

  test('normalizes invalid enum and boolean settings to their defaults', async () => {
    const settings = await loadStored({
      ...DEFAULT_SETTINGS,
      killSwitch: 'yes',
      enforcementMode: 'sometimes',
      sensitivityMode: 'team',
      defaultReplacementMode: 'random',
      identityVaultEnabled: 'yes',
      theme: 'solarized',
      clipboardInterceptEnabled: 'yes',
      skipCodeBlocks: 'yes',
      failClosed: 'yes',
      auditEnabled: 'yes',
    });

    expect(settings).toEqual(
      expect.objectContaining({
        killSwitch: false,
        enforcementMode: DEFAULT_SETTINGS.enforcementMode,
        sensitivityMode: 'global',
        defaultReplacementMode: DEFAULT_SETTINGS.defaultReplacementMode,
        identityVaultEnabled: DEFAULT_SETTINGS.identityVaultEnabled,
        theme: DEFAULT_SETTINGS.theme,
        clipboardInterceptEnabled: DEFAULT_SETTINGS.clipboardInterceptEnabled,
        skipCodeBlocks: false,
        failClosed: DEFAULT_SETTINGS.failClosed,
        auditEnabled: DEFAULT_SETTINGS.auditEnabled,
      }),
    );
  });

  // BUG(pinned): enabled/debug/contextBoost/contextWindow pass through without type or range validation (dokumentiert, nicht gefixt)
  test('passes through enabled, debug, contextBoost, and contextWindow unvalidated', async () => {
    const settings = await loadStored({
      ...DEFAULT_SETTINGS,
      enabled: 'false',
      debug: 'yes',
      contextBoost: 'high',
      contextWindow: -3,
    });

    expect(settings.enabled).toBe('false');
    expect(settings.debug).toBe('yes');
    expect(settings.contextBoost).toBe('high');
    expect(settings.contextWindow).toBe(-3);
  });

  test('normalizes siteEnforcement keys and drops invalid hosts or modes', async () => {
    const settings = await loadStored({
      ...DEFAULT_SETTINGS,
      siteEnforcement: {
        'ChatGPT.com': 'block',
        'claude.ai': 'warn',
        'not a host': 'block',
        'gemini.google.com': 'forever',
      },
    });

    expect(settings.siteEnforcement).toEqual({
      'chatgpt.com': 'block',
      'claude.ai': 'warn',
    });
  });

  describe('customSites', () => {
    test.each([undefined, null, 'not-an-array'])(
      'falls back to an empty customSites list for %p',
      async (raw) => {
        const settings = await loadStored({ ...DEFAULT_SETTINGS, customSites: raw });
        expect(settings.customSites).toEqual([]);
      },
    );

    test('filters invalid customSites, de-duplicates, and caps at 20', async () => {
      const valid = Array.from({ length: 25 }, (_, index) => `host${index}.example.com`);
      const settings = await loadStored({
        ...DEFAULT_SETTINGS,
        customSites: [
          ...valid,
          'host0.example.com',
          'not a host',
          'localhost',
          'UPPER.example.com',
          `${'a'.repeat(250)}.example.com`,
        ],
      });

      expect(settings.customSites).toEqual(valid.slice(0, 20));
    });
  });

  describe('ner settings', () => {
    test.each(['off', 'fixture', 'transformers'])(
      'keeps nerProvider %p',
      async (value) => {
        const settings = await loadStored({ ...DEFAULT_SETTINGS, nerProvider: value });
        expect(settings.nerProvider).toBe(value);
      },
    );

    test('normalizes an invalid nerProvider to the default', async () => {
      const settings = await loadStored({ ...DEFAULT_SETTINGS, nerProvider: 'banana' });
      expect(settings.nerProvider).toBe(DEFAULT_SETTINGS.nerProvider);
    });

    test.each([
      ['bardsai', 'bardsai'],
      ['ai4privacy', 'bardsai'],
      ['hikmaai', 'bardsai'],
      ['banana', 'bardsai'],
    ])('resolves stored nerModel %p to runtime key %p', async (stored, expected) => {
      const settings = await loadStored({ ...DEFAULT_SETTINGS, nerModel: stored });
      expect(settings.nerModel).toBe(expected);
    });

    test('keeps a valid WebGPU dtype and normalizes an invalid one', async () => {
      const valid = await loadStored({ ...DEFAULT_SETTINGS, nerWebGpuDtype: 'q4f16' });
      expect(valid.nerWebGpuDtype).toBe('q4f16');

      const invalid = await loadStored({ ...DEFAULT_SETTINGS, nerWebGpuDtype: 'fp16' });
      expect(invalid.nerWebGpuDtype).toBe(DEFAULT_SETTINGS.nerWebGpuDtype);
    });
  });

  describe('groupsEnabled', () => {
    test('fills missing or non-boolean entries from the group defaults', async () => {
      const settings = await loadStored({
        ...DEFAULT_SETTINGS,
        groupsEnabled: { Identity: false, Contact: 'no', 'Low-signal': true },
      });

      expect(settings.groupsEnabled).toEqual({
        ...GROUP_DEFAULT_ON,
        Identity: false,
        'Low-signal': true,
      });
    });

    test.each([undefined, null, 'nope'])(
      'falls back to default groupsEnabled for %p',
      async (raw) => {
        const settings = await loadStored({ ...DEFAULT_SETTINGS, groupsEnabled: raw });
        expect(settings.groupsEnabled).toEqual(GROUP_DEFAULT_ON);
      },
    );
  });

  describe('groupThresholds', () => {
    test.each([undefined, null, 'nope', 42])(
      'falls back to empty groupThresholds for %p',
      async (raw) => {
        const settings = await loadStored({ ...DEFAULT_SETTINGS, groupThresholds: raw });
        expect(settings.groupThresholds).toEqual({});
      },
    );

    test('keeps only in-range numeric thresholds for known groups', async () => {
      const settings = await loadStored({
        ...DEFAULT_SETTINGS,
        groupThresholds: {
          Identity: 0,
          Contact: 1,
          Financial: 0.5,
          Network: -0.1,
          Location: 1.1,
          Password: Number.NaN,
          Organization: '0.5',
          'Low-signal': Infinity,
          NotAGroup: 0.2,
        },
      });

      expect(settings.groupThresholds).toEqual({
        Identity: 0,
        Contact: 1,
        Financial: 0.5,
      });
    });
  });

  describe('allowlist', () => {
    test.each([undefined, null, 'nope'])(
      'falls back to an empty allowlist for %p',
      async (raw) => {
        const settings = await loadStored({ ...DEFAULT_SETTINGS, allowlist: raw });
        expect(settings.allowlist).toEqual([]);
      },
    );

    test('keeps only well-formed allowlist entries', async () => {
      const manual = { pattern: 'Jane Doe', scope: 'any', addedAt: 1, source: 'manual' };
      const detection = {
        pattern: 'a@example.com',
        scope: 'any',
        addedAt: 2,
        source: 'detection',
      };

      const settings = await loadStored({
        ...DEFAULT_SETTINGS,
        allowlist: [
          manual,
          detection,
          null,
          'string',
          { pattern: 123, scope: 'any', addedAt: 3, source: 'manual' },
          { pattern: 'x', scope: 'host', addedAt: 3, source: 'manual' },
          { pattern: 'x', scope: 'any', addedAt: '3', source: 'manual' },
          { pattern: 'x', scope: 'any', addedAt: 3, source: 'auto' },
          { scope: 'any', addedAt: 4, source: 'manual' },
        ],
      });

      expect(settings.allowlist).toEqual([manual, detection]);
    });
  });

  describe('blocklist', () => {
    test.each([undefined, null, 'nope'])(
      'falls back to an empty blocklist for %p',
      async (raw) => {
        const settings = await loadStored({ ...DEFAULT_SETTINGS, blocklist: raw });
        expect(settings.blocklist).toEqual([]);
      },
    );

    test('keeps only well-formed blocklist entries with any or known entity scope', async () => {
      const anyEntry = { pattern: 'ACME', scope: 'any', addedAt: 1, source: 'manual' };
      const personEntry = {
        pattern: 'Sarah',
        scope: 'PERSON',
        addedAt: 2,
        source: 'detection',
      };

      const settings = await loadStored({
        ...DEFAULT_SETTINGS,
        blocklist: [
          anyEntry,
          personEntry,
          null,
          7,
          { pattern: false, scope: 'any', addedAt: 3, source: 'manual' },
          { pattern: 'x', scope: 'NOT_A_TYPE', addedAt: 3, source: 'manual' },
          { pattern: 'x', scope: 'person', addedAt: 3, source: 'manual' },
          { pattern: 'x', scope: 'any', addedAt: '3', source: 'manual' },
          { pattern: 'x', scope: 'any', addedAt: 3, source: 'auto' },
        ],
      });

      expect(settings.blocklist).toEqual([anyEntry, personEntry]);
    });
  });

  describe('bounded numeric settings', () => {
    const cases: Array<[keyof typeof DEFAULT_SETTINGS, unknown, unknown]> = [
      ['auditRetentionDays', 0, 0],
      ['auditRetentionDays', 3650, 3650],
      ['auditRetentionDays', -1, DEFAULT_SETTINGS.auditRetentionDays],
      ['auditRetentionDays', 3651, DEFAULT_SETTINGS.auditRetentionDays],
      ['auditRetentionDays', 1.5, DEFAULT_SETTINGS.auditRetentionDays],
      ['auditRetentionDays', Number.NaN, DEFAULT_SETTINGS.auditRetentionDays],
      ['auditRetentionDays', Infinity, DEFAULT_SETTINGS.auditRetentionDays],
      ['auditRetentionDays', '90', DEFAULT_SETTINGS.auditRetentionDays],

      ['auditMaxEntries', 100, 100],
      ['auditMaxEntries', 100_000, 100_000],
      ['auditMaxEntries', 99, DEFAULT_SETTINGS.auditMaxEntries],
      ['auditMaxEntries', 100_001, DEFAULT_SETTINGS.auditMaxEntries],
      ['auditMaxEntries', 100.5, DEFAULT_SETTINGS.auditMaxEntries],
      ['auditMaxEntries', Number.NaN, DEFAULT_SETTINGS.auditMaxEntries],
      ['auditMaxEntries', Infinity, DEFAULT_SETTINGS.auditMaxEntries],
      ['auditMaxEntries', '100', DEFAULT_SETTINGS.auditMaxEntries],

      ['vaultAutoLockMinutes', 0, 0],
      ['vaultAutoLockMinutes', 1440, 1440],
      ['vaultAutoLockMinutes', -1, DEFAULT_SETTINGS.vaultAutoLockMinutes],
      ['vaultAutoLockMinutes', 1441, DEFAULT_SETTINGS.vaultAutoLockMinutes],
      ['vaultAutoLockMinutes', 1.5, DEFAULT_SETTINGS.vaultAutoLockMinutes],
      ['vaultAutoLockMinutes', Number.NaN, DEFAULT_SETTINGS.vaultAutoLockMinutes],
      ['vaultAutoLockMinutes', Infinity, DEFAULT_SETTINGS.vaultAutoLockMinutes],
      ['vaultAutoLockMinutes', '0', DEFAULT_SETTINGS.vaultAutoLockMinutes],

      ['policySyncIntervalMinutes', 5, 5],
      ['policySyncIntervalMinutes', 1440, 1440],
      ['policySyncIntervalMinutes', 4, DEFAULT_SETTINGS.policySyncIntervalMinutes],
      ['policySyncIntervalMinutes', 1441, DEFAULT_SETTINGS.policySyncIntervalMinutes],
      ['policySyncIntervalMinutes', 1.5, DEFAULT_SETTINGS.policySyncIntervalMinutes],
      ['policySyncIntervalMinutes', Number.NaN, DEFAULT_SETTINGS.policySyncIntervalMinutes],
      ['policySyncIntervalMinutes', Infinity, DEFAULT_SETTINGS.policySyncIntervalMinutes],
      ['policySyncIntervalMinutes', '60', DEFAULT_SETTINGS.policySyncIntervalMinutes],
    ];

    test.each(cases)('normalizes %s = %p to %p', async (field, value, expected) => {
      const settings = await loadStored({ ...DEFAULT_SETTINGS, [field]: value });
      expect(settings[field]).toBe(expected);
    });
  });

  describe('cancelDetectionBehavior and localAiUnloadTimeoutMs', () => {
    test.each(['ask', 'paste-original', 'drop'])(
      'keeps cancelDetectionBehavior %p',
      async (value) => {
        const settings = await loadStored({
          ...DEFAULT_SETTINGS,
          cancelDetectionBehavior: value,
        });
        expect(settings.cancelDetectionBehavior).toBe(value);
      },
    );

    test('normalizes an invalid cancelDetectionBehavior to ask', async () => {
      const settings = await loadStored({
        ...DEFAULT_SETTINGS,
        cancelDetectionBehavior: 'explode',
      });
      expect(settings.cancelDetectionBehavior).toBe(DEFAULT_SETTINGS.cancelDetectionBehavior);
    });

    test.each([60_000, 300_000, 600_000, 1_800_000, null])(
      'keeps localAiUnloadTimeoutMs %p',
      async (value) => {
        const settings = await loadStored({
          ...DEFAULT_SETTINGS,
          localAiUnloadTimeoutMs: value,
        });
        expect(settings.localAiUnloadTimeoutMs).toBe(value);
      },
    );

    test('normalizes an invalid localAiUnloadTimeoutMs to the default', async () => {
      const settings = await loadStored({
        ...DEFAULT_SETTINGS,
        localAiUnloadTimeoutMs: 42,
      });
      expect(settings.localAiUnloadTimeoutMs).toBe(DEFAULT_SETTINGS.localAiUnloadTimeoutMs);
    });
  });

  test('merges curatedUrls with defaults, de-duplicates, and falls back on non-array', async () => {
    const merged = await loadStored({
      ...DEFAULT_SETTINGS,
      curatedUrls: ['https://claude.ai', 'https://custom.example'],
    });

    expect(merged.curatedUrls).toEqual(
      expect.arrayContaining([
        'https://claude.ai',
        'https://custom.example',
        'https://chatgpt.com',
      ]),
    );
    expect(new Set(merged.curatedUrls).size).toBe(merged.curatedUrls.length);

    const fallback = await loadStored({ ...DEFAULT_SETTINGS, curatedUrls: 'not-an-array' });
    expect(fallback.curatedUrls).toEqual(expect.arrayContaining(['https://chatgpt.com']));
  });

  describe('managed policy integration', () => {
    test('loadSettingsWithManaged returns effective settings and managed state', async () => {
      backing[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, enabled: true };
      (chrome.storage.managed.get as jest.Mock).mockResolvedValue({ failClosed: true });

      const { settings, managed } = await loadSettingsWithManaged();

      expect(settings.failClosed).toBe(true);
      expect(managed).toEqual(
        expect.objectContaining({
          active: true,
          policy: { failClosed: true },
          locked: ['failClosed'],
        }),
      );
    });

    test('kill switch disables and locks the master switch', async () => {
      backing[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, enabled: true };
      (chrome.storage.managed.get as jest.Mock).mockResolvedValue({ killSwitch: true });

      const { settings, managed } = await loadSettingsWithManaged();

      expect(settings).toEqual(expect.objectContaining({ enabled: false, killSwitch: true }));
      expect(managed.locked).toEqual(expect.arrayContaining(['enabled', 'killSwitch']));
    });

    test('loadEffectiveManagedPolicyState applies a stored signed policy when Chrome managed is absent', async () => {
      backing[SIGNED_POLICY_STORAGE_KEY] = signedPolicy();
      (chrome.storage.managed.get as jest.Mock).mockResolvedValue({});

      const managed = await loadEffectiveManagedPolicyState();

      expect(managed).toEqual(
        expect.objectContaining({
          active: true,
          source: 'signed',
          policy: expect.objectContaining({ enabled: false, failClosed: true }),
        }),
      );
      expect(managed.locked).toEqual(expect.arrayContaining(['enabled', 'failClosed']));
    });

    test('Chrome managed policy takes precedence over a stored signed policy', async () => {
      backing[SIGNED_POLICY_STORAGE_KEY] = signedPolicy();
      (chrome.storage.managed.get as jest.Mock).mockResolvedValue({ enabled: true });

      const managed = await loadEffectiveManagedPolicyState();

      expect(managed.policy).toEqual({ enabled: true });
      expect(managed.source).toBeUndefined();
    });

    test('saveSettings strips locked fields and preserves local values', async () => {
      backing[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, enabled: true, debug: true };
      (chrome.storage.managed.get as jest.Mock).mockResolvedValue({ enabled: false });

      await saveSettings({ enabled: true, debug: false, enforcementMode: 'warn' });

      expect(backing[SETTINGS_KEY]).toEqual(
        expect.objectContaining({
          enabled: true,
          debug: false,
          enforcementMode: 'warn',
        }),
      );
    });

    test('saveSettings normalizes the patch and merges it onto stored settings', async () => {
      backing[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, debug: false, minConfidence: 0.8 };

      await saveSettings({ minConfidence: 5, auditRetentionDays: -1 });

      expect(backing[SETTINGS_KEY]).toEqual(
        expect.objectContaining({
          debug: false,
          minConfidence: DEFAULT_SETTINGS.minConfidence,
          auditRetentionDays: DEFAULT_SETTINGS.auditRetentionDays,
        }),
      );
    });
  });
});
