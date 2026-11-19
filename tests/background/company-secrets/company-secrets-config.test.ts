// The sync pipeline has exactly one config authority: the extension settings
// record. These tests pin that the resolver reads it, that the enable gate
// acts on the same value, and that managed storage is not consulted at all.

import {
  CompanySecretsSync,
  resolveCompanySecretsConfig,
  SYNC_ALARM,
} from '../../../src/background/company-secrets/company-secrets-sync';
import {
  COMPANY_SECRET_DEFAULTS,
  type CompanySecretsConfig,
} from '../../../src/shared/protocol/company-secrets';
import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';

const NATIVE_HOST = 'com.privacyguardrail.secrets';

const DISABLED_CONFIG: CompanySecretsConfig = {
  enabled: false,
  syncIntervalMinutes: 15,
  fallbackToCache: false,
  maxCacheAgeHours: 24,
  starterPackEnabled: false,
};

const sendNativeMessage = jest.fn();
const managedGet = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async () => ({
          pg_settings: { ...DEFAULT_SETTINGS, companySecrets: DISABLED_CONFIG },
        })),
        set: jest.fn(async () => undefined),
        remove: jest.fn(async () => undefined),
      },
      managed: { get: managedGet },
    },
    runtime: { sendNativeMessage },
    alarms: { create: jest.fn() },
  };
});

describe('company-secrets config authority', () => {
  test('resolves the sync config from the settings record', async () => {
    await expect(resolveCompanySecretsConfig()).resolves.toEqual(DISABLED_CONFIG);
    expect(managedGet).not.toHaveBeenCalled();
  });

  test('initialize() gates on the resolved settings config', async () => {
    const sync = new CompanySecretsSync();

    await sync.initialize();

    expect(sendNativeMessage).not.toHaveBeenCalled();
    expect(chrome.alarms.create).not.toHaveBeenCalled();
    expect(sync.getActiveRuleBatch().rules).toEqual([]);
  });

  test('a supplied config drives the schedule instead of a second source', async () => {
    sendNativeMessage.mockResolvedValue({ success: true, rules: [] });
    const sync = new CompanySecretsSync();

    await sync.initialize({ ...COMPANY_SECRET_DEFAULTS, syncIntervalMinutes: 15 });

    expect(sendNativeMessage).toHaveBeenCalledWith(NATIVE_HOST, { type: 'GET_RULES' });
    expect(chrome.alarms.create).toHaveBeenCalledWith(SYNC_ALARM, {
      periodInMinutes: 15,
    });
    expect(managedGet).not.toHaveBeenCalled();
  });
});
