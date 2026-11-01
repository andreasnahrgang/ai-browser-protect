import {
  COMPANY_SECRET_DEFAULTS,
  COMPANY_SECRET_MAX_PATTERN_LENGTH,
  COMPANY_SECRET_STORAGE_KEYS,
  type CompanyRulesUpdateReport,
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
 * - Regex authority (Phase R3.2): the JS `RegExp` pre-check is only a
 *   *hint* — JS and the Rust `regex` crate differ in dialect (lookarounds
 *   exist only in JS; Rust named groups use `(?P<name>)`; Rust supports
 *   POSIX character classes). Sync therefore SUBMITS every structurally
 *   valid rule to the WASM pipeline even when JS would reject it, and the
 *   pipeline's authoritative accept/reject report (via
 *   {@link CompanySecretsSync.applyRuntimeReport}) is what prunes the
 *   active rule set. A rule is "applied" only once Rust accepted it.
 */
export class CompanySecretsSync {
  private config: CompanySecretsConfig = { ...COMPANY_SECRET_DEFAULTS };
  private initialized = false;
  private activeRules: WasmCompanyRule[] = [];
  private lastSyncResultTimestamp: number | null = null;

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

  /**
   * Apply the WASM pipeline's authoritative accept/reject report for a batch
   * that `pushCompanyRules()` sent earlier (Phase R3.2).
   *
   * The active rule set is pruned only when it is still exactly the batch the
   * report describes — a concurrent re-sync may already have replaced it, in
   * which case the report is stale for the new batch and a fresh runtime
   * report has to arrive for it. The report itself must be self-consistent
   * (`accepted + rejected.length === sentRules.length`); anything else is a
   * bridge/protocol bug and is logged, not acted on.
   *
   * After pruning, the newest sync-log entry is amended so `rulesApplied`
   * states what Rust accepted — a JS RegExp rejection is only a hint, so the
   * persisted number can only ever drop here, never before.
   */
  async applyRuntimeReport(
    sentRules: readonly WasmCompanyRule[],
    report: CompanyRulesUpdateReport,
  ): Promise<void> {
    if (typeof report?.error === 'string') {
      console.warn(
        '[CompanySecrets] Runtime report carries an error; active rules kept as sent:',
        report.error,
      );
      return;
    }
    const reportedTotal = report.accepted + report.rejected.length;
    if (reportedTotal !== sentRules.length) {
      console.warn(
        `[CompanySecrets] Runtime report covers ${reportedTotal} of ${sentRules.length} submitted rules — treating it as stale, no pruning`,
      );
      return;
    }
    if (JSON.stringify(this.activeRules) !== JSON.stringify(sentRules)) {
      console.warn(
        '[CompanySecrets] Active rules no longer match the reported batch (likely re-synced) — report ignored',
      );
      return;
    }
    const rejectedIndices = new Set(report.rejected.map((rejected) => rejected.index));
    const pruned = this.activeRules.filter((_, index) => !rejectedIndices.has(index));
    if (pruned.length !== this.activeRules.length) {
      console.warn(
        `[CompanySecrets] Runtime pruned ${this.activeRules.length - pruned.length} rule(s) the Rust regex engine rejected`,
      );
    }
    this.activeRules = pruned;
    await this.recordRuntimeReportInLog(report, pruned.length);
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
   * malformed, over-length, unsupported type) are counted via `onSkip` so
   * the audit trail can show exactly what was dropped and why.
   *
   * Dialect note (Phase R3.2): patterns the JS RegExp rejects are still
   * submitted — the Rust `regex` crate is the authority on what the
   * pipeline can run, and its dialect differs from JS (see the divergence
   * table in tests/background/company-secrets-sync.test.ts). Rules that
   * neither engine accepts are pruned by the runtime report instead, so no
   * broken pattern ever reaches the active set.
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
      // Fast-path hint only (R3.2): a JS RegExp failure influences nothing
      // — the rule ships and the Rust report decides. Logged for operators
      // staring at a pattern that looks broken in their tooling.
      if (!this.isValidRegex(rule.pattern)) {
        console.warn(
          `[CompanySecrets] JS-side hint: ${ruleId} is not a valid JS RegExp — submitted for Rust-side validation anyway`,
        );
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
    const log = (existing[SYNC_LOG_KEY] || []) as SyncLogEntry[];
    const entry: SyncLogEntry = { ...result, timestamp: Date.now() };
    log.unshift(entry);
    // Keep last N entries
    if (log.length > SYNC_LOG_LIMIT) log.length = SYNC_LOG_LIMIT;
    await chrome.storage.local.set({ [SYNC_LOG_KEY]: log });
    // Pointer for applyRuntimeReport's log amendment (Phase R3.2).
    this.lastSyncResultTimestamp = entry.timestamp;
  }

  /**
   * Amend the newest sync-log entry with the runtime report's outcome and
   * correct `rulesApplied` to the number of rules Rust actually accepted.
   * Best-effort: a failed write only loses audit detail, never rules.
   */
  private async recordRuntimeReportInLog(
    report: CompanyRulesUpdateReport,
    rulesApplied: number,
  ): Promise<void> {
    if (this.lastSyncResultTimestamp === null) return;
    try {
      const existing = await chrome.storage.local.get(SYNC_LOG_KEY);
      const log = (existing[SYNC_LOG_KEY] || []) as SyncLogEntry[];
      const entry = log.find((candidate) => candidate.timestamp === this.lastSyncResultTimestamp);
      if (!entry) {
        console.warn('[CompanySecrets] Newest sync log entry vanished before the runtime report');
        return;
      }
      entry.rulesApplied = rulesApplied;
      entry.runtimeRejected = report.rejected;
      await chrome.storage.local.set({ [SYNC_LOG_KEY]: log });
    } catch (e) {
      console.warn('[CompanySecrets] Runtime report log amendment failed:', e);
    }
  }
}

/** Shape of the entries stored under {@link SYNC_LOG_KEY}. */
interface SyncLogEntry extends CompanySecretsSyncResult {
  timestamp: number;
  /** Runtime report correction (Phase R3.2), when the WASM push was answered. */
  runtimeRejected?: CompanyRulesUpdateReport['rejected'];
}
