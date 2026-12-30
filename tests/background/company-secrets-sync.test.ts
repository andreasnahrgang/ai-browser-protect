import fs from 'fs';
import path from 'path';

import {
  applyCompanyRules,
  CompanySecretsSync,
  COMPANY_SECRETS_SYNC_ALARM,
  loadCompanySecretsConfig,
  reapplyCachedCompanyRules,
  rollbackCompanyRules,
} from '../../src/background/company-secrets-sync';
import {
  COMPANY_SECRET_STORAGE_KEYS,
  type CompanySecretRule,
} from '../../src/shared/company-secrets';
import { AUDIT_STORAGE_KEY } from '../../src/shared/audit/audit-log';

const MANAGED_KEY = COMPANY_SECRET_STORAGE_KEYS.MANAGED;
const CACHE_KEY = COMPANY_SECRET_STORAGE_KEYS.CACHE;
const LOG_KEY = 'companySecretsSyncLog';

function rule(overrides: Partial<CompanySecretRule> = {}): CompanySecretRule {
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

function cachedRule(overrides: Partial<CompanySecretRule> = {}): CompanySecretRule {
  return rule(overrides);
}

describe('company secrets sync', () => {
  let store: Record<string, unknown>;
  let managed: Record<string, unknown>;
  let synced: Record<string, unknown>;
  let sendMessage: jest.Mock;
  let sendNativeMessage: jest.Mock;
  let alarmsCreate: jest.Mock;
  let alarmsClear: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    store = {};
    managed = {};
    synced = {};
    sendMessage = jest.fn().mockResolvedValue({ success: true });
    sendNativeMessage = jest.fn().mockRejectedValue(new Error('no native host'));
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
          get: jest.fn(async (key: string) => ({ [key]: managed[key] })),
        },
        sync: {
          get: jest.fn(async (key: string) => ({ [key]: synced[key] })),
        },
      },
      runtime: {
        sendMessage,
        sendNativeMessage,
        getManifest: jest.fn(() => ({ version: '0.5.0' })),
      },
      alarms: {
        create: alarmsCreate,
        clear: alarmsClear,
      },
    };
  });

  test('applies managed rules, caches them, and schedules the alarm', async () => {
    managed[MANAGED_KEY] = {
      enabled: true,
      syncIntervalMinutes: 30,
      fallbackToCache: true,
      maxCacheAgeHours: 168,
      rules: [rule()],
    };

    await new CompanySecretsSync().initialize();

    expect(sendMessage).toHaveBeenCalledWith({
      type: 'UPDATE_COMPANY_RULES',
      payload: {
        rules: [
          {
            id: '550e8400-e29b-41d4-a716-446655440000',
            pattern: 'PRJ-[A-Z]{3}',
            entity_type: 'PROJECT_CODE',
            replacement: 'ANON_PROJECT_$1',
            priority: 150,
            source: 'company-secret',
          },
        ],
      },
    });
    expect((store[CACHE_KEY] as { rules: CompanySecretRule[] }).rules).toHaveLength(1);
    expect(alarmsCreate).toHaveBeenCalledWith(COMPANY_SECRETS_SYNC_ALARM, {
      periodInMinutes: 30,
    });
    expect((store[LOG_KEY] as Array<{ rulesApplied: number; rulesSkipped: number }>)[0]).toEqual(
      expect.objectContaining({ rulesApplied: 1, rulesSkipped: 0, success: true })
    );
  });

  test('rejects an invalid bundle and re-applies the cached last known good rules', async () => {
    store[CACHE_KEY] = {
      rules: [cachedRule()],
      lastSuccessfulSync: Date.now(),
      configVersion: 0,
    };
    managed[MANAGED_KEY] = {
      enabled: true,
      fallbackToCache: true,
      maxCacheAgeHours: 168,
      rules: [
        rule(),
        rule({ id: 'disabled', enabled: false }),
        rule({ id: 'invalid', pattern: '(' }),
      ],
    };

    await new CompanySecretsSync().initialize();

    const ruleCalls = sendMessage.mock.calls.filter(
      (call) => (call[0] as { type?: string } | undefined)?.type === 'UPDATE_COMPANY_RULES',
    );
    expect(ruleCalls).toHaveLength(1);
    const applied = (ruleCalls[0][0] as { payload: { rules: unknown[] } }).payload.rules;
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({ pattern: 'PRJ-[A-Z]{3}' });
    expect((store[CACHE_KEY] as { rules: CompanySecretRule[] }).rules).toHaveLength(1);
    expect((store[LOG_KEY] as Array<{ rulesApplied: number; rulesSkipped: number; success: boolean; source: string }>)[0]).toEqual(
      expect.objectContaining({ rulesApplied: 1, rulesSkipped: 3, success: false, source: 'cache' })
    );
  });

  test('does not apply or cache an invalid bundle when no LKG exists', async () => {
    managed[MANAGED_KEY] = {
      enabled: true,
      fallbackToCache: true,
      rules: [
        rule(),
        rule({ id: 'lookahead', pattern: '(?=a)' }),
        rule({ id: 'backref', pattern: '(a)\\1' }),
        rule({ id: 'too-long', pattern: 'a'.repeat(2049) }),
      ],
    };

    await new CompanySecretsSync().initialize();

    expect(sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'UPDATE_COMPANY_RULES' }),
    );
    expect(store[CACHE_KEY]).toBeUndefined();
    expect((store[LOG_KEY] as Array<{ rulesApplied: number; success: boolean }>)[0]).toEqual(
      expect.objectContaining({ rulesApplied: 0, success: false })
    );
  });

  test('rolls back to the cached rules even when the cache is older than the normal window', async () => {
    store[CACHE_KEY] = {
      rules: [cachedRule()],
      lastSuccessfulSync: Date.now() - 500 * 3_600_000,
      configVersion: 0,
    };

    await expect(rollbackCompanyRules()).resolves.toEqual({ applied: 1, skipped: 0 });
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'UPDATE_COMPANY_RULES',
        payload: expect.objectContaining({ rules: expect.any(Array) }),
      }),
    );
  });

  test('keeps the last known good cache when a sync returns no rules', async () => {
    store[CACHE_KEY] = {
      rules: [cachedRule()],
      lastSuccessfulSync: Date.now(),
      configVersion: 0,
    };
    managed[MANAGED_KEY] = { enabled: true, rules: [] };

    await new CompanySecretsSync().initialize();

    expect((store[CACHE_KEY] as { rules: CompanySecretRule[] }).rules).toHaveLength(1);
  });

  test('reports corrupt cached rules without deleting the cache', async () => {
    const corrupt = {
      rules: [null],
      lastSuccessfulSync: Date.now(),
      configVersion: 0,
    };
    store[CACHE_KEY] = corrupt as never;

    await expect(rollbackCompanyRules()).rejects.toThrow(/Cached rules are invalid/);
    expect(store[CACHE_KEY]).toEqual(corrupt);
  });

  test('logs an empty sync instead of returning silently', async () => {
    managed[MANAGED_KEY] = { enabled: true, rules: [] };

    await new CompanySecretsSync().initialize();

    expect(sendMessage).not.toHaveBeenCalled();
    expect((store[LOG_KEY] as Array<{ rulesApplied: number; success: boolean }>)[0]).toEqual(
      expect.objectContaining({ rulesApplied: 0, success: true })
    );
  });

  test('reapplies cached rules after an offscreen restart', async () => {
    store[CACHE_KEY] = {
      rules: [rule()],
      lastSuccessfulSync: Date.now(),
      configVersion: 0,
    };
    managed[MANAGED_KEY] = { enabled: true, fallbackToCache: true, maxCacheAgeHours: 168 };

    await expect(reapplyCachedCompanyRules()).resolves.toBe(1);

    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'UPDATE_COMPANY_RULES',
        payload: expect.objectContaining({ rules: expect.arrayContaining([expect.objectContaining({ pattern: 'PRJ-[A-Z]{3}' })]) }),
      })
    );
  });

  test('keeps the last known good rules inside the 168-hour offline window', async () => {
    store[CACHE_KEY] = {
      rules: [rule()],
      lastSuccessfulSync: Date.now() - 167 * 3_600_000,
      configVersion: 0,
    };
    managed[MANAGED_KEY] = { enabled: true, fallbackToCache: true, maxCacheAgeHours: 168 };

    await expect(reapplyCachedCompanyRules()).resolves.toBe(1);
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'UPDATE_COMPANY_RULES',
        payload: expect.objectContaining({ rules: expect.any(Array) }),
      }),
    );
  });

  test('does not reapply an expired cache', async () => {
    store[CACHE_KEY] = {
      rules: [rule()],
      lastSuccessfulSync: Date.now() - 200 * 3_600_000,
      configVersion: 0,
    };
    managed[MANAGED_KEY] = { enabled: true, fallbackToCache: true, maxCacheAgeHours: 168 };

    await expect(reapplyCachedCompanyRules()).resolves.toBe(0);

    expect(sendMessage).not.toHaveBeenCalled();
    expect(store[CACHE_KEY]).toBeUndefined();
  });

  test('clears rules with an empty payload', async () => {
    await new CompanySecretsSync().clearRules();

    expect(sendMessage).toHaveBeenCalledWith({
      type: 'UPDATE_COMPANY_RULES',
      payload: { rules: [] },
    });
  });

  test('falls back to the cache when the source fails', async () => {
    store[CACHE_KEY] = {
      rules: [cachedRule()],
      lastSuccessfulSync: Date.now(),
      configVersion: 0,
    };
    managed[MANAGED_KEY] = { enabled: true, fallbackToCache: true, maxCacheAgeHours: 168 };

    await new CompanySecretsSync().initialize();

    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'UPDATE_COMPANY_RULES',
        payload: expect.objectContaining({ rules: expect.any(Array) }),
      })
    );
    expect((store[LOG_KEY] as Array<{ source: string }>)[0]).toEqual(
      expect.objectContaining({ source: 'cache' })
    );
  });

  test('fetches signed rules over HTTPS through the native host', async () => {
    managed[MANAGED_KEY] = {
      enabled: true,
      rulesUrl: 'https://rules.example.com/company-secrets.json',
      rulesSignatureUrl: 'https://rules.example.com/company-secrets.json.sig',
    };
    sendNativeMessage.mockImplementation(async (_host: string, message: { type?: string }) => {
      if (message.type === 'FETCH_RULES') {
        return { success: true, rules: [rule()], schemaVersion: 2 };
      }
      throw new Error('local rules not expected');
    });

    await new CompanySecretsSync().initialize();

    expect(sendNativeMessage).toHaveBeenCalledWith(
      'com.privacyguardrail.secrets',
      expect.objectContaining({
        type: 'FETCH_RULES',
        url: 'https://rules.example.com/company-secrets.json',
        signatureUrl: 'https://rules.example.com/company-secrets.json.sig',
      }),
    );
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'UPDATE_COMPANY_RULES',
        payload: expect.objectContaining({
          rules: expect.arrayContaining([expect.objectContaining({ pattern: 'PRJ-[A-Z]{3}' })]),
        }),
      }),
    );
    expect((store[LOG_KEY] as Array<{ source: string }>)[0]).toEqual(
      expect.objectContaining({ source: 'https' }),
    );
  });

  test('falls back to the local host and cache when HTTPS fails', async () => {
    store[CACHE_KEY] = {
      rules: [cachedRule()],
      lastSuccessfulSync: Date.now(),
      configVersion: 0,
    };
    managed[MANAGED_KEY] = {
      enabled: true,
      fallbackToCache: true,
      maxCacheAgeHours: 168,
      rulesUrl: 'https://rules.example.com/company-secrets.json',
      rulesSignatureUrl: 'https://rules.example.com/company-secrets.json.sig',
    };
    sendNativeMessage.mockImplementation(async (_host: string, message: { type?: string }) => {
      if (message.type === 'FETCH_RULES') throw new Error('network down');
      if (message.type === 'GET_RULES') throw new Error('host down');
      throw new Error('unexpected');
    });

    await new CompanySecretsSync().initialize();

    expect((store[LOG_KEY] as Array<{ source: string; rulesApplied: number }>)[0]).toEqual(
      expect.objectContaining({ source: 'cache', rulesApplied: 1 }),
    );
  });

  test('exposes managed config without leaking inline rules', async () => {
    managed[MANAGED_KEY] = {
      enabled: false,
      syncIntervalMinutes: 15,
      fallbackToCache: false,
      maxCacheAgeHours: 24,
      rules: [rule()],
    };

    await expect(loadCompanySecretsConfig()).resolves.toEqual({
      enabled: false,
      syncIntervalMinutes: 15,
      fallbackToCache: false,
      maxCacheAgeHours: 24,
      baseline: 'core10',
      enforceSeverity: 'high',
    });
  });

  describe('company-secrets baseline filtering', () => {
    const baselineRuleIds = [
      'cs-contribution-margin',
      'cs-cost-structure',
      'cs-unlisted-rule',
      'project-code',
      '550e8400-e29b-41d4-a716-446655440000',
    ];

    function baselineRules(): CompanySecretRule[] {
      return baselineRuleIds.map((id) => rule({
        id,
        pattern: 'PRJ-[A-Z]{3}',
        severity: 'high',
      }));
    }

    function appliedRuleIds(): string[] {
      const calls = sendMessage.mock.calls.filter(
        ([message]) => message?.type === 'UPDATE_COMPANY_RULES',
      );
      const rules = calls.length > 0 ? calls[calls.length - 1][0].payload.rules : [];
      return rules.map((entry: { id: string }) => entry.id);
    }

    test('defaults to core10 and keeps customer rules while caching the full set', async () => {
      managed[MANAGED_KEY] = {
        enabled: true,
        rules: baselineRules(),
      };

      await new CompanySecretsSync().initialize();

      expect(appliedRuleIds()).toEqual([
        'cs-contribution-margin',
        'project-code',
        '550e8400-e29b-41d4-a716-446655440000',
      ]);
      expect((store[CACHE_KEY] as { rules: CompanySecretRule[] }).rules.map((entry) => entry.id))
        .toEqual(baselineRuleIds);
    });

    test('extended20 keeps every cs- rule and every customer rule', async () => {
      managed[MANAGED_KEY] = {
        enabled: true,
        baseline: 'extended20',
        rules: baselineRules(),
      };

      await new CompanySecretsSync().initialize();

      expect(appliedRuleIds()).toEqual(baselineRuleIds);
    });

    test('none drops all cs- rules but preserves customer and identifier rules', async () => {
      managed[MANAGED_KEY] = {
        enabled: true,
        baseline: 'none',
        rules: baselineRules(),
      };

      await new CompanySecretsSync().initialize();

      expect(appliedRuleIds()).toEqual([
        'project-code',
        '550e8400-e29b-41d4-a716-446655440000',
      ]);
      expect((store[CACHE_KEY] as { rules: CompanySecretRule[] }).rules.map((entry) => entry.id))
        .toEqual(baselineRuleIds);
    });

    test('re-applies the selected baseline from an unfiltered cache', async () => {
      store[CACHE_KEY] = {
        schemaVersion: 2,
        rules: baselineRules(),
        lastSuccessfulSync: Date.now(),
        configVersion: 0,
      };
      managed[MANAGED_KEY] = {
        enabled: true,
        baseline: 'extended20',
        fallbackToCache: true,
        maxCacheAgeHours: 168,
      };

      await expect(reapplyCachedCompanyRules()).resolves.toBe(5);
      expect(appliedRuleIds()).toHaveLength(5);
    });

    test('reports severity counts for the rules kept by the baseline', async () => {
      sendNativeMessage.mockResolvedValue({
        success: true,
        schemaVersion: 2,
        rules: [
          rule({ id: 'cs-contribution-margin', severity: 'high' }),
          rule({ id: 'cs-cost-structure', severity: 'high' }),
          rule({ id: 'project-code', pattern: 'PRJ-[A-Z]{3}', severity: 'low' }),
        ],
        packId: 'acme-pack',
        packVersion: '1.2.0',
        packPublisher: 'ACME',
        packSignatureState: 'verified',
      });
      managed[MANAGED_KEY] = {
        enabled: true,
        baseline: 'core10',
      };

      await new CompanySecretsSync().initialize();

      expect(store[COMPANY_SECRET_STORAGE_KEYS.STATUS]).toEqual(
        expect.objectContaining({
          ruleCount: 3,
          enabledCount: 2,
          severityCounts: { high: 1, medium: 0, low: 1 },
        }),
      );
    });
  });

  test('applyCompanyRules throws when the offscreen document rejects the rules', async () => {
    sendMessage.mockResolvedValueOnce({ success: false, error: 'bad rules' });

    await expect(applyCompanyRules([rule()])).rejects.toThrow('bad rules');
  });

  describe('signed pack status', () => {
    function packReply(overrides: Record<string, unknown> = {}) {
      return {
        success: true,
        schemaVersion: 2,
        rules: [rule()],
        packId: 'acme-pack',
        packVersion: '1.2.0',
        packPublisher: 'ACME',
        packSignatureState: 'verified',
        packMinExtensionVersion: '0.1.0',
        ...overrides,
      };
    }

    function answeredReply(overrides: Record<string, unknown> = {}) {
      sendNativeMessage.mockResolvedValue(packReply(overrides));
    }

    function lastUpdateRules(): unknown[] | undefined {
      const calls = sendMessage.mock.calls.filter(
        ([message]) => message?.type === 'UPDATE_COMPANY_RULES',
      );
      return calls.length > 0 ? calls[calls.length - 1][0].payload.rules : undefined;
    }

    test('records the pack it applied', async () => {
      answeredReply();

      await new CompanySecretsSync().initialize();

      expect(lastUpdateRules()).toHaveLength(1);
      expect(store[COMPANY_SECRET_STORAGE_KEYS.STATUS]).toEqual(
        expect.objectContaining({
          packId: 'acme-pack',
          packVersion: '1.2.0',
          publisher: 'ACME',
          signatureState: 'verified',
          ruleCount: 1,
          enabledCount: 1,
          versionUnsupported: false,
        }),
      );
    });

    test('audits the pack lifecycle for the SIEM trail', async () => {
      answeredReply();

      await new CompanySecretsSync().initialize();

      const audit = store[AUDIT_STORAGE_KEY] as { events?: Array<Record<string, unknown>> };
      expect(audit?.events ?? []).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ type: 'pack.applied', source: 'nmh', recordCount: 1 }),
          expect.objectContaining({ type: 'rule.applied', source: 'nmh' }),
        ]),
      );
    });

    test('audits a refused pack with the rejection code', async () => {
      sendNativeMessage.mockResolvedValue({
        success: false,
        error: 'PACK_REVOKED: pack "acme" or its key is revoked',
      });

      await new CompanySecretsSync().initialize();

      const audit = store[AUDIT_STORAGE_KEY] as { events?: Array<Record<string, unknown>> };
      expect(audit?.events ?? []).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'pack.rejected',
            severity: 'warning',
            source: 'nmh',
            reasonCode: 'pack_revoked',
          }),
        ]),
      );
      expect(audit?.events ?? []).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ type: 'pack.applied' }),
        ]),
      );
    });

    test('applies the host contract golden for the shipped starter pack', async () => {
      // The starter pack targets 0.6.0, the release that first ships packs.
      (chrome.runtime.getManifest as jest.Mock).mockReturnValue({ version: '0.6.0' });
      const golden = JSON.parse(
        fs.readFileSync(
          path.join(__dirname, '../../packs/fixtures/contract/get-rules-starter.json'),
          'utf8',
        ),
      );
      sendNativeMessage.mockResolvedValue(golden);

      await new CompanySecretsSync().initialize();

      const applied = lastUpdateRules() as Array<Record<string, unknown>>;
      expect(applied).toHaveLength(10);
      // The matcher payload is the WASM shape, not the rule object.
      expect(applied[0]).toEqual(
        expect.objectContaining({
          id: 'project-code',
          entity_type: 'PROJECT_CODE',
          replacement: 'PROJECT',
          source: 'company-secret',
        }),
      );
      // The cached rules keep what the host sent, so a dropped field is visible.
      const cached = (store[CACHE_KEY] as { rules: CompanySecretRule[] }).rules;
      expect(cached[0]).toEqual(
        expect.objectContaining({ source: 'pack', severity: 'high', version: 1 }),
      );
      expect(store[COMPANY_SECRET_STORAGE_KEYS.STATUS]).toEqual(
        expect.objectContaining({
          packId: 'privacy-guardrail-starter',
          packVersion: '1.0.0',
          publisher: 'Privacy Guardrail',
          signatureState: 'verified',
          ruleCount: 10,
          enabledCount: 10,
          severityCounts: { high: 5, medium: 3, low: 2 },
        }),
      );
    });

    test('reports the severity distribution of the applied rules', async () => {
      answeredReply({
        rules: [
          rule({ severity: 'high' }),
          rule({ id: 'second', severity: 'high' }),
          rule({ id: 'third', severity: 'low' }),
          rule({ id: 'disabled', enabled: false, severity: 'medium' }),
        ],
      });

      await new CompanySecretsSync().initialize();

      expect(store[COMPANY_SECRET_STORAGE_KEYS.STATUS]).toEqual(
        expect.objectContaining({
          enabledCount: 3,
          severityCounts: { high: 2, medium: 0, low: 1 },
        }),
      );
    });

    test('refuses a pack that needs a newer extension and applies nothing', async () => {
      answeredReply({ packMinExtensionVersion: '9.9.9' });

      await new CompanySecretsSync().initialize();

      // Fail closed: the rules must not reach the matcher.
      expect(lastUpdateRules()).toEqual([]);
      expect(store[COMPANY_SECRET_STORAGE_KEYS.STATUS]).toEqual(
        expect.objectContaining({
          packId: 'acme-pack',
          versionUnsupported: true,
          rejectionCode: 'PACK_UNSUPPORTED',
          enabledCount: 0,
        }),
      );
      // The cache keeps the previous rules; the rejected pack is not cached.
      expect(store[CACHE_KEY]).toBeUndefined();
    });

    test('keeps the failure code when the host refuses the pack', async () => {
      sendNativeMessage.mockResolvedValue({
        success: false,
        error: 'PACK_REVOKED: pack "acme" or its key is revoked',
      });

      await new CompanySecretsSync().initialize();

      expect(store[COMPANY_SECRET_STORAGE_KEYS.STATUS]).toEqual(
        expect.objectContaining({
          rejectionCode: 'PACK_REVOKED',
          rejectionReason: expect.stringContaining('revoked'),
        }),
      );
    });

    test('clears the status when no pack is configured', async () => {
      sendNativeMessage.mockResolvedValue({ success: true, schemaVersion: 2, rules: [rule()] });

      await new CompanySecretsSync().initialize();

      expect(store[COMPANY_SECRET_STORAGE_KEYS.STATUS]).toBeUndefined();
    });
  });

  describe('enterprise fail-closed rules', () => {
    afterEach(() => {
      delete (globalThis as any).__ENTERPRISE__;
    });

    function lastUpdateRules(): unknown[] | undefined {
      const calls = sendMessage.mock.calls.filter(
        ([message]) => message?.type === 'UPDATE_COMPANY_RULES',
      );
      return calls.length > 0 ? calls[calls.length - 1][0].payload.rules : undefined;
    }

    test('rejects unsigned host rules instead of applying them', async () => {
      (globalThis as any).__ENTERPRISE__ = true;
      sendNativeMessage.mockResolvedValue({ success: true, schemaVersion: 2, rules: [rule()] });

      await new CompanySecretsSync().initialize();

      expect(sendMessage).not.toHaveBeenCalled();
      expect((store[LOG_KEY] as Array<{ success: boolean; errors: string[] }>)[0]).toEqual(
        expect.objectContaining({
          success: false,
          errors: [expect.stringContaining('PACK_SIGNATURE_INVALID')],
        }),
      );
      expect(store[COMPANY_SECRET_STORAGE_KEYS.STATUS]).toEqual(
        expect.objectContaining({ rejectionCode: 'PACK_SIGNATURE_INVALID' }),
      );
    });

    test('rejects unsigned HTTPS rules from the host', async () => {
      (globalThis as any).__ENTERPRISE__ = true;
      managed[MANAGED_KEY] = {
        enabled: true,
        rulesUrl: 'https://rules.example.com/company-secrets.json',
        rulesSignatureUrl: 'https://rules.example.com/company-secrets.json.sig',
      };
      sendNativeMessage.mockImplementation(async (_host: string, message: { type?: string }) => {
        if (message.type === 'FETCH_RULES') {
          return { success: true, schemaVersion: 2, rules: [rule()] };
        }
        throw new Error('GET_RULES should not run after a signature rejection');
      });

      await new CompanySecretsSync().initialize();

      expect(sendMessage).not.toHaveBeenCalled();
      expect((store[LOG_KEY] as Array<{ success: boolean }>)[0]).toEqual(
        expect.objectContaining({ success: false }),
      );
    });

    test('applies host rules when the host reports a verified signature', async () => {
      (globalThis as any).__ENTERPRISE__ = true;
      sendNativeMessage.mockResolvedValue({
        success: true,
        schemaVersion: 2,
        rules: [rule()],
        signatureRequired: true,
        signatureValid: true,
      });

      await new CompanySecretsSync().initialize();

      expect(lastUpdateRules()).toHaveLength(1);
      expect(store[CACHE_KEY]).toEqual(expect.objectContaining({ enterpriseVerified: true }));
      expect((store[LOG_KEY] as Array<{ success: boolean; rulesApplied: number }>)[0]).toEqual(
        expect.objectContaining({ success: true, rulesApplied: 1 }),
      );
    });

    test('purges a legacy cache without the enterprise verification marker', async () => {
      (globalThis as any).__ENTERPRISE__ = true;
      store[CACHE_KEY] = {
        rules: [cachedRule()],
        lastSuccessfulSync: Date.now(),
        configVersion: 0,
      };
      managed[MANAGED_KEY] = { enabled: true, fallbackToCache: true, maxCacheAgeHours: 168 };

      await expect(reapplyCachedCompanyRules()).resolves.toBe(0);

      expect(sendMessage).not.toHaveBeenCalled();
      expect(store[CACHE_KEY]).toBeUndefined();
    });

    test('does not fall back to a legacy cache in Enterprise', async () => {
      (globalThis as any).__ENTERPRISE__ = true;
      store[CACHE_KEY] = {
        rules: [cachedRule()],
        lastSuccessfulSync: Date.now(),
        configVersion: 0,
      };
      managed[MANAGED_KEY] = { enabled: true, fallbackToCache: true, maxCacheAgeHours: 168 };

      await new CompanySecretsSync().initialize();

      expect(sendMessage).not.toHaveBeenCalled();
      expect(store[CACHE_KEY]).toBeUndefined();
    });

    test('purges a legacy cache even when the policy is disabled', async () => {
      (globalThis as any).__ENTERPRISE__ = true;
      store[CACHE_KEY] = {
        rules: [cachedRule()],
        lastSuccessfulSync: Date.now(),
        configVersion: 0,
      };
      managed[MANAGED_KEY] = { enabled: false };

      await new CompanySecretsSync().initialize();

      expect(store[CACHE_KEY]).toBeUndefined();
    });

    test('refuses rollback to a legacy cache in Enterprise', async () => {
      (globalThis as any).__ENTERPRISE__ = true;
      store[CACHE_KEY] = {
        rules: [cachedRule()],
        lastSuccessfulSync: Date.now(),
        configVersion: 0,
      };

      await expect(rollbackCompanyRules()).rejects.toThrow(/No verified cached rules/);
      expect(store[CACHE_KEY]).toBeUndefined();
    });

    test('reapplies a verified Enterprise cache', async () => {
      (globalThis as any).__ENTERPRISE__ = true;
      store[CACHE_KEY] = {
        rules: [cachedRule()],
        lastSuccessfulSync: Date.now(),
        configVersion: 0,
        enterpriseVerified: true,
      };
      managed[MANAGED_KEY] = { enabled: true, fallbackToCache: true, maxCacheAgeHours: 168 };

      await expect(reapplyCachedCompanyRules()).resolves.toBe(1);
    });

    test('ignores local dev rules in the enterprise build', async () => {
      (globalThis as any).__ENTERPRISE__ = true;
      store[COMPANY_SECRET_STORAGE_KEYS.DEV_RULES] = {
        schemaVersion: 2,
        rules: [rule({ id: 'dev-rule', pattern: 'DEV-[A-Z]{3}' })],
      };
      managed[MANAGED_KEY] = {
        enabled: true,
        rules: [rule({ id: 'corp-rule', pattern: 'CORP-[A-Z]{3}' })],
      };

      await new CompanySecretsSync().initialize();

      expect(lastUpdateRules()).toEqual([
        expect.objectContaining({ id: 'corp-rule', pattern: 'CORP-[A-Z]{3}' }),
      ]);
    });

    test('keeps dev rules precedence outside the enterprise build', async () => {
      store[COMPANY_SECRET_STORAGE_KEYS.DEV_RULES] = {
        schemaVersion: 2,
        rules: [rule({ id: 'dev-rule', pattern: 'DEV-[A-Z]{3}' })],
      };
      managed[MANAGED_KEY] = {
        enabled: true,
        rules: [rule({ id: 'corp-rule', pattern: 'CORP-[A-Z]{3}' })],
      };

      await new CompanySecretsSync().initialize();

      expect(lastUpdateRules()).toEqual([
        expect.objectContaining({ id: 'dev-rule', pattern: 'DEV-[A-Z]{3}' }),
      ]);
    });
  });
});
