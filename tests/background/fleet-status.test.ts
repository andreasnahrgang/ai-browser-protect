import {
  collectFleetStatus,
  publishFleetStatus,
} from '../../src/background/fleet-status';
import { COMPANY_SECRETS_SYNC_LOG_KEY } from '../../src/background/company-secrets-sync';
import { COMPANY_SECRET_STORAGE_KEYS } from '../../src/shared/company-secrets';
import { FLEET_STATUS_KEY } from '../../src/shared/fleet-status';

const CACHE_KEY = COMPANY_SECRET_STORAGE_KEYS.CACHE;

function installChromeMock(options: {
  store: Record<string, unknown>;
  managed: Record<string, unknown>;
  health: unknown;
  report?: (message: { type?: string }) => unknown;
}): jest.Mock {
  const sendNativeMessage = jest.fn(async (_host: string, message: { type?: string }) => {
    if (message?.type === 'HEALTH') {
      if (options.health instanceof Error) throw options.health;
      return options.health;
    }
    if (message?.type === 'REPORT_STATUS') {
      return options.report ? options.report(message) : { success: true };
    }
    throw new Error(`unexpected native message ${message?.type}`);
  });

  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (keys?: string | string[]) => {
          if (Array.isArray(keys)) {
            return Object.fromEntries(keys.map((key) => [key, options.store[key]]));
          }
          if (typeof keys === 'string') return { [keys]: options.store[keys] };
          return { ...options.store };
        }),
        set: jest.fn(async (value: Record<string, unknown>) => {
          Object.assign(options.store, value);
        }),
        remove: jest.fn(async (key: string) => {
          delete options.store[key];
        }),
      },
      managed: {
        get: jest.fn(async () => options.managed),
      },
      sync: {
        get: jest.fn(async () => ({})),
      },
    },
    runtime: {
      sendNativeMessage,
      getManifest: () => ({ version: '0.5.0' }),
    },
  };
  return sendNativeMessage;
}

describe('fleet status collection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('collects version, policy, sync, and signature metadata without content', async () => {
    const store: Record<string, unknown> = {
      pg_settings: {
        enabled: false,
        failClosed: false,
        companySecrets: { enabled: false, syncIntervalMinutes: 60 },
      },
      [CACHE_KEY]: {
        schemaVersion: 2,
        lastSuccessfulSync: 1_800_000_000_000,
        rules: [{ pattern: 'SECRET-PATTERN', id: 'rule-1' }],
      },
      [COMPANY_SECRETS_SYNC_LOG_KEY]: [
        {
          success: true,
          rulesApplied: 3,
          rulesSkipped: 2,
          source: 'intune',
          timestamp: 1_800_000_000_500,
        },
      ],
    };
    const managed = {
      failClosed: true,
      companySecrets: { enabled: true },
    };
    installChromeMock({
      store,
      managed,
      health: {
        success: true,
        hostVersion: '1.2.0',
        rulesCount: 4,
        rulesSkipped: 1,
        schemaVersion: 2,
        rulesKeyId: '00112233445566778899aabbccddeeff',
        signatureValid: true,
        signatureRequired: true,
      },
    });

    const snapshot = await collectFleetStatus();

    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      extensionVersion: '0.5.0',
      hostVersion: '1.2.0',
      policySource: 'managed',
      policyLockedFields: 2,
      policyErrors: 0,
      companyRulesEnabled: true,
      rulesSchemaVersion: 2,
      rulesCount: 4,
      rulesSkipped: 1,
      rulesKeyId: '00112233445566778899aabbccddeeff',
      signatureValid: true,
      signatureRequired: true,
      lastRulesSyncAt: 1_800_000_000_500,
      lastRulesSyncSuccess: true,
      lastRulesSyncSource: 'intune',
      lastSuccessfulRulesSyncAt: 1_800_000_000_000,
      protectionEnabled: false,
      failClosed: true,
    });
    expect(snapshot.policyHash).toMatch(/^[0-9a-f]{8}$/);

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('SECRET-PATTERN');
    expect(serialized).not.toContain('prompt');
    expect(serialized).not.toContain('url');
  });

  test('reports signed policy as the policy source', async () => {
    const signed = {
      schemaVersion: 1,
      policyVersion: 2,
      issuedAt: Date.now() - 1000,
      expiresAt: Date.now() + 86_400_000,
      rollbackCounter: 1,
      policy: { enabled: false },
      keyId: null,
      verifiedAt: Date.now(),
      signatureRequired: true,
    };
    installChromeMock({ store: { pg_signed_policy: signed }, managed: {}, health: null });

    const snapshot = await collectFleetStatus();
    expect(snapshot.policySource).toBe('signed');
  });

  test('publishes locally and reports to the native host', async () => {
    const store: Record<string, unknown> = {};
    const sendNativeMessage = installChromeMock({
      store,
      managed: {},
      health: { success: true, hostVersion: '1.2.0', signatureValid: false },
    });

    const snapshot = await publishFleetStatus();

    expect(snapshot).not.toBeNull();
    expect(store[FLEET_STATUS_KEY]).toEqual(snapshot);
    expect(sendNativeMessage).toHaveBeenCalledWith(
      'com.privacyguardrail.secrets',
      expect.objectContaining({ type: 'REPORT_STATUS', status: snapshot }),
    );
  });

  test('falls back to cache metadata when the host is unavailable', async () => {
    const store: Record<string, unknown> = {
      [CACHE_KEY]: {
        schemaVersion: 2,
        lastSuccessfulSync: 1_800_000_000_000,
        rules: [{}, {}, {}],
      },
      [COMPANY_SECRETS_SYNC_LOG_KEY]: [
        { success: false, rulesSkipped: 4, source: 'cache', timestamp: 1_800_000_100_000 },
      ],
    };
    installChromeMock({
      store,
      managed: {},
      health: new Error('no native host'),
    });

    const snapshot = await collectFleetStatus();

    expect(snapshot).toMatchObject({
      hostVersion: null,
      rulesSchemaVersion: 2,
      rulesCount: 3,
      rulesSkipped: 4,
      lastRulesSyncAt: 1_800_000_100_000,
      lastRulesSyncSuccess: false,
      lastRulesSyncSource: 'cache',
      lastSuccessfulRulesSyncAt: 1_800_000_000_000,
      signatureValid: false,
    });
  });

  test('treats a non-success health response as unavailable', async () => {
    installChromeMock({
      store: {},
      managed: {},
      health: { success: false, error: 'rules rejected' },
    });

    const snapshot = await collectFleetStatus();
    expect(snapshot.hostVersion).toBeNull();
    expect(snapshot.signatureValid).toBe(false);
  });

  test('returns null when collection itself fails', async () => {
    installChromeMock({ store: {}, managed: {}, health: null });
    (globalThis as any).chrome.storage.local.get = jest.fn(async () => {
      throw new Error('storage unavailable');
    });

    await expect(publishFleetStatus()).resolves.toBeNull();
  });

  test('keeps the local snapshot when the native host is unavailable', async () => {
    const store: Record<string, unknown> = {};
    installChromeMock({
      store,
      managed: {},
      health: new Error('no native host'),
      report: () => {
        throw new Error('no native host');
      },
    });

    const snapshot = await publishFleetStatus();

    expect(snapshot).toMatchObject({
      hostVersion: null,
      rulesKeyId: null,
      signatureValid: false,
      lastRulesSyncSource: 'none',
      lastRulesSyncAt: null,
      lastRulesSyncSuccess: null,
    });
    expect(store[FLEET_STATUS_KEY]).toEqual(snapshot);
  });
});
