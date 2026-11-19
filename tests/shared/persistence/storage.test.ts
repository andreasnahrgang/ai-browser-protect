import { DEFAULT_CURATED_URLS, DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';
import {
  FEEDBACK_KEY,
  clearFeedback,
  loadFeedbackLog,
  loadSettings,
  logFeedback,
  parseFeedbackLog,
  saveSettings,
  saveSettingsAndReload,
} from '../../../src/shared/persistence/storage';
import { saveConversationTokens } from '../../../src/shared/persistence/conversation-records';
import { parseSettings } from '../../../src/shared/persistence/settings-schema';
import type { FeedbackEntry } from '../../../src/shared/protocol/settings-types';

describe('settings storage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('loads the default transformer NER provider when no setting is stored', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({});

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        nerProvider: 'transformers',
        nerModel: 'bardsai',
        clipboardInterceptEnabled: true,
        cancelDetectionBehavior: 'ask',
        localAiUnloadTimeoutMs: 600000,
        keepLocalAiLoadedWhileActive: true,
        autoWarmLocalAiOnActiveSupportedPage: true,
      }),
    );
  });

  test('persists a selected NER provider mode', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: DEFAULT_SETTINGS,
    });

    await saveSettings({ nerProvider: 'fixture' });

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      pg_settings: expect.objectContaining({ nerProvider: 'fixture' }),
    });
  });

  test('saveSettingsAndReload returns the record read back after the write', async () => {
    (chrome.storage.local.get as jest.Mock)
      .mockResolvedValueOnce({ pg_settings: DEFAULT_SETTINGS })
      .mockResolvedValueOnce({ pg_settings: { ...DEFAULT_SETTINGS, debug: true } });

    await expect(saveSettingsAndReload({ debug: true })).resolves.toEqual({
      ok: true,
      value: expect.objectContaining({ debug: true }),
    });
  });

  test('saveSettingsAndReload reports a failed write instead of throwing', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({ pg_settings: DEFAULT_SETTINGS });
    (chrome.storage.local.set as jest.Mock).mockRejectedValueOnce(new Error('quota exceeded'));

    await expect(saveSettingsAndReload({ debug: true })).resolves.toEqual({
      ok: false,
      error: 'quota exceeded',
    });
  });

  test('persists BardsAI as an active transformer NER model selection', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: DEFAULT_SETTINGS,
    });

    await saveSettings({ nerModel: 'bardsai' });

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      pg_settings: expect.objectContaining({ nerModel: 'bardsai' }),
    });
  });

  test('normalizes invalid stored NER provider modes to the default', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: { ...DEFAULT_SETTINGS, nerProvider: 'banana' },
    });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({ nerProvider: 'transformers' }),
    );
  });

  test('normalizes invalid stored NER model keys to the default', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: { ...DEFAULT_SETTINGS, nerModel: 'banana' },
    });

    await expect(loadSettings()).resolves.toEqual(expect.objectContaining({ nerModel: 'bardsai' }));
  });

  test('keeps a stored globalSensitivityPosition of 0 (slider minimum)', async () => {
    // Regression: the popup and options sliders both have min="0", but the
    // normalizer treated 0 as invalid and reset it to the default, so the
    // slider snapped back on reload.
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: { ...DEFAULT_SETTINGS, globalSensitivityPosition: 0 },
    });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({ globalSensitivityPosition: 0 }),
    );
  });

  test('migrates a legacy minConfidence slider position', async () => {
    // The key was renamed; reads written by an older install must keep the
    // user's slider position instead of reverting to the default.
    const { globalSensitivityPosition: _renamed, ...storedBeforeRename } = DEFAULT_SETTINGS;
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: { ...storedBeforeRename, minConfidence: 0.83 },
    });

    const settings = await loadSettings();

    expect(settings.globalSensitivityPosition).toBe(0.83);
    // Only the new key survives normalization, so the next save drops the legacy one.
    expect(settings).not.toHaveProperty('minConfidence');
  });

  test('migrates legacy groupThresholds into groupSensitivityPositions', async () => {
    // The per-group key was renamed alongside the global one; an install that
    // still holds the old key must keep its per-group slider positions.
    const { groupSensitivityPositions: _renamed, ...storedBeforeRename } = DEFAULT_SETTINGS;
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: { ...storedBeforeRename, groupThresholds: { Identity: 0.7 } },
    });

    const settings = await loadSettings();

    expect(settings.groupSensitivityPositions).toEqual({ Identity: 0.7 });
    // Only the new key survives normalization, so the next save drops the legacy one.
    expect(settings).not.toHaveProperty('groupThresholds');
  });

  test('normalizes out-of-range slider positions to the default', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: { ...DEFAULT_SETTINGS, globalSensitivityPosition: 1.5 },
    });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        globalSensitivityPosition: DEFAULT_SETTINGS.globalSensitivityPosition,
      }),
    );
  });

  test('normalizes the company secrets sub-object and rejects harmful values', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        companySecrets: {
          enabled: false,
          syncIntervalMinutes: 0, // would create a hot alarm loop
          fallbackToCache: 'yes',
          maxCacheAgeHours: -5,
        },
      },
    });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        companySecrets: {
          enabled: false,
          syncIntervalMinutes: DEFAULT_SETTINGS.companySecrets.syncIntervalMinutes,
          fallbackToCache: DEFAULT_SETTINGS.companySecrets.fallbackToCache,
          maxCacheAgeHours: DEFAULT_SETTINGS.companySecrets.maxCacheAgeHours,
          starterPackEnabled: DEFAULT_SETTINGS.companySecrets.starterPackEnabled,
        },
      }),
    );
  });

  test('fills missing company secrets keys from defaults (migration)', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        companySecrets: { enabled: true }, // stored by an older version
      },
    });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        companySecrets: expect.objectContaining({
          enabled: true,
          syncIntervalMinutes: DEFAULT_SETTINGS.companySecrets.syncIntervalMinutes,
          fallbackToCache: DEFAULT_SETTINGS.companySecrets.fallbackToCache,
          maxCacheAgeHours: DEFAULT_SETTINGS.companySecrets.maxCacheAgeHours,
          starterPackEnabled: false,
        }),
      }),
    );
  });

  test('keeps an explicit starter-pack opt-in and ignores non-boolean values', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        companySecrets: { ...DEFAULT_SETTINGS.companySecrets, starterPackEnabled: true },
      },
    });
    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        companySecrets: expect.objectContaining({ starterPackEnabled: true }),
      }),
    );

    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        companySecrets: { ...DEFAULT_SETTINGS.companySecrets, starterPackEnabled: 'yes' },
      },
    });
    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        companySecrets: expect.objectContaining({ starterPackEnabled: false }),
      }),
    );
  });

  test('enables the Company Secrets category group by default', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({});

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        groupsEnabled: expect.objectContaining({ 'Company Secrets': true }),
      }),
    );
  });

  test('keeps a stored Company Secrets group preference and fills missing groups', async () => {
    // Regression: stored settings written before the 'Company Secrets' group
    // existed must migrate to the default (on) instead of silently dropping
    // enterprise detections.
    const { 'Company Secrets': _omitted, ...legacyGroups } = DEFAULT_SETTINGS.groupsEnabled;
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        groupsEnabled: { ...legacyGroups, Identity: false },
      },
    });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        groupsEnabled: expect.objectContaining({
          Identity: false,
          'Company Secrets': true,
        }),
      }),
    );
  });

  test('keeps blocklist scopes the taxonomy knows and drops retired ones', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        blocklist: [
          { pattern: 'keep-any', scope: 'any', addedAt: 1, source: 'manual' },
          { pattern: 'keep-email', scope: 'EMAIL', addedAt: 2, source: 'detection' },
          { pattern: 'retired', scope: 'RETIRED_TYPE', addedAt: 3, source: 'manual' },
        ],
      },
    });

    const settings = await loadSettings();
    expect(settings.blocklist.map((entry) => entry.pattern)).toEqual(['keep-any', 'keep-email']);
  });

  test('drops blocklist entries whose source is not a known provenance', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        blocklist: [
          { pattern: 'keep', scope: 'any', addedAt: 1, source: 'manual' },
          { pattern: 'imported', scope: 'any', addedAt: 2, source: 'imported' },
        ],
      },
    });

    const settings = await loadSettings();
    expect(settings.blocklist.map((entry) => entry.pattern)).toEqual(['keep']);
  });

  test('drops allowlist and blocklist entries with an empty pattern', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        allowlist: [
          { pattern: '', scope: 'any', addedAt: 1, source: 'manual' },
          { pattern: 'keep', scope: 'any', addedAt: 1, source: 'manual' },
        ],
        blocklist: [
          { pattern: '   ', scope: 'any', addedAt: 1, source: 'manual' },
          { pattern: 'keep-block', scope: 'any', addedAt: 1, source: 'manual' },
        ],
      },
    });

    const settings = await loadSettings();
    expect(settings.allowlist.map((entry) => entry.pattern)).toEqual(['keep']);
    expect(settings.blocklist.map((entry) => entry.pattern)).toEqual(['keep-block']);
  });

  test('defaults missing and invalid WebGPU dtype preferences to the low-memory artifact', async () => {
    const { nerWebGpuDtype: _omitted, ...storedBeforeFlag } = DEFAULT_SETTINGS;
    (chrome.storage.local.get as jest.Mock)
      .mockResolvedValueOnce({ pg_settings: storedBeforeFlag })
      .mockResolvedValueOnce({ pg_settings: { ...DEFAULT_SETTINGS, nerWebGpuDtype: 'q8' } });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({ nerWebGpuDtype: 'q4f16' }),
    );
    // 'q8' is a valid artifact but never a WebGPU preference — reject it too.
    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({ nerWebGpuDtype: 'q4f16' }),
    );
  });

  test('normalizes obsolete WebGPU dtype preferences to q4f16 on save', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: DEFAULT_SETTINGS,
    });

    await saveSettings({ nerWebGpuDtype: 'fp16' as never });

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      pg_settings: expect.objectContaining({ nerWebGpuDtype: 'q4f16' }),
    });
  });

  test('defaults existing stored settings to clipboard interception enabled', async () => {
    const { clipboardInterceptEnabled: _omitted, ...storedBeforeFlag } = DEFAULT_SETTINGS;
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: storedBeforeFlag,
    });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({ clipboardInterceptEnabled: true }),
    );
  });

  test('persists clipboard interception preference', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: DEFAULT_SETTINGS,
    });

    await saveSettings({ clipboardInterceptEnabled: false });

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      pg_settings: expect.objectContaining({ clipboardInterceptEnabled: false }),
    });
  });

  test('normalizes missing and invalid cancel detection behavior to ask', async () => {
    const { cancelDetectionBehavior: _omitted, ...storedBeforeFlag } = DEFAULT_SETTINGS;
    (chrome.storage.local.get as jest.Mock)
      .mockResolvedValueOnce({ pg_settings: storedBeforeFlag })
      .mockResolvedValueOnce({
        pg_settings: { ...DEFAULT_SETTINGS, cancelDetectionBehavior: 'banana' },
      });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({ cancelDetectionBehavior: 'ask' }),
    );
    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({ cancelDetectionBehavior: 'ask' }),
    );
  });

  test('persists a valid cancel detection behavior', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: DEFAULT_SETTINGS,
    });

    await saveSettings({ cancelDetectionBehavior: 'paste-original' });

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      pg_settings: expect.objectContaining({ cancelDetectionBehavior: 'paste-original' }),
    });
  });

  test('normalizes Local AI runtime lifecycle settings', async () => {
    const {
      localAiUnloadTimeoutMs: _timeout,
      keepLocalAiLoadedWhileActive: _keep,
      autoWarmLocalAiOnActiveSupportedPage: _warm,
      ...storedBeforeFlags
    } = DEFAULT_SETTINGS;
    (chrome.storage.local.get as jest.Mock)
      .mockResolvedValueOnce({ pg_settings: storedBeforeFlags })
      .mockResolvedValueOnce({
        pg_settings: {
          ...DEFAULT_SETTINGS,
          localAiUnloadTimeoutMs: 42,
          keepLocalAiLoadedWhileActive: 'yes',
          autoWarmLocalAiOnActiveSupportedPage: 'no',
        },
      });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        localAiUnloadTimeoutMs: 600000,
        keepLocalAiLoadedWhileActive: true,
        autoWarmLocalAiOnActiveSupportedPage: true,
      }),
    );
    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        localAiUnloadTimeoutMs: 600000,
        keepLocalAiLoadedWhileActive: true,
        autoWarmLocalAiOnActiveSupportedPage: true,
      }),
    );
  });

  test('persists valid Local AI runtime lifecycle settings', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: DEFAULT_SETTINGS,
    });

    await saveSettings({
      localAiUnloadTimeoutMs: null,
      keepLocalAiLoadedWhileActive: false,
      autoWarmLocalAiOnActiveSupportedPage: true,
    });

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      pg_settings: expect.objectContaining({
        localAiUnloadTimeoutMs: null,
        keepLocalAiLoadedWhileActive: false,
        autoWarmLocalAiOnActiveSupportedPage: true,
      }),
    });
  });

  test('adds newly supported chat hosts to a curatedUrls list stored before they existed', async () => {
    // Settings written by an older install, holding only the hosts that were
    // curated back then. Without reconciling, the stored array shadows the
    // defaults for good and a site added in a later release never activates
    // the toolbar icon or Local AI warm-up for this user.
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        curatedUrls: ['https://chat.openai.com', 'https://claude.ai'],
      },
    });

    const settings = await loadSettings();

    expect(settings.curatedUrls).toEqual(expect.arrayContaining([...DEFAULT_CURATED_URLS]));
  });

  test('keeps stored curated URLs the defaults do not know about, without duplicating defaults', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        curatedUrls: ['https://claude.ai', 'https://chat.example-corp.test'],
      },
    });

    const settings = await loadSettings();

    expect(settings.curatedUrls).toEqual(expect.arrayContaining([...DEFAULT_CURATED_URLS]));
    expect(settings.curatedUrls).toContain('https://chat.example-corp.test');
    expect(new Set(settings.curatedUrls).size).toBe(settings.curatedUrls.length);
  });

  test('falls back to the default curated URLs when the stored value is not an array', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: { ...DEFAULT_SETTINGS, curatedUrls: 'https://claude.ai' },
    });

    const settings = await loadSettings();

    expect(settings.curatedUrls).toEqual([...DEFAULT_CURATED_URLS]);
    // A copy, so nothing downstream can mutate the shared default list.
    expect(settings.curatedUrls).not.toBe(DEFAULT_CURATED_URLS);
  });

  test('drops non-string curated URL elements from a stored array', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: {
        ...DEFAULT_SETTINGS,
        curatedUrls: ['https://claude.ai', 42, null, { host: 'chat.example-corp.test' }],
      },
    });

    const settings = await loadSettings();

    expect(settings.curatedUrls.every((url) => typeof url === 'string')).toBe(true);
    expect(settings.curatedUrls).toContain('https://claude.ai');
    expect(settings.curatedUrls).toEqual(expect.arrayContaining([...DEFAULT_CURATED_URLS]));
  });

  test('DEFAULT_SETTINGS does not alias the exported curated URL list', () => {
    // Mutating a consumer's settings object must not rewrite the module-level
    // default for every context that loaded the constants.
    expect(DEFAULT_SETTINGS.curatedUrls).not.toBe(DEFAULT_CURATED_URLS);
  });

  test('writes the reconciled curated URL list back when settings are saved', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: { ...DEFAULT_SETTINGS, curatedUrls: ['https://claude.ai'] },
    });

    await saveSettings({ enabled: true });

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      pg_settings: expect.objectContaining({
        curatedUrls: expect.arrayContaining([...DEFAULT_CURATED_URLS]),
      }),
    });
  });
});

describe('settings shape validation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('rejects non-boolean enabled and debug flags', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: { ...DEFAULT_SETTINGS, enabled: 'yes', debug: 1 },
    });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        enabled: DEFAULT_SETTINGS.enabled,
        debug: DEFAULT_SETTINGS.debug,
      }),
    );
  });

  test('rejects out-of-range context boost and non-integer context windows', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: { ...DEFAULT_SETTINGS, contextBoost: 5, contextWindow: 2.5 },
    });

    await expect(loadSettings()).resolves.toEqual(
      expect.objectContaining({
        contextBoost: DEFAULT_SETTINGS.contextBoost,
        contextWindow: DEFAULT_SETTINGS.contextWindow,
      }),
    );
  });

  test('parseSettings tolerates a missing or non-object record', () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('garbage')).toEqual(DEFAULT_SETTINGS);
  });
});

describe('feedback log shape validation', () => {
  const entry = {
    text: 'ok',
    detectedType: null,
    correctedType: 'NOT_PII',
    context: '',
    timestamp: 1,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('parseFeedbackLog drops entries that do not match the record shape', () => {
    const parsed = parseFeedbackLog([
      null,
      'entry',
      entry,
      { ...entry, detectedType: 'BANANA' },
      { ...entry, timestamp: Number.NaN },
    ]);

    expect(parsed).toEqual([entry]);
  });

  test('parseFeedbackLog returns an empty log for a non-array value', () => {
    expect(parseFeedbackLog({ 0: entry })).toEqual([]);
  });

  test('loadFeedbackLog filters malformed entries read from storage', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      [FEEDBACK_KEY]: [entry, { text: 'missing fields' }],
    });

    await expect(loadFeedbackLog()).resolves.toEqual([entry]);
  });
});

describe('storage mutation serialization', () => {
  const getMock = chrome.storage.local.get as jest.Mock;
  const setMock = chrome.storage.local.set as jest.Mock;
  const removeMock = chrome.storage.local.remove as jest.Mock;

  afterEach(() => {
    getMock.mockReset().mockResolvedValue({});
    setMock.mockReset().mockResolvedValue(undefined);
    removeMock.mockReset().mockResolvedValue(undefined);
  });

  function useStore(initial: Record<string, unknown>): Record<string, unknown> {
    const store: Record<string, unknown> = { ...initial };
    getMock.mockImplementation(async () => ({ ...store }));
    setMock.mockImplementation(async (update: Record<string, unknown>) => {
      Object.assign(store, update);
    });
    return store;
  }

  test('applies concurrent settings saves in one context without losing either partial', async () => {
    // Without the per-key mutation chain both calls read the same snapshot and
    // each writes its own merged object, so the second write drops the first
    // call's field. The chain is per JS realm; cross-context writes are
    // last-write-wins and not covered by this test.
    const store = useStore({ pg_settings: { ...DEFAULT_SETTINGS } });

    await Promise.all([saveSettings({ debug: true }), saveSettings({ theme: 'light' })]);

    expect(store.pg_settings).toEqual(expect.objectContaining({ debug: true, theme: 'light' }));
  });

  test('applies concurrent feedback appends without dropping an entry', async () => {
    const store = useStore({});
    const entry = (text: string): FeedbackEntry => ({
      text,
      detectedType: null,
      correctedType: 'NOT_PII',
      context: '',
      timestamp: 1,
    });

    await Promise.all([logFeedback(entry('first')), logFeedback(entry('second'))]);

    expect(store[FEEDBACK_KEY]).toHaveLength(2);
  });

  test('applies concurrent conversation token saves without dropping a token', async () => {
    const store = useStore({});
    const url = 'https://chat.example/c/1';

    await Promise.all([
      saveConversationTokens(url, ['[PERSON_1]']),
      saveConversationTokens(url, ['[EMAIL_1]']),
    ]);

    const records = store.pg_conversation_records as Record<string, string[]>;
    expect(records[url]).toEqual(expect.arrayContaining(['[PERSON_1]', '[EMAIL_1]']));
  });

  test('clears feedback after an append that was already queued', async () => {
    const store = useStore({});
    (chrome.storage.local.remove as jest.Mock).mockImplementation(async (key: string) => {
      delete store[key];
    });

    await Promise.all([
      logFeedback({
        text: 'queued',
        detectedType: null,
        correctedType: 'NOT_PII',
        context: '',
        timestamp: 1,
      }),
      clearFeedback(),
    ]);

    // Without the shared chain the removal can land first and the queued
    // append resurrects the log the user just cleared.
    expect(store[FEEDBACK_KEY]).toBeUndefined();
  });
});
