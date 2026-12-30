import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { COMPANY_SECRET_STORAGE_KEYS } from '../../src/shared/company-secrets';

jest.mock('../../src/background/company-secrets-sync', () => ({
  applyCompanyRules: jest.fn(),
  rollbackCompanyRules: jest.fn(),
  reapplyCachedCompanyRules: jest.fn(async () => 0),
}));
jest.mock('../../src/background/company-secrets-lifecycle', () => ({ runCompanySecretsSync: jest.fn() }));
jest.mock('../../src/background/offscreen-lifecycle', () => ({ ensureOffscreen: jest.fn() }));
jest.mock('../../src/shared/audit/background', () => ({ appendConfiguredAuditEvent: jest.fn() }));

type MessageListener = (message: any, sender: any, sendResponse: (response: any) => void) => boolean;

const SETTINGS_KEY = 'pg_settings';
const RUNTIME_ID = 'test-extension-id';
const NO_RESPONSE = Symbol('no-response');
const OPTIONS_SENDER = { id: RUNTIME_ID, url: `chrome-extension://${RUNTIME_ID}/options/options.html` };
const POPUP_SENDER = { id: RUNTIME_ID, url: `chrome-extension://${RUNTIME_ID}/popup/popup.html` };
const CONTENT_SENDER = { id: RUNTIME_ID, url: 'https://chatgpt.com/c/1', tab: { id: 7, url: 'https://chatgpt.com/c/1' } };
const { DEV_RULES: DEV_RULES_KEY, CACHE: CACHE_KEY, STATUS: STATUS_KEY } = COMPANY_SECRET_STORAGE_KEYS;
const DISABLED_ERROR = 'Company rules are disabled or locked by the kill switch.';

function rule(overrides: Record<string, unknown> = {}) {
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    pattern: 'PRJ-[A-Z]{3}',
    entityType: 'PROJECT_CODE',
    replacementTemplate: 'ANON_PROJECT_$1',
    priority: 150,
    enabled: true,
    source: 'intune',
    lastSynced: 1,
    version: 1,
    ...overrides,
  };
}

const applyMessage = (bundle: unknown = { rules: [rule()] }) => ({
  type: 'APPLY_DEV_COMPANY_RULES',
  payload: { bundle },
});

interface Harness {
  send: (message: any, sender?: any) => Promise<any>;
  store: Record<string, unknown>;
  getMock: jest.Mock;
  setMock: jest.Mock;
  removeMock: jest.Mock;
  ensureOffscreen: jest.Mock;
  applyCompanyRules: jest.Mock;
  runCompanySecretsSync: jest.Mock;
  appendAudit: jest.Mock;
}

async function setupHarness(opts: {
  settings?: Record<string, unknown>;
  store?: Record<string, unknown>;
} = {}): Promise<Harness> {
  jest.resetModules();
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...opts.settings },
    ...opts.store,
  };
  let listener: MessageListener | undefined;

  const applyCompanyRules = jest.requireMock('../../src/background/company-secrets-sync').applyCompanyRules as jest.Mock;
  const ensureOffscreen = jest.requireMock('../../src/background/offscreen-lifecycle').ensureOffscreen as jest.Mock;
  const runCompanySecretsSync = jest.requireMock('../../src/background/company-secrets-lifecycle').runCompanySecretsSync as jest.Mock;
  const appendAudit = jest.requireMock('../../src/shared/audit/background').appendConfiguredAuditEvent as jest.Mock;
  applyCompanyRules.mockReset().mockResolvedValue({ applied: 1, skipped: 0, appliedRuleIds: [rule().id], rejectedRuleIds: [] });
  ensureOffscreen.mockReset().mockResolvedValue(undefined);
  runCompanySecretsSync.mockReset().mockResolvedValue(undefined);
  appendAudit.mockReset().mockResolvedValue(null);

  const getMock = jest.fn(async (keys: string | string[]) => (
    Array.isArray(keys)
      ? Object.fromEntries(keys.map((key) => [key, store[key]]))
      : { [keys]: store[keys] }
  ));
  const setMock = jest.fn(async (value: Record<string, unknown>) => { Object.assign(store, value); });
  const removeMock = jest.fn(async (keys: string | string[]) => {
    for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
  });

  (globalThis as any).chrome = {
    storage: {
      local: { get: getMock, set: setMock, remove: removeMock },
      onChanged: { addListener: jest.fn() },
    },
    runtime: {
      id: RUNTIME_ID,
      onMessage: { addListener: jest.fn((fn: MessageListener) => { listener = fn; }) },
      sendMessage: jest.fn().mockResolvedValue({}),
      getURL: jest.fn((path: string) => `chrome-extension://${RUNTIME_ID}/${path}`),
    },
  };

  const { registerBackgroundMessageRouter } = await import('../../src/background/message-router');
  registerBackgroundMessageRouter();

  return {
    send: (message: any, sender: any = OPTIONS_SENDER) => new Promise<any>((resolve) => {
      const keep = listener?.(message, sender, resolve);
      if (keep === false) resolve(NO_RESPONSE);
    }),
    store,
    getMock,
    setMock,
    removeMock,
    ensureOffscreen,
    applyCompanyRules,
    runCompanySecretsSync,
    appendAudit,
  };
}

const firstCallOrder = (mock: jest.Mock): number => mock.mock.invocationCallOrder[0];

describe('GET_COMPANY_SECRETS_STATUS', () => {
  const stored = {
    packId: 'pack-acme',
    packVersion: '1.2.3',
    publisher: 'Acme',
    tenantId: 'tenant-1',
    signatureState: 'verified',
    ruleCount: 4,
    enabledCount: 3,
    severityCounts: { high: 1, medium: 1, low: 1 },
    minExtensionVersion: '0.5.0',
    receivedAt: 1234,
  };

  test('returns the parsed pack status for a popup sender', async () => {
    const h = await setupHarness({ store: { [STATUS_KEY]: stored } });
    const response = await h.send({ type: 'GET_COMPANY_SECRETS_STATUS' }, POPUP_SENDER);
    expect(response).toEqual({ type: 'COMPANY_SECRETS_STATUS', payload: { ...stored, versionUnsupported: false } });
    expect(h.getMock).toHaveBeenCalledWith(STATUS_KEY);
    expect(h.setMock).not.toHaveBeenCalled();
    expect(h.removeMock).not.toHaveBeenCalled();
  });

  test('returns a null payload when no valid pack status is stored', async () => {
    const h = await setupHarness();
    const response = await h.send({ type: 'GET_COMPANY_SECRETS_STATUS' });
    expect(response).toEqual({ type: 'COMPANY_SECRETS_STATUS', payload: null });
  });

  test('surfaces a storage read failure through the listener error envelope', async () => {
    const h = await setupHarness();
    h.getMock.mockRejectedValueOnce(new Error('storage boom'));
    expect(await h.send({ type: 'GET_COMPANY_SECRETS_STATUS' })).toEqual({ error: 'storage boom' });
  });
});

describe('APPLY_DEV_COMPANY_RULES', () => {
  test('refuses apply when disabled, kill-switched, or company secrets are off', async () => {
    for (const settings of [{ enabled: false }, { killSwitch: true }, { companySecrets: { enabled: false } }]) {
      const h = await setupHarness({ settings });
      const response = await h.send(applyMessage());
      expect(response).toEqual({ type: 'APPLY_DEV_COMPANY_RULES_RESULT', payload: { success: false, error: DISABLED_ERROR } });
      expect(h.setMock).not.toHaveBeenCalled();
      expect(h.ensureOffscreen).not.toHaveBeenCalled();
      expect(h.applyCompanyRules).not.toHaveBeenCalled();
      expect(h.appendAudit).not.toHaveBeenCalled();
    }
  });

  test('refuses dev rules in the enterprise build', async () => {
    (globalThis as any).__ENTERPRISE__ = true;
    try {
      const h = await setupHarness();
      const response = await h.send(applyMessage());
      expect(response).toEqual({
        type: 'APPLY_DEV_COMPANY_RULES_RESULT',
        payload: { success: false, error: 'Developer rules are disabled in the enterprise build.' },
      });
      expect(h.setMock).not.toHaveBeenCalled();
      expect(h.ensureOffscreen).not.toHaveBeenCalled();
      expect(h.applyCompanyRules).not.toHaveBeenCalled();
      expect(h.appendAudit).not.toHaveBeenCalled();
    } finally {
      delete (globalThis as any).__ENTERPRISE__;
    }
  });

  test('normalizes and stores the bundle, ensures offscreen, applies and audits in order', async () => {
    const h = await setupHarness();
    const normalized = { schemaVersion: 2, rules: [rule()] };
    h.applyCompanyRules.mockResolvedValue({ applied: 2, skipped: 1, appliedRuleIds: [rule().id], rejectedRuleIds: [] });

    const response = await h.send(applyMessage());

    expect(response).toEqual({ type: 'APPLY_DEV_COMPANY_RULES_RESULT', payload: { success: true, applied: 2, skipped: 1 } });
    expect(h.store[DEV_RULES_KEY]).toEqual(normalized);
    expect(h.setMock.mock.calls).toEqual([[{ [DEV_RULES_KEY]: normalized }]]);
    expect(h.ensureOffscreen).toHaveBeenCalledTimes(1);
    expect(h.applyCompanyRules).toHaveBeenCalledWith(normalized.rules);
    expect(h.appendAudit).toHaveBeenCalledWith({
      type: 'policy.changed', severity: 'warning', source: 'background', reasonCode: 'company-rules-dev-applied',
    });
    expect(firstCallOrder(h.ensureOffscreen)).toBeLessThan(firstCallOrder(h.applyCompanyRules));
    expect(firstCallOrder(h.applyCompanyRules)).toBeLessThan(firstCallOrder(h.setMock));
    expect(firstCallOrder(h.setMock)).toBeLessThan(firstCallOrder(h.appendAudit));
  });

  test('maps a CompanyRuleBundleError to its joined validation errors', async () => {
    const h = await setupHarness();
    const response = await h.send(applyMessage({ schemaVersion: 99, rules: [] }));
    expect(response).toEqual({
      type: 'APPLY_DEV_COMPANY_RULES_RESULT',
      payload: { success: false, error: 'Unsupported company rule schemaVersion 99.' },
    });
    expect(h.setMock).not.toHaveBeenCalled();
    expect(h.ensureOffscreen).not.toHaveBeenCalled();
    expect(h.applyCompanyRules).not.toHaveBeenCalled();
  });

  // Regression (fixed 2026-12-19): DEV_RULES is persisted only after applyCompanyRules succeeds.
  test.each([
    ['Error', new Error('apply failed'), 'apply failed'],
    ['non-Error', 'apply string', 'apply string'],
  ])('maps an apply failure (%s) without persisting the dev bundle', async (_label, rejection, expected) => {
    const h = await setupHarness();
    h.applyCompanyRules.mockRejectedValueOnce(rejection);
    const response = await h.send(applyMessage());
    expect(response).toEqual({ type: 'APPLY_DEV_COMPANY_RULES_RESULT', payload: { success: false, error: expected } });
    expect(h.setMock).not.toHaveBeenCalled();
    expect(h.store[DEV_RULES_KEY]).toBeUndefined();
    expect(h.ensureOffscreen).toHaveBeenCalledTimes(1);
    expect(h.appendAudit).not.toHaveBeenCalled();
  });

  test('swallows an audit failure and still reports success', async () => {
    const h = await setupHarness();
    h.appendAudit.mockRejectedValueOnce(new Error('audit down'));
    const response = await h.send(applyMessage());
    expect(response).toEqual({ type: 'APPLY_DEV_COMPANY_RULES_RESULT', payload: { success: true, applied: 1, skipped: 0 } });
    expect(h.appendAudit).toHaveBeenCalledTimes(1);
  });
});

describe('CLEAR_DEV_COMPANY_RULES', () => {
  test('removes only the dev bundle when the cache holds different rule ids', async () => {
    const cache = {
      schemaVersion: 2,
      rules: [rule({ id: 'corp-rule', pattern: 'CORP-[A-Z]{3}' })],
      lastSuccessfulSync: 5,
      configVersion: 0,
    };
    const h = await setupHarness({
      store: {
        [DEV_RULES_KEY]: { schemaVersion: 2, rules: [rule({ id: 'dev-rule' })] },
        [CACHE_KEY]: cache,
      },
    });

    const response = await h.send({ type: 'CLEAR_DEV_COMPANY_RULES' });

    expect(response).toEqual({ type: 'CLEAR_DEV_COMPANY_RULES_RESULT', payload: { success: true } });
    expect(h.getMock).toHaveBeenCalledWith([DEV_RULES_KEY, CACHE_KEY]);
    expect(h.removeMock.mock.calls).toEqual([[DEV_RULES_KEY]]);
    expect(h.store[DEV_RULES_KEY]).toBeUndefined();
    expect(h.store[CACHE_KEY]).toEqual(cache);
    expect(h.ensureOffscreen).toHaveBeenCalledTimes(1);
    expect(h.applyCompanyRules).toHaveBeenCalledWith([]);
    expect(h.runCompanySecretsSync).toHaveBeenCalledTimes(1);
    expect(h.appendAudit).toHaveBeenCalledWith({
      type: 'policy.changed', severity: 'warning', source: 'background', reasonCode: 'company-rules-dev-cleared',
    });
    expect(firstCallOrder(h.ensureOffscreen)).toBeLessThan(firstCallOrder(h.applyCompanyRules));
    expect(firstCallOrder(h.applyCompanyRules)).toBeLessThan(firstCallOrder(h.removeMock));
    expect(firstCallOrder(h.applyCompanyRules)).toBeLessThan(firstCallOrder(h.runCompanySecretsSync));
    expect(firstCallOrder(h.runCompanySecretsSync)).toBeLessThan(firstCallOrder(h.appendAudit));
  });

  // Regression (fixed 2026-12-19): the clear path used to compare only rule IDs,
  // so a company LKG with the same IDs but different patterns was deleted.
  test.each([
    ['identical rules are fully equal', 'DEV-[A-Z]{3}', 'DEV-[A-Z]{3}', [[DEV_RULES_KEY], [CACHE_KEY]]],
    ['same ids but different patterns are not equal', 'DEV-[A-Z]{3}', 'CORP-[A-Z]{3}', [[DEV_RULES_KEY]]],
  ])('clears the cache only when dev and cached rules are fully equal (%s)', async (
    _label, devPattern, cachedPattern, expectedRemovals,
  ) => {
    const sharedId = 'same-rule-id';
    const cache = { schemaVersion: 2, rules: [rule({ id: sharedId, pattern: cachedPattern })] };
    const h = await setupHarness({
      store: {
        [DEV_RULES_KEY]: { schemaVersion: 2, rules: [rule({ id: sharedId, pattern: devPattern })] },
        [CACHE_KEY]: cache,
      },
    });

    const response = await h.send({ type: 'CLEAR_DEV_COMPANY_RULES' });

    expect(response).toEqual({ type: 'CLEAR_DEV_COMPANY_RULES_RESULT', payload: { success: true } });
    expect(h.removeMock.mock.calls).toEqual(expectedRemovals);
    if (expectedRemovals.length === 2) {
      expect(h.store[CACHE_KEY]).toBeUndefined();
    } else {
      expect(h.store[CACHE_KEY]).toBe(cache);
    }
  });

  // INTENT (confirmed 2026-12-19): CLEAR is deliberately guard-free — it is the
  // cleanup path and must clear dev rules even when the extension or company
  // rules are disabled.
  test('still clears and touches offscreen rules when extension and company rules are disabled', async () => {
    const h = await setupHarness({
      settings: { enabled: false, killSwitch: true, companySecrets: { enabled: false } },
      store: { [DEV_RULES_KEY]: { schemaVersion: 2, rules: [rule()] } },
    });

    const response = await h.send({ type: 'CLEAR_DEV_COMPANY_RULES' });

    expect(response).toEqual({ type: 'CLEAR_DEV_COMPANY_RULES_RESULT', payload: { success: true } });
    expect(h.ensureOffscreen).toHaveBeenCalledTimes(1);
    expect(h.applyCompanyRules).toHaveBeenCalledWith([]);
    expect(h.runCompanySecretsSync).toHaveBeenCalledTimes(1);
    expect(h.appendAudit).toHaveBeenCalledTimes(1);
  });

  // Regression (fixed 2026-12-19): a failed clear must not lose the stored dev bundle.
  test('maps an apply failure without removing the stored dev bundle', async () => {
    const h = await setupHarness({ store: { [DEV_RULES_KEY]: { schemaVersion: 2, rules: [rule()] } } });
    h.applyCompanyRules.mockRejectedValueOnce(new Error('apply failed'));
    const response = await h.send({ type: 'CLEAR_DEV_COMPANY_RULES' });
    expect(response).toEqual({ type: 'CLEAR_DEV_COMPANY_RULES_RESULT', payload: { success: false, error: 'apply failed' } });
    expect(h.removeMock).not.toHaveBeenCalled();
    expect(h.store[DEV_RULES_KEY]).toEqual({ schemaVersion: 2, rules: [rule()] });
    expect(h.ensureOffscreen).toHaveBeenCalledTimes(1);
    expect(h.runCompanySecretsSync).not.toHaveBeenCalled();
    expect(h.appendAudit).not.toHaveBeenCalled();
  });

  test('maps a non-Error sync failure through String and does not audit', async () => {
    const h = await setupHarness();
    h.runCompanySecretsSync.mockRejectedValueOnce('sync string');
    const response = await h.send({ type: 'CLEAR_DEV_COMPANY_RULES' });
    expect(response).toEqual({ type: 'CLEAR_DEV_COMPANY_RULES_RESULT', payload: { success: false, error: 'sync string' } });
    expect(h.applyCompanyRules).toHaveBeenCalledWith([]);
    expect(h.appendAudit).not.toHaveBeenCalled();
  });

  test('swallows an audit failure and still reports success', async () => {
    const h = await setupHarness();
    h.appendAudit.mockRejectedValueOnce(new Error('audit down'));
    const response = await h.send({ type: 'CLEAR_DEV_COMPANY_RULES' });
    expect(response).toEqual({ type: 'CLEAR_DEV_COMPANY_RULES_RESULT', payload: { success: true } });
    expect(h.appendAudit).toHaveBeenCalledTimes(1);
  });
});

test('rejects disallowed senders and invalid APPLY payloads without side effects', async () => {
  const h = await setupHarness();
  expect(await h.send({ type: 'GET_COMPANY_SECRETS_STATUS' }, CONTENT_SENDER)).toBe(NO_RESPONSE);
  expect(await h.send(applyMessage({ rules: [] }), CONTENT_SENDER)).toBe(NO_RESPONSE);
  expect(await h.send({ type: 'CLEAR_DEV_COMPANY_RULES' }, CONTENT_SENDER)).toBe(NO_RESPONSE);
  expect(await h.send({ type: 'APPLY_DEV_COMPANY_RULES', payload: {} })).toBe(NO_RESPONSE);
  expect(h.setMock).not.toHaveBeenCalled();
  expect(h.ensureOffscreen).not.toHaveBeenCalled();
  expect(h.applyCompanyRules).not.toHaveBeenCalled();
});
