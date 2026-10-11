import {
  COMPANY_SECRET_STORAGE_KEYS,
  type CompanySecretRule,
  type CompanySecretsConfig,
  type CompanySecretsSyncResult,
  type WasmCompanyRule,
} from '../shared/company-secrets';

const NATIVE_MESSAGING_HOST = 'com.privacyguardrail.secrets';
const SYNC_ALARM = 'company-secrets-sync';

export class CompanySecretsSync {
  private config: CompanySecretsConfig = {
    enabled: true,
    syncIntervalMinutes: 60,
    fallbackToCache: true,
    maxCacheAgeHours: 168,
  };
  private initialized = false;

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

  private async loadConfig(): Promise<CompanySecretsConfig> {
    // 1. Try chrome.storage.managed (Intune policy)
    const managed = await chrome.storage.managed.get(COMPANY_SECRET_STORAGE_KEYS.MANAGED);
    if (managed[COMPANY_SECRET_STORAGE_KEYS.MANAGED]) {
      const managedConfig = managed[COMPANY_SECRET_STORAGE_KEYS.MANAGED] as Partial<CompanySecretsConfig>;
      return { ...this.config, ...managedConfig };
    }

    // 2. Fallback to chrome.storage.sync (user settings — not for enterprise)
    const synced = await chrome.storage.sync.get(COMPANY_SECRET_STORAGE_KEYS.CONFIG);
    if (synced[COMPANY_SECRET_STORAGE_KEYS.CONFIG]) {
      return { ...this.config, ...synced[COMPANY_SECRET_STORAGE_KEYS.CONFIG] };
    }

    // 3. Defaults
    return this.config;
  }

  async sync(): Promise<void> {
    const startTime = Date.now();
    let rulesApplied = 0;
    let rulesSkipped = 0;
    const errors: string[] = [];

    try {
      const rules = await this.fetchRules();
      if (rules.length === 0) {
        console.log('[CompanySecrets] No rules to apply');
        return;
      }

      await this.applyRules(rules);
      await this.cacheRules(rules);
      rulesApplied = rules.length;
      console.log('[CompanySecrets] Sync successful:', rulesApplied, 'rules');
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e);
      errors.push(err);
      console.warn('[CompanySecrets] Sync failed:', err);
      
      if (this.config.fallbackToCache) {
        try {
          await this.loadFromCache();
          console.log('[CompanySecrets] Loaded rules from cache');
        } catch (cacheErr) {
          errors.push(cacheErr instanceof Error ? cacheErr.message : String(cacheErr));
        }
      }
    }

    const result: CompanySecretsSyncResult = {
      success: errors.length === 0,
      rulesApplied,
      rulesSkipped,
      errors,
      durationMs: Date.now() - startTime,
      source: errors.length === 0 ? 'intune' : 'cache',
    };

    // Log to audit trail
    await this.logSyncResult(result);
  }

  private async fetchRules(): Promise<CompanySecretRule[]> {
    // 1. Try managed storage (Intune policy with rules array)
    const managed = await chrome.storage.managed.get(COMPANY_SECRET_STORAGE_KEYS.MANAGED);
    if (managed[COMPANY_SECRET_STORAGE_KEYS.MANAGED]?.rules?.length) {
      return managed[COMPANY_SECRET_STORAGE_KEYS.MANAGED].rules;
    }

    // 2. Native Messaging Host (Win32 App path)
    try {
      const response = await chrome.runtime.sendNativeMessage(
        NATIVE_MESSAGING_HOST,
        { type: 'GET_RULES' }
      );
      if (response?.success && Array.isArray(response.rules)) {
        return response.rules;
      }
    } catch (e) {
      console.warn('[CompanySecrets] Native messaging failed:', e);
    }

    // 3. Registry fallback (file path from Win32 App install)
    try {
      const local = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE);
      const cache = local[COMPANY_SECRET_STORAGE_KEYS.CACHE];
      if (cache?.rules?.length) {
        return cache.rules;
      }
    } catch (e) {
      console.warn('[CompanySecrets] Cache read failed:', e);
    }

    return [];
  }

  private async applyRules(rules: CompanySecretRule[]): Promise<void> {
    const wasmRules: WasmCompanyRule[] = rules
      .filter(r => r.enabled && this.isValidRegex(r.pattern))
      .map(r => ({
        pattern: r.pattern,
        entity_type: r.entityType,
        replacement: r.replacementTemplate,
        priority: r.priority,
        source: 'company-secret' as const,
      }));

    if (wasmRules.length === 0) {
      console.log('[CompanySecrets] No valid rules to apply');
      return;
    }

    // Send to offscreen document (WASM)
    try {
      await chrome.runtime.sendMessage({
        type: 'UPDATE_COMPANY_RULES',
        payload: { rules: wasmRules },
      });
      console.log('[CompanySecrets] Applied', wasmRules.length, 'rules to WASM');
    } catch (e) {
      console.error('[CompanySecrets] Failed to apply rules to WASM:', e);
      throw e;
    }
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

  private async loadFromCache(): Promise<void> {
    const result = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE);
    const cache = result[COMPANY_SECRET_STORAGE_KEYS.CACHE];
    if (!cache?.rules?.length) {
      throw new Error('No cached rules available');
    }

    const ageHours = (Date.now() - cache.lastSuccessfulSync) / 3_600_000;
    if (ageHours > this.config.maxCacheAgeHours) {
      console.log('[CompanySecrets] Cache expired, purging');
      await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.CACHE);
      throw new Error('Cache expired');
    }

    await this.applyRules(cache.rules);
  }

  private schedulePeriodicSync(): void {
    chrome.alarms.create(SYNC_ALARM, { 
      periodInMinutes: this.config.syncIntervalMinutes 
    });
  }

  private hashConfig(config: CompanySecretsConfig): number {
    return JSON.stringify(config).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  }

  private async logSyncResult(result: CompanySecretsSyncResult): Promise<void> {
    // Log to chrome.storage.local for audit trail
    const logKey = 'companySecretsSyncLog';
    const existing = await chrome.storage.local.get(logKey);
    const log = existing[logKey] || [];
    log.unshift({ ...result, timestamp: Date.now() });
    // Keep last 100 entries
    if (log.length > 100) log.length = 100;
    await chrome.storage.local.set({ [logKey]: log });
  }
}