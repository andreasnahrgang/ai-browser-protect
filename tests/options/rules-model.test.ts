import { get } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { createRulesModel } from '../../src/options/rules-model';

jest.mock('../../src/shared/storage', () => ({
  loadSettings: jest.fn(async () => ({ ...require('../../src/shared/constants').DEFAULT_SETTINGS })),
}));
jest.mock('../../src/shared/rule-diagnostics', () => ({
  RULE_HITS_STORAGE_KEY: 'pg_rule_hits',
  buildRuleDiagnostics: jest.fn(() => ({ rules: [] })),
}));
jest.mock('../../src/shared/adapter-health', () => ({
  ADAPTER_HEALTH_STORAGE_KEY: 'pg_adapter_health',
  parseAdapterHealth: jest.fn(() => ({ 'chatgpt.com': { status: 'ok' } })),
}));
jest.mock('../../src/shared/rule-test-console', () => ({
  buildRuleTestMatches: jest.fn(() => [{ ruleId: 'r1' }]),
}));
jest.mock('../../src/shared/detection-config', () => ({
  detectionOptionsFromSettings: jest.fn(() => ({})),
}));

const { buildRuleDiagnostics } = jest.requireMock('../../src/shared/rule-diagnostics');
const { parseAdapterHealth } = jest.requireMock('../../src/shared/adapter-health');
const { buildRuleTestMatches } = jest.requireMock('../../src/shared/rule-test-console');

function setup() {
  const store: Record<string, unknown> = {
    pg_rule_hits: { r1: 2 },
  };
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
        remove: jest.fn(async (key: string) => { delete store[key]; }),
      },
    },
    runtime: {
      sendMessage: jest.fn(async () => ({
        type: 'PII_RESULT',
        payload: { spans: [{ start: 0, end: 1, entity_type: 'PERSON', text: 'A', score: 0.9 }] },
      })),
    },
    permissions: {
      request: jest.fn(async () => true),
    },
  };
  return { model: createRulesModel(), store };
}

describe('options rules model', () => {
  beforeEach(() => jest.clearAllMocks());

  test('refreshes rule diagnostics and adapter health', async () => {
    const { model } = setup();

    await model.refreshRuleDiagnostics();
    await model.refreshAdapterHealth();

    expect(buildRuleDiagnostics).toHaveBeenCalled();
    expect(get(model.ruleDiagnostics)).toEqual({ rules: [] });
    expect(parseAdapterHealth).toHaveBeenCalled();
    expect(get(model.adapterHealth)).toEqual({ 'chatgpt.com': { status: 'ok' } });
  });

  test('clears rule hit diagnostics', async () => {
    const { model, store } = setup();
    store.pg_rule_hits = { r1: 2 };

    await model.clearRuleDiagnostics();

    expect(chrome.storage.local.remove).toHaveBeenCalledWith('pg_rule_hits');
    expect(buildRuleDiagnostics).toHaveBeenCalled();
  });

  test('tests rules through the detection pipeline', async () => {
    const { model } = setup();

    await expect(model.testRules('Alice')).resolves.toEqual({
      matches: [{ ruleId: 'r1' }],
    });
    expect(buildRuleTestMatches).toHaveBeenCalled();
  });

  test('grants a custom site and syncs registration', async () => {
    const { model } = setup();

    await expect(model.grantCustomSite('chat.example.com')).resolves.toBe(true);
    expect(chrome.permissions.request).toHaveBeenCalledWith({
      origins: ['https://chat.example.com/*'],
    });
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'SYNC_CUSTOM_SITES' });
  });
});
