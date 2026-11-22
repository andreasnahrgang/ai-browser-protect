import { COMPANY_SECRET_DEFAULTS } from '../../../src/shared/protocol/company-secrets';

const mockResolveConfig = jest.fn();
const mockInitialize = jest.fn();
const mockSync = jest.fn();
const mockSummaries = jest.fn<unknown[], []>(() => []);

jest.mock('../../../src/background/company-secrets/company-secrets-sync', () => ({
  SYNC_ALARM: 'company-secrets-sync',
  resolveCompanySecretsConfig: () => mockResolveConfig(),
  CompanySecretsSync: class {
    initialize(config: unknown): Promise<void> {
      return mockInitialize(config);
    }
    sync(): Promise<void> {
      return mockSync();
    }
    getActiveRuleSummaries(): unknown[] {
      return mockSummaries();
    }
  },
}));

let rulesResolved = false;
const mockResolveRulesSource = jest.fn((_source: unknown) => {
  rulesResolved = true;
});
const mockResetRules = jest.fn(() => {
  rulesResolved = false;
});
const mockAreRulesResolved = jest.fn(() => rulesResolved);
const mockMarkRulesDirty = jest.fn();
const mockPush = jest.fn();

jest.mock('../../../src/background/company-secrets/company-secrets-rules', () => ({
  areCompanyRulesResolved: () => mockAreRulesResolved(),
  markCompanyRulesDirty: () => mockMarkRulesDirty(),
  pushCompanyRulesIfDirty: (...args: unknown[]) => mockPush(...args),
  resetCompanyRules: () => mockResetRules(),
  resolveCompanyRulesSource: (source: unknown) => mockResolveRulesSource(source),
}));

const mockWarn = jest.fn();

jest.mock('../../../src/shared/logging', () => ({
  createLogger: () => ({
    log: jest.fn(),
    warn: (...args: unknown[]) => mockWarn(...args),
    error: jest.fn(),
    debug: jest.fn(),
  }),
}));

type Runtime = typeof import('../../../src/background/company-secrets/company-secrets-runtime');

async function loadRuntime(): Promise<Runtime> {
  jest.resetModules();
  return import('../../../src/background/company-secrets/company-secrets-runtime');
}

describe('company secrets runtime', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    rulesResolved = false;
    mockResolveConfig.mockResolvedValue(COMPANY_SECRET_DEFAULTS);
    mockInitialize.mockResolvedValue(undefined);
    mockSync.mockResolvedValue(undefined);
    mockPush.mockResolvedValue(undefined);
  });

  test('exposes the active rules as summaries for the options page', async () => {
    mockSummaries.mockReturnValue([
      { id: 'project', pattern: 'PRJ-[A-Z]{3}', entityType: 'PROJECT_CODE', priority: 10 },
    ]);
    const { initializeCompanySecrets, getCompanySecretsRuleSummaries } = await loadRuntime();

    expect(getCompanySecretsRuleSummaries()).toEqual([]);

    await initializeCompanySecrets();

    expect(getCompanySecretsRuleSummaries()).toEqual([
      { id: 'project', pattern: 'PRJ-[A-Z]{3}', entityType: 'PROJECT_CODE', priority: 10 },
    ]);
  });

  test('a disabled configuration never constructs a sync', async () => {
    mockResolveConfig.mockResolvedValue({ ...COMPANY_SECRET_DEFAULTS, enabled: false });
    const { initializeCompanySecrets } = await loadRuntime();

    await initializeCompanySecrets();

    expect(mockInitialize).not.toHaveBeenCalled();
    expect(mockResolveRulesSource).toHaveBeenCalledWith(null);
    expect(mockResolveRulesSource).toHaveBeenCalledTimes(1);
  });

  test('remembers a disabled decision for the lifetime of the worker', async () => {
    mockResolveConfig.mockResolvedValue({ ...COMPANY_SECRET_DEFAULTS, enabled: false });
    const { initializeCompanySecrets } = await loadRuntime();

    await initializeCompanySecrets();
    await initializeCompanySecrets();

    expect(mockResolveConfig).toHaveBeenCalledTimes(1);
    expect(mockResolveRulesSource).toHaveBeenCalledTimes(1);
  });

  test('an enabled configuration initializes the sync and publishes it as the rule source', async () => {
    const config = { ...COMPANY_SECRET_DEFAULTS, enabled: true };
    mockResolveConfig.mockResolvedValue(config);
    const { initializeCompanySecrets } = await loadRuntime();

    await initializeCompanySecrets();

    expect(mockInitialize).toHaveBeenCalledWith(config);
    expect(mockResolveRulesSource).toHaveBeenCalledWith(
      expect.objectContaining({ initialize: expect.any(Function) }),
    );
  });

  test('concurrent callers share one initialization', async () => {
    let release: (config: unknown) => void = () => undefined;
    mockResolveConfig.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { initializeCompanySecrets } = await loadRuntime();

    const first = initializeCompanySecrets();
    const second = initializeCompanySecrets();
    release(COMPANY_SECRET_DEFAULTS);
    await Promise.all([first, second]);

    expect(mockResolveConfig).toHaveBeenCalledTimes(1);
    expect(mockInitialize).toHaveBeenCalledTimes(1);
  });

  test('a failed resolution is logged and retried on the next call', async () => {
    const failure = new Error('native host missing');
    mockResolveConfig.mockRejectedValueOnce(failure).mockResolvedValueOnce(COMPANY_SECRET_DEFAULTS);
    const { initializeCompanySecrets } = await loadRuntime();

    await initializeCompanySecrets();
    expect(mockWarn).toHaveBeenCalledWith('Company secrets initialization failed:', failure);

    await initializeCompanySecrets();
    expect(mockResolveConfig).toHaveBeenCalledTimes(2);
    expect(mockInitialize).toHaveBeenCalledTimes(1);
  });

  test('an alarm runs the sync and pushes the surviving rules', async () => {
    const { initializeCompanySecrets, syncCompanySecretsOnAlarm } = await loadRuntime();
    await initializeCompanySecrets();

    await syncCompanySecretsOnAlarm();

    expect(mockSync).toHaveBeenCalledTimes(1);
    expect(mockMarkRulesDirty).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledTimes(1);
    // The sync already exists, so the alarm reuses the resolved source.
    expect(mockResetRules).not.toHaveBeenCalled();
  });

  test('an alarm re-resolves a worker that only ever saw the feature disabled', async () => {
    mockResolveConfig.mockResolvedValueOnce({ ...COMPANY_SECRET_DEFAULTS, enabled: false });
    const { initializeCompanySecrets, syncCompanySecretsOnAlarm } = await loadRuntime();
    await initializeCompanySecrets();
    expect(mockInitialize).not.toHaveBeenCalled();

    mockResolveConfig.mockResolvedValueOnce(COMPANY_SECRET_DEFAULTS);
    await syncCompanySecretsOnAlarm();

    expect(mockResetRules).toHaveBeenCalledTimes(1);
    expect(mockResolveConfig).toHaveBeenCalledTimes(2);
    expect(mockInitialize).toHaveBeenCalledTimes(1);
    expect(mockSync).toHaveBeenCalledTimes(1);
    expect(mockMarkRulesDirty).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test('rules are pushed even when the sync rejects', async () => {
    const { initializeCompanySecrets, syncCompanySecretsOnAlarm } = await loadRuntime();
    await initializeCompanySecrets();
    mockSync.mockRejectedValueOnce(new Error('fetch failed'));

    await expect(syncCompanySecretsOnAlarm()).rejects.toThrow('fetch failed');

    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test('bounded initialization resolves once rules are known', async () => {
    const { initializeCompanySecretsWithin } = await loadRuntime();

    await expect(initializeCompanySecretsWithin(50)).resolves.toEqual({ settled: true });

    expect(mockResolveRulesSource).toHaveBeenCalledTimes(1);
  });

  test('bounded initialization gives up when the native sync never answers', async () => {
    mockResolveConfig.mockReturnValue(new Promise(() => undefined));
    const { initializeCompanySecretsWithin } = await loadRuntime();

    await expect(initializeCompanySecretsWithin(5)).resolves.toEqual({
      settled: false,
      reason: 'timeout',
    });

    expect(mockResolveRulesSource).not.toHaveBeenCalled();
  });

  test('bounded initialization reports unresolved when the sync fails', async () => {
    mockInitialize.mockRejectedValueOnce(new Error('native host missing'));
    const { initializeCompanySecretsWithin } = await loadRuntime();

    await expect(initializeCompanySecretsWithin(50)).resolves.toEqual({
      settled: false,
      reason: 'failed',
    });

    expect(mockResolveRulesSource).not.toHaveBeenCalled();
  });

  test('a settings change forgets the resolution and re-reads the configuration', async () => {
    const { initializeCompanySecrets, reinitializeCompanySecrets } = await loadRuntime();
    await initializeCompanySecrets();
    mockResolveConfig.mockClear();
    mockResolveRulesSource.mockClear();

    await reinitializeCompanySecrets();

    expect(mockResetRules).toHaveBeenCalledTimes(1);
    // One read for the fresh initialization, one for the alarm decision.
    expect(mockResolveConfig).toHaveBeenCalledTimes(2);
    expect(mockResolveRulesSource).toHaveBeenCalledTimes(1);
    expect(chrome.alarms.clear).not.toHaveBeenCalled();
  });

  test('a change that disables the feature leaves no sync alarm behind', async () => {
    const { initializeCompanySecrets, reinitializeCompanySecrets } = await loadRuntime();
    await initializeCompanySecrets();
    mockResolveConfig.mockResolvedValue({ ...COMPANY_SECRET_DEFAULTS, enabled: false });
    mockInitialize.mockClear();

    await reinitializeCompanySecrets();

    expect(chrome.alarms.clear).toHaveBeenCalledWith('company-secrets-sync');
    expect(mockInitialize).not.toHaveBeenCalled();
    expect(mockResolveRulesSource).toHaveBeenCalledWith(null);
  });

  test('a settings change after the worker resolved rules starts a fresh initialization', async () => {
    let release: (config: unknown) => void = () => undefined;
    mockResolveConfig.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { initializeCompanySecrets, initializeCompanySecretsWithin, reinitializeCompanySecrets } =
      await loadRuntime();

    await expect(initializeCompanySecretsWithin(5)).resolves.toEqual({
      settled: false,
      reason: 'timeout',
    });
    release(COMPANY_SECRET_DEFAULTS);
    await initializeCompanySecrets();

    await reinitializeCompanySecrets();

    // First resolution, the reinitialization, and the alarm decision.
    expect(mockResolveConfig).toHaveBeenCalledTimes(3);
    // The late resolution built one sync; the settings change builds another
    // from the freshly read configuration instead of keeping the old source.
    expect(mockInitialize).toHaveBeenCalledTimes(2);
  });

  test('reinitialization does not join a run started under the previous settings', async () => {
    const oldConfig = { ...COMPANY_SECRET_DEFAULTS, enabled: true, syncIntervalMinutes: 1 };
    const freshConfig = { ...COMPANY_SECRET_DEFAULTS, enabled: true, syncIntervalMinutes: 90 };
    let releaseOld: (config: unknown) => void = () => undefined;
    mockResolveConfig.mockReturnValueOnce(
      new Promise((resolve) => {
        releaseOld = resolve;
      }),
    );
    const { initializeCompanySecrets, reinitializeCompanySecrets } = await loadRuntime();

    const initial = initializeCompanySecrets();
    mockResolveConfig.mockResolvedValue(freshConfig);
    const reinitializing = reinitializeCompanySecrets();

    // The fresh run must not wait for the superseded read to settle. One
    // macrotask turn drains everything already scheduled, so the assertion
    // does not depend on how deep the production await chain happens to be.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockInitialize).toHaveBeenCalledTimes(1);
    expect(mockInitialize).toHaveBeenCalledWith(freshConfig);

    releaseOld(oldConfig);
    await Promise.all([initial, reinitializing]);

    // The superseded run never publishes its sync or rule set.
    expect(mockInitialize).toHaveBeenCalledTimes(1);
    expect(mockResolveRulesSource).toHaveBeenCalledTimes(1);
  });
});
