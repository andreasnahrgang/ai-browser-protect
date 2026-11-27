import { COMPANY_SECRET_STORAGE_KEYS, type CompanySecretRule } from '../../src/shared/company-secrets';
import { AUDIT_STORAGE_KEY } from '../../src/shared/audit/audit-log';

const COMPANY_OFFSCREEN_URL = 'offscreen/offscreen.html';

function rule(): CompanySecretRule {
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
  };
}

describe('background company secrets recovery', () => {
  beforeEach(() => {
    store = {};
    managed = {};
  });

  let store: Record<string, unknown> = {};
  let managed: Record<string, unknown> = {};
  let sendMessage: jest.Mock;
  let createDocument: jest.Mock;
  let alarmsCreate: jest.Mock;
  let alarmsClear: jest.Mock;
  let alarmListener: ((alarm: { name: string }) => void) | undefined;
  let installedListener: (() => Promise<void>) | undefined;
  let storageChangedListener:
    | ((changes: Record<string, unknown>, areaName: string) => void)
    | undefined;

  async function importWorker(): Promise<void> {
    jest.resetModules();
    alarmListener = undefined;
    installedListener = undefined;
    storageChangedListener = undefined;

    sendMessage = jest.fn().mockImplementation(async (message: { type?: string }) => {
      if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
      if (message?.type === 'UPDATE_COMPANY_RULES') return { success: true };
      if (message?.type === 'COLLECT_SYSTEM_SIGNALS') {
        return { type: 'SYSTEM_SIGNALS', payload: { browserMemoryGb: 16, webGpu: 'available' } };
      }
      return {};
    });
    createDocument = jest.fn().mockResolvedValue(undefined);
    alarmsCreate = jest.fn();
    alarmsClear = jest.fn().mockResolvedValue(true);

    (globalThis as any).chrome = {
      storage: {
        local: {
          get: jest.fn(async (key: string) => ({ [key]: store[key] })),
          set: jest.fn(async (value: Record<string, unknown>) => {
            store = { ...store, ...value };
          }),
          remove: jest.fn(async (key: string) => {
            delete store[key];
          }),
        },
        managed: {
          get: jest.fn(async (key?: string) => (key ? { [key]: managed[key] } : managed)),
        },
        sync: {
          get: jest.fn(async (key: string) => ({ [key]: undefined })),
        },
        onChanged: {
          addListener: jest.fn((listener) => {
            storageChangedListener = listener;
          }),
        },
      },
      runtime: {
        sendMessage,
        sendNativeMessage: jest.fn().mockRejectedValue(new Error('no native host')),
        onMessage: { addListener: jest.fn() },
        onInstalled: {
          addListener: jest.fn((listener) => {
            installedListener = listener;
          }),
        },
        onStartup: { addListener: jest.fn() },
        getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
      },
      offscreen: {
        hasDocument: jest.fn().mockResolvedValue(false),
        createDocument,
        closeDocument: jest.fn().mockResolvedValue(undefined),
      },
      tabs: {
        query: jest.fn().mockResolvedValue([]),
        get: jest.fn(),
        create: jest.fn(),
        sendMessage: jest.fn().mockResolvedValue(undefined),
        onActivated: { addListener: jest.fn() },
        onUpdated: { addListener: jest.fn() },
      },
      action: {
        setIcon: jest.fn(),
        setBadgeText: jest.fn(),
      },
      alarms: {
        create: alarmsCreate,
        clear: alarmsClear,
        onAlarm: {
          addListener: jest.fn((listener) => {
            alarmListener = listener;
          }),
        },
      },
    };

    await import('../../src/background/service-worker');
  }

  async function flushAsyncWork(): Promise<void> {
    for (let i = 0; i < 40; i += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 50));
    for (let i = 0; i < 40; i += 1) await Promise.resolve();
  }

  test('reapplies cached rules when the sync alarm fires after a worker restart', async () => {
    store[COMPANY_SECRET_STORAGE_KEYS.CACHE] = {
      rules: [rule()],
      lastSuccessfulSync: Date.now(),
      configVersion: 0,
    };

    await importWorker();
    alarmListener?.({ name: 'company-secrets-sync' });
    await flushAsyncWork();

    expect(createDocument).toHaveBeenCalledWith(
      expect.objectContaining({ url: COMPANY_OFFSCREEN_URL })
    );
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'UPDATE_COMPANY_RULES',
        payload: expect.objectContaining({
          rules: expect.arrayContaining([expect.objectContaining({ pattern: 'PRJ-[A-Z]{3}' })]),
        }),
      })
    );
    expect(alarmsCreate).toHaveBeenCalledWith('company-secrets-sync', expect.any(Object));
  });

  test('reloads company secrets when the managed policy changes', async () => {
    store[COMPANY_SECRET_STORAGE_KEYS.CACHE] = {
      rules: [rule()],
      lastSuccessfulSync: Date.now(),
      configVersion: 0,
    };

    await importWorker();
    storageChangedListener?.({}, 'managed');
    await flushAsyncWork();

    expect(createDocument).toHaveBeenCalledWith(
      expect.objectContaining({ url: COMPANY_OFFSCREEN_URL })
    );
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'UPDATE_COMPANY_RULES',
        payload: expect.objectContaining({ rules: expect.any(Array) }),
      })
    );
  });

  test('clears the alarm and company rules when the kill switch is active', async () => {
    store[COMPANY_SECRET_STORAGE_KEYS.CACHE] = {
      rules: [rule()],
      lastSuccessfulSync: Date.now(),
      configVersion: 0,
    };
    managed.killSwitch = true;

    await importWorker();
    (chrome.offscreen as unknown as { hasDocument: jest.Mock }).hasDocument.mockResolvedValue(true);
    storageChangedListener?.({}, 'managed');
    await flushAsyncWork();

    expect(alarmsClear).toHaveBeenCalledWith('company-secrets-sync');
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'UPDATE_COMPANY_RULES',
        payload: { rules: [] },
      })
    );

    const audit = store[AUDIT_STORAGE_KEY] as { events?: Array<Record<string, unknown>> };
    expect(audit?.events ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'policy.changed',
          severity: 'critical',
          reasonCode: 'kill-switch',
        }),
      ])
    );
  });

  test('clears the alarm and leaves the company offscreen closed when policy disables the feature', async () => {
    managed.companySecrets = { enabled: false };

    await importWorker();
    await installedListener?.();
    await flushAsyncWork();

    expect(alarmsClear).toHaveBeenCalledWith('company-secrets-sync');
    expect(createDocument).not.toHaveBeenCalledWith(
      expect.objectContaining({ url: COMPANY_OFFSCREEN_URL })
    );
  });
});
