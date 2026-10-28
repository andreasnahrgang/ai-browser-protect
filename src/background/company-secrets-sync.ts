import {
  COMPANY_SECRET_DEFAULTS,
  COMPANY_SECRET_MAX_PATTERN_LENGTH,
  COMPANY_SECRET_STORAGE_KEYS,
  type CompanySecretEntityType,
  type CompanySecretRule,
  type CompanySecretsConfig,
  type CompanySecretsSyncResult,
  type WasmCompanyRule,
} from '../shared/company-secrets';

const NATIVE_MESSAGING_HOST = 'com.privacyguardrail.secrets';
const SYNC_ALARM = 'company-secrets-sync';
const SYNC_LOG_KEY = 'companySecretsSyncLog';
const SYNC_LOG_LIMIT = 100;

const SUPPORTED_ENTITY_TYPES: readonly CompanySecretEntityType[] = [
  'PROJECT_CODE',
  'TICKET_ID',
  'INTERNAL_REF',
  'CUSTOM_SECRET',
];

function isSupportedEntityType(value: unknown): value is CompanySecretEntityType {
  return typeof value === 'string' && (SUPPORTED_ENTITY_TYPES as readonly string[]).includes(value);
}

function looksLikeCompanySecretRule(value: unknown): value is CompanySecretRule {
  return (
    Boolean(value) &&
    typeof (value as CompanySecretRule).pattern === 'string' &&
    typeof (value as CompanySecretRule).entityType === 'string'
  );
}

/**
 * Enterprise company-secret rule sync.
 *
 * Fetches tenant rules (Intune managed storage → native messaging host →
 * local cache fallback), converts them to WASM wire rules, and keeps the
 * active rule set in memory. The service worker owns delivery to the WASM
 * pipeline: it pushes `getActiveRules()` to the offscreen document whenever
 * that document is (re)created, so rules survive offscreen idle-unloads and
 * nothing here needs the offscreen to be running.
 *
 * Provenance rules:
 * - Only rules freshly read from managed storage or the native host refresh
 *   the local cache (`lastSuccessfulSync`). Serving from the cache reports
 *   `source: 'cache'` and never refreshes the cache age, so a stale cache
 *   ages out instead of perpetuating itself.
 */
export class CompanySecretsSync {
  private config: CompanySecretsConfig = { ...COMPANY_SECRET_DEFAULTS };
  private initialized = false;
  private activeRules: WasmCompanyRule[] = [];

  async initialize(): Promise<void> {
    if (this.initialized) return;

    this.config = await this.loadConfig();
    if (!this.config.enabled) {
      console.log('[CompanySecrets] Disabled via policy');
      return;
    }

    await this.sync();
    this.schedulePeriodicSync();
    this.initialized = true;
    console.log('[CompanySecrets] Initialized');
  }

  /** Rules that should currently be active in the WASM pipeline. */
  getActiveRules(): WasmCompanyRule[] {
    return this.activeRules;
  }

  async sync(): Promise<CompanySecretsSyncResult> {
    const startTime = Date.now();
    const errors: string[] = [];
    let rulesSkipped = 0;
    let source: CompanySecretsSyncResult['source'] = 'intune';
    let rules: CompanySecretRule[] | null = null;

    // 1. Managed storage (Intune device configuration profile).
    const managedRules = await this.readManagedRules(errors);
    if (managedRules && managedRules.length > 0) {
      rules = managedRules;
    }

    // 2. Native messaging host (Win32 App path).
    if (rules === null) {
      const nativeRules = await this.readNativeRules(errors);
      if (nativeRules.length > 0) {
        rules = nativeRules;
      }
    }

    // 3. Local cache fallback — only when the policy allows it. Serving from
    // the cache does not refresh `lastSuccessfulSync` (see class doc).
    if (rules === null && this.config.fallbackToCache) {
      const cachedRules = await this.readCacheRules(errors);
      if (cachedRules && cachedRules.length > 0) {
        rules = cachedRules;
        source = 'cache';
      }
    }

    if (rules === null) {
      // Nothing configured anywhere; an empty tenant is a valid state.
      this.activeRules = [];
      const result: CompanySecretsSyncResult = {
        success: errors.length === 0,
        rulesApplied: 0,
        rulesSkipped,
        errors,
        durationMs: Date.now() - startTime,
        source,
      };
      await this.logSyncResult(result);
      return result;
    }

    const wasmRules = this.toWasmRules(rules, (ruleId, reason) => {
      rulesSkipped += 1;
      console.warn(`[CompanySecrets] Skipped rule ${ruleId}: ${reason}`);
    });
    this.activeRules = wasmRules;

    if (source === 'intune') {
      await this.cacheRules(rules);
    }

    const result: CompanySecretsSyncResult = {
      success: errors.length === 0,
      rulesApplied: wasmRules.length,
      rulesSkipped,
      errors,
      durationMs: Date.now() - startTime,
      source,
    };
    await this.logSyncResult(result);
    return result;
  }

  private async loadConfig(): Promise<CompanySecretsConfig> {
    // 1. chrome.storage.managed (Intune policy)
    try {
      const managed = await chrome.storage.managed.get(COMPANY_SECRET_STORAGE_KEYS.MANAGED);
      const managedConfig = managed[COMPANY_SECRET_STORAGE_KEYS.MANAGED] as
        Partial<CompanySecretsConfig> | undefined;
      if (managedConfig && typeof managedConfig === 'object') {
        return { ...COMPANY_SECRET_DEFAULTS, ...managedConfig };
      }
    } catch (e) {
      console.warn('[CompanySecrets] Managed storage read failed:', e);
    }

    // 2. Fallback to chrome.storage.sync (user settings — not for enterprise)
    try {
      const synced = await chrome.storage.sync.get(COMPANY_SECRET_STORAGE_KEYS.CONFIG);
      const syncedConfig = synced[COMPANY_SECRET_STORAGE_KEYS.CONFIG] as
        Partial<CompanySecretsConfig> | undefined;
      if (syncedConfig && typeof syncedConfig === 'object') {
        return { ...COMPANY_SECRET_DEFAULTS, ...syncedConfig };
      }
    } catch {
      // chrome.storage.sync may be unavailable; defaults are fine.
    }

    // 3. Defaults
    return { ...COMPANY_SECRET_DEFAULTS };
  }

  /** Managed-storage rules, or null when the key is absent/invalid. */
  private async readManagedRules(errors: string[]): Promise<CompanySecretRule[] | null> {
    try {
      const managed = await chrome.storage.managed.get(COMPANY_SECRET_STORAGE_KEYS.MANAGED);
      const entry = managed[COMPANY_SECRET_STORAGE_KEYS.MANAGED] as { rules?: unknown } | undefined;
      const rules = entry?.rules;
      if (!Array.isArray(rules)) return null;
      return rules.filter(looksLikeCompanySecretRule);
    } catch (e) {
      errors.push(`Managed storage read failed: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }

  /** Native-host rules; empty when the host is unavailable (normal outside Intune). */
  private async readNativeRules(errors: string[]): Promise<CompanySecretRule[]> {
    try {
      const response = (await chrome.runtime.sendNativeMessage(NATIVE_MESSAGING_HOST, {
        type: 'GET_RULES',
      })) as { success?: boolean; rules?: unknown } | undefined;
      if (response?.success && Array.isArray(response.rules)) {
        return response.rules.filter(looksLikeCompanySecretRule);
      }
      return [];
    } catch (e) {
      // An uninstalled host is the normal case outside managed deployments.
      console.warn('[CompanySecrets] Native messaging failed:', e);
      errors.push(`Native messaging failed: ${e instanceof Error ? e.message : String(e)}`);
      return [];
    }
  }

  /**
   * Age-checked local cache. Returns null when there is no usable cache and
   * pushes an error when a cache exists but is expired (and purges it).
   */
  private async readCacheRules(errors: string[]): Promise<CompanySecretRule[] | null> {
    try {
      const result = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE);
      const cache = result[COMPANY_SECRET_STORAGE_KEYS.CACHE];
      if (!cache?.rules?.length) return null;

      const lastSuccessfulSync =
        typeof cache.lastSuccessfulSync === 'number' ? cache.lastSuccessfulSync : 0;
      const ageHours = (Date.now() - lastSuccessfulSync) / 3_600_000;
      if (ageHours > this.config.maxCacheAgeHours) {
        console.log('[CompanySecrets] Cache expired, purging');
        await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.CACHE);
        errors.push(
          `Cache expired (${Math.round(ageHours)}h old, limit ${this.config.maxCacheAgeHours}h)`,
        );
        return null;
      }

      return Array.isArray(cache.rules) ? cache.rules.filter(looksLikeCompanySecretRule) : null;
    } catch (e) {
      errors.push(`Cache read failed: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }

  /**
   * Convert tenant rules to WASM wire rules. Skipped rules (disabled,
   * malformed, over-length, unsupported type, regex that the JS validator
   * rejects) are counted via `onSkip` so the audit trail can show exactly
   * what was dropped and why.
   */
  private toWasmRules(
    rules: CompanySecretRule[],
    onSkip: (ruleId: string, reason: string) => void,
  ): WasmCompanyRule[] {
    const wasmRules: WasmCompanyRule[] = [];
    for (const rule of rules) {
      const ruleId = typeof rule.id === 'string' ? rule.id : '<no id>';
      if (!rule.enabled) {
        onSkip(ruleId, 'disabled');
        continue;
      }
      if (rule.pattern.length === 0) {
        onSkip(ruleId, 'empty pattern');
        continue;
      }
      if (rule.pattern.length > COMPANY_SECRET_MAX_PATTERN_LENGTH) {
        onSkip(ruleId, `pattern exceeds ${COMPANY_SECRET_MAX_PATTERN_LENGTH} chars`);
        continue;
      }
      if (!isSupportedEntityType(rule.entityType)) {
        onSkip(ruleId, `unsupported entity type: ${String(rule.entityType)}`);
        continue;
      }
      if (!this.isValidRegex(rule.pattern)) {
        onSkip(ruleId, 'invalid regex');
        continue;
      }
      wasmRules.push({
        pattern: rule.pattern,
        entity_type: rule.entityType,
        replacement: rule.replacementTemplate,
        priority: rule.priority,
        source: 'company-secret',
      });
    }
    return wasmRules;
  }

  private isValidRegex(pattern: string): boolean {
    try {
      new RegExp(pattern);
      return true;
    } catch {
      return false;
    }
  }

  private async cacheRules(rules: CompanySecretRule[]): Promise<void> {
    const cache = {
      rules,
      lastSuccessfulSync: Date.now(),
      configVersion: this.hashConfig(this.config),
    };
    await chrome.storage.local.set({ [COMPANY_SECRET_STORAGE_KEYS.CACHE]: cache });
  }

  private schedulePeriodicSync(): void {
    chrome.alarms.create(SYNC_ALARM, {
      periodInMinutes: this.config.syncIntervalMinutes,
    });
  }

  private hashConfig(config: CompanySecretsConfig): number {
    return JSON.stringify(config)
      .split('')
      .reduce((a, c) => a + c.charCodeAt(0), 0);
  }

  private async logSyncResult(result: CompanySecretsSyncResult): Promise<void> {
    // Log to chrome.storage.local for audit trail
    const existing = await chrome.storage.local.get(SYNC_LOG_KEY);
    const log = existing[SYNC_LOG_KEY] || [];
    log.unshift({ ...result, timestamp: Date.now() });
    // Keep last N entries
    if (log.length > SYNC_LOG_LIMIT) log.length = SYNC_LOG_LIMIT;
    await chrome.storage.local.set({ [SYNC_LOG_KEY]: log });
  }
}
