import {
  COMPANY_SECRET_STORAGE_KEYS,
  COMPANY_SECRETS_SYNC_LOG_KEY,
  type CompanySecretRule,
  type CompanySecretsConfig,
  type CompanySecretsSyncResult,
  type WasmCompanyRule,
} from '../shared/company-secrets';
import { appendConfiguredAuditEvent } from '../shared/audit/background';
import { CompanyRuleBundleError, validateCompanyRuleBundle } from '../shared/company-rule-bundle';
import { COMPANY_RULE_SCHEMA_VERSION, normalizeCompanyRuleBundle } from '../shared/company-rule-schema';

const NATIVE_MESSAGING_HOST = 'com.privacyguardrail.secrets';

/** Chrome alarm name for the periodic rule sync. */
export const COMPANY_SECRETS_SYNC_ALARM = 'company-secrets-sync';

const DEFAULT_CONFIG: CompanySecretsConfig = {
  enabled: true,
  syncIntervalMinutes: 60,
  fallbackToCache: true,
  maxCacheAgeHours: 168,
};

export { COMPANY_SECRETS_SYNC_LOG_KEY };

/** Read the effective company-secrets config (managed > sync > defaults). */
export async function loadCompanySecretsConfig(): Promise<CompanySecretsConfig> {
  const managedArea = chrome.storage?.managed;
  const managed = managedArea?.get
    ? await managedArea.get(COMPANY_SECRET_STORAGE_KEYS.MANAGED)
    : {};
  const managedConfig = managed[COMPANY_SECRET_STORAGE_KEYS.MANAGED];
  if (managedConfig && typeof managedConfig === 'object') {
    const { rules: _rules, schemaVersion: _schemaVersion, ...config } = managedConfig as Partial<CompanySecretsConfig> & {
      rules?: CompanySecretRule[];
      schemaVersion?: number;
    };
    return { ...DEFAULT_CONFIG, ...config };
  }

  const syncArea = chrome.storage?.sync;
  if (syncArea?.get) {
    const synced = await syncArea.get(COMPANY_SECRET_STORAGE_KEYS.CONFIG);
    const syncedConfig = synced[COMPANY_SECRET_STORAGE_KEYS.CONFIG];
    if (syncedConfig && typeof syncedConfig === 'object') {
      return { ...DEFAULT_CONFIG, ...(syncedConfig as Partial<CompanySecretsConfig>) };
    }
  }

  return { ...DEFAULT_CONFIG };
}

/**
 * Send rules to the offscreen WASM. An empty array clears the rules, which is
 * how a disabled policy takes effect without waiting for the document to close.
 */

/**
 * Apply a bundle atomically. The whole bundle is validated before the offscreen
 * document is asked to replace its rules, so an invalid rule cannot leave a
 * partial set behind. The previous (last known good) rules stay active when
 * this throws.
 */
export async function applyCompanyRules(
  rules: CompanySecretRule[],
): Promise<{
  applied: number;
  skipped: number;
  appliedRuleIds: string[];
  rejectedRuleIds: string[];
}> {
  const validation = validateCompanyRuleBundle(rules);
  if (!validation.valid) {
    throw new CompanyRuleBundleError(validation.errors, validation.rejectedRuleIds);
  }

  const response = await chrome.runtime.sendMessage({
    type: 'UPDATE_COMPANY_RULES',
    payload: { rules: validation.wasmRules },
  });
  if (response && typeof response === 'object' && (response as { success?: boolean }).success === false) {
    throw new Error(
      (response as { error?: string }).error ?? 'Offscreen document rejected the company rules.',
    );
  }
  return {
    applied: validation.wasmRules.length,
    skipped: validation.skipped,
    appliedRuleIds: validation.appliedRuleIds,
    rejectedRuleIds: [],
  };
}

/**
 * Explicit rollback to the last known good cache. Unlike the automatic
 * re-apply path, this does not expire the cache first: an operator asking for
 * rollback needs the last good bundle even if it is older than the normal
 * cache window.
 */
export async function rollbackCompanyRules(): Promise<{ applied: number; skipped: number }> {
  const stored = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE);
  const cache = stored[COMPANY_SECRET_STORAGE_KEYS.CACHE];
  if (!cache?.rules?.length) throw new Error('No cached rules available for rollback');
  const cachedRules = normalizeCompanyRuleBundle({
    schemaVersion: cache.schemaVersion,
    rules: cache.rules,
  }).rules;
  const result = await applyCompanyRules(cachedRules);
  return { applied: result.applied, skipped: result.skipped };
}

/**
 * Re-apply the last known good rules after the offscreen document was
 * recreated. The WASM module keeps rules in a process-global, so closing the
 * document drops them until the next sync (up to 60 minutes by default).
 *
 * This is intentionally independent of a `CompanySecretsSync` instance: a
 * service-worker restart can lose the instance while the cache is still valid.
 */
export async function reapplyCachedCompanyRules(): Promise<number> {
  try {
    const config = await loadCompanySecretsConfig();
    if (!config.enabled) return 0;

    const stored = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE);
    const cache = stored[COMPANY_SECRET_STORAGE_KEYS.CACHE];
    if (!cache?.rules?.length) return 0;

    const cachedRules = normalizeCompanyRuleBundle({
      schemaVersion: cache.schemaVersion,
      rules: cache.rules,
    }).rules;
    const ageHours = (Date.now() - cache.lastSuccessfulSync) / 3_600_000;
    if (ageHours > config.maxCacheAgeHours) {
      console.log('[CompanySecrets] Cached rules expired, not reapplying');
      await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.CACHE);
      return 0;
    }

    const { applied, skipped } = await applyCompanyRules(cachedRules);
    if (applied > 0) {
      console.log(`[CompanySecrets] Reapplied ${applied} cached rules after offscreen restart`);
    }
    if (skipped > 0) {
      console.warn(`[CompanySecrets] Skipped ${skipped} cached rules (disabled or invalid regex)`);
    }
    return applied;
  } catch (error) {
    console.warn('[CompanySecrets] Failed to reapply cached rules:', error);
    return 0;
  }
}

export class CompanySecretsSync {
  private config: CompanySecretsConfig = { ...DEFAULT_CONFIG };
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    this.config = await loadCompanySecretsConfig();
    if (!this.config.enabled) {
      console.log('[CompanySecrets] Disabled via policy');
      return;
    }

    await this.sync();
    this.schedulePeriodicSync();
    this.initialized = true;
    console.log('[CompanySecrets] Initialized');
  }

  async sync(): Promise<void> {
    const startTime = Date.now();
    let rulesApplied = 0;
    let rulesSkipped = 0;
    let appliedRuleIds: string[] = [];
    let rejectedRuleIds: string[] = [];
    let source: CompanySecretsSyncResult['source'] = 'intune';
    const errors: string[] = [];

    try {
      const fetched = await this.fetchRules();
      if (!fetched) {
        if (this.config.fallbackToCache) {
          const cached = await this.applyCacheFallback(errors);
          if (cached) {
            rulesApplied = cached.applied;
            rulesSkipped = cached.skipped;
            source = 'cache';
            console.log(`[CompanySecrets] Applied ${rulesApplied} cached rules`);
          }
        }
      } else if (fetched.rules.length === 0) {
        await applyCompanyRules([]);
        await this.cacheRules([]);
        console.log('[CompanySecrets] Sync returned no rules; cleared the matcher');
      } else {
        const result = await applyCompanyRules(fetched.rules);
        rulesApplied = result.applied;
        rulesSkipped = result.skipped;
        appliedRuleIds = result.appliedRuleIds;
        rejectedRuleIds = result.rejectedRuleIds;
        source = fetched.source;
        await this.cacheRules(fetched.rules);
        console.log(`[CompanySecrets] Sync applied ${rulesApplied} rules, skipped ${rulesSkipped}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(message);
      console.warn('[CompanySecrets] Sync failed:', message);

      if (error instanceof CompanyRuleBundleError) {
        rejectedRuleIds = error.rejectedRuleIds;
        rulesSkipped = error.rejectedRuleIds.length;
      }

      if (this.config.fallbackToCache) {
        const cached = await this.applyCacheFallback(errors);
        if (cached) {
          rulesApplied = cached.applied;
          // Keep the rejected-bundle count visible; a rejected bundle is not
          // "zero skipped" just because the LKG cache had no disabled rules.
          rulesSkipped = Math.max(rulesSkipped, cached.skipped);
          source = 'cache';
          console.log(`[CompanySecrets] Applied ${rulesApplied} cached rules`);
        }
      }
    }

    await this.logSyncResult({
      success: errors.length === 0,
      rulesApplied,
      rulesSkipped,
      errors,
      durationMs: Date.now() - startTime,
      source,
    });

    try {
      if (appliedRuleIds.length > 0) {
        await appendConfiguredAuditEvent({
          type: 'rule.applied',
          source: 'nmh',
          ruleIds: appliedRuleIds,
          recordCount: appliedRuleIds.length,
          durationMs: Date.now() - startTime,
        });
      }
      if (rejectedRuleIds.length > 0) {
        await appendConfiguredAuditEvent({
          type: 'rule.rejected',
          severity: 'warning',
          source: 'nmh',
          ruleIds: rejectedRuleIds,
          recordCount: rejectedRuleIds.length,
          errorCode: 'company-rule-invalid',
        });
      }
      if (errors.length > 0) {
        await appendConfiguredAuditEvent({
          type: 'error',
          severity: 'warning',
          source: 'nmh',
          errorCode: 'company-rules-sync-failed',
          durationMs: Date.now() - startTime,
        });
      }
    } catch {
      // Audit failures must not break rule sync.
    }
  }

  /** Clear rules in the running offscreen document. */
  async clearRules(): Promise<void> {
    await applyCompanyRules([]);
    console.log('[CompanySecrets] Cleared company rules');
  }

  private async applyCacheFallback(
    errors: string[],
  ): Promise<{ applied: number; skipped: number } | null> {
    try {
      return await this.applyCachedRules();
    } catch (cacheError) {
      const message = cacheError instanceof Error ? cacheError.message : String(cacheError);
      // No cache and an expired cache are normal states, not sync failures.
      if (!/No cached rules available|Cache expired/.test(message)) {
        errors.push(message);
      }
      return null;
    }
  }

  private async fetchRules(): Promise<{ rules: CompanySecretRule[]; source: 'intune' | 'https' } | null> {
    const managedArea = chrome.storage?.managed;
    const managed = managedArea?.get
      ? await managedArea.get(COMPANY_SECRET_STORAGE_KEYS.MANAGED)
      : {};
    const managedCompany = managed[COMPANY_SECRET_STORAGE_KEYS.MANAGED];
    const managedRules = managedCompany?.rules;
    if (Array.isArray(managedRules) && managedRules.length > 0) {
      return {
        source: 'intune',
        rules: normalizeCompanyRuleBundle({
          schemaVersion: managedCompany?.schemaVersion,
          rules: managedRules,
        }).rules,
      };
    }

    if (this.config.rulesUrl && this.config.rulesSignatureUrl) {
      try {
        const response = await chrome.runtime.sendNativeMessage(NATIVE_MESSAGING_HOST, {
          type: 'FETCH_RULES',
          url: this.config.rulesUrl,
          signatureUrl: this.config.rulesSignatureUrl,
        });
        if (response?.success && Array.isArray(response.rules)) {
          return {
            source: 'https',
            rules: normalizeCompanyRuleBundle({
              schemaVersion: response.schemaVersion,
              rules: response.rules,
            }).rules,
          };
        }
        if (response && response.success === false) {
          throw new Error(response.error ?? 'Native messaging host rejected the remote rules.');
        }
      } catch (error) {
        console.warn('[CompanySecrets] HTTPS rule fetch failed:', error);
      }
    }

    try {
      const response = await chrome.runtime.sendNativeMessage(NATIVE_MESSAGING_HOST, {
        type: 'GET_RULES',
      });
      if (response?.success && Array.isArray(response.rules)) {
        return {
          source: 'intune',
          rules: normalizeCompanyRuleBundle({
            schemaVersion: response.schemaVersion,
            rules: response.rules,
          }).rules,
        };
      }
      if (response && response.success === false) {
        throw new Error(response.error ?? 'Native messaging host returned an error.');
      }
    } catch (error) {
      console.warn('[CompanySecrets] Native messaging failed:', error);
    }

    return null;
  }

  private async applyCachedRules(): Promise<{ applied: number; skipped: number }> {
    const stored = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE);
    const cache = stored[COMPANY_SECRET_STORAGE_KEYS.CACHE];
    if (!cache?.rules?.length) {
      throw new Error('No cached rules available');
    }

    const cachedRules = normalizeCompanyRuleBundle({
      schemaVersion: cache.schemaVersion,
      rules: cache.rules,
    }).rules;
    const ageHours = (Date.now() - cache.lastSuccessfulSync) / 3_600_000;
    if (ageHours > this.config.maxCacheAgeHours) {
      console.log('[CompanySecrets] Cache expired, purging');
      await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.CACHE);
      throw new Error('Cache expired');
    }

    return applyCompanyRules(cachedRules);
  }

  private async cacheRules(rules: CompanySecretRule[]): Promise<void> {
    const cache = {
      schemaVersion: COMPANY_RULE_SCHEMA_VERSION,
      rules,
      lastSuccessfulSync: Date.now(),
      configVersion: this.hashConfig(this.config),
    };
    await chrome.storage.local.set({ [COMPANY_SECRET_STORAGE_KEYS.CACHE]: cache });
  }

  private schedulePeriodicSync(): void {
    chrome.alarms.create(COMPANY_SECRETS_SYNC_ALARM, {
      periodInMinutes: this.config.syncIntervalMinutes,
    });
  }

  private hashConfig(config: CompanySecretsConfig): number {
    return JSON.stringify(config)
      .split('')
      .reduce((sum, character) => sum + character.charCodeAt(0), 0);
  }

  private async logSyncResult(result: CompanySecretsSyncResult): Promise<void> {
    const existing = await chrome.storage.local.get(COMPANY_SECRETS_SYNC_LOG_KEY);
    const log = existing[COMPANY_SECRETS_SYNC_LOG_KEY] || [];
    log.unshift({ ...result, timestamp: Date.now() });
    if (log.length > 100) log.length = 100;
    await chrome.storage.local.set({ [COMPANY_SECRETS_SYNC_LOG_KEY]: log });
  }
}
