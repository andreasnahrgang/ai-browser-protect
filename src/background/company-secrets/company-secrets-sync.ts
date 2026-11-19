import {
  COMPANY_SECRET_DEFAULTS,
  COMPANY_SECRET_MAX_PATTERN_LENGTH,
  COMPANY_SECRET_STORAGE_KEYS,
  isCompanySecretEntityType,
  type CompanyRuleBatch,
  type CompanyRulesUpdateReport,
  type CompanySecretRule,
  type CompanySecretsCache,
  type CompanySecretsConfig,
  type CompanySecretsPackMeta,
  type WasmCompanyRule,
} from '../../shared/protocol/company-secrets';
import { normalizeCompanySecretsPackMeta } from '../../shared/company-secrets/pack-validation';
import { loadSettings } from '../../shared/persistence/storage';
import { createLogger } from '../../shared/logging';
import { requestCompanyRules } from './host-client';

const logger = createLogger('PG:background');

/** Alarm name owned by this module; the background's alarm listener matches it. */
export const SYNC_ALARM = 'company-secrets-sync';

/** The fields a tenant rule must carry; provenance is normalized on read. */
type CompanySecretRuleFields = Pick<
  CompanySecretRule,
  'pattern' | 'entityType' | 'replacementTemplate' | 'priority' | 'enabled'
>;

type CompanySecretRuleParse =
  { readonly fields: CompanySecretRuleFields } | { readonly problem: string };

/** Rules plus the pack identity they came from, when the source reported one. */
interface CompanyRuleSet {
  readonly rules: CompanySecretRule[];
  readonly meta: CompanySecretsPackMeta | null;
}

/** What one native-host read concluded. */
type NativeRead =
  | ({ readonly kind: 'ok' } & CompanyRuleSet)
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'rejected'; readonly code: string; readonly error: string }
  | { readonly kind: 'revoked'; readonly code: string; readonly error: string };

/**
 * Validate the fields the sync pipeline reads, returning them narrowed to
 * their declared types or a reason the entry was dropped. `id`, `source`,
 * `lastSynced` and `version` are metadata the pipeline never reads, so {@link
 * parseCompanySecretRules} normalizes them instead of gating the entry.
 */
function parseCompanySecretRuleFields(value: unknown): CompanySecretRuleParse {
  if (typeof value !== 'object' || value === null) return { problem: 'not an object' };
  const { pattern, entityType, replacementTemplate, priority, enabled } = value as Record<
    string,
    unknown
  >;
  if (typeof pattern !== 'string') return { problem: 'pattern is not a string' };
  if (!isCompanySecretEntityType(entityType)) {
    return { problem: `unsupported entity type: ${String(entityType)}` };
  }
  if (typeof replacementTemplate !== 'string') {
    return { problem: 'replacementTemplate is not a string' };
  }
  if (typeof priority !== 'number' || !Number.isFinite(priority)) {
    return { problem: 'priority is not a finite number' };
  }
  if (typeof enabled !== 'boolean') return { problem: 'enabled is not a boolean' };

  return { fields: { pattern, entityType, replacementTemplate, priority, enabled } };
}

/**
 * Read untrusted rule entries (native host or cache) into the typed shape the
 * rest of the pipeline trusts.
 *
 * Every dropped entry is reported with its origin and id rather than silently
 * filtered, so a malformed tenant rule is visible in the sync log. The result
 * is a complete `CompanySecretRule`: fields the pipeline does not read are
 * filled with neutral provenance values.
 */
function parseCompanySecretRules(
  values: readonly unknown[],
  origin: 'native' | 'cached',
): CompanySecretRule[] {
  const rules: CompanySecretRule[] = [];
  values.forEach((value, index) => {
    const raw = (typeof value === 'object' && value !== null ? value : {}) as Record<
      string,
      unknown
    >;
    const label = typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `#${index}`;
    const parsed = parseCompanySecretRuleFields(value);
    if ('problem' in parsed) {
      logger.warn(`Dropped ${origin} rule ${label}: ${parsed.problem}`);
      return;
    }

    rules.push({
      id: typeof raw.id === 'string' ? raw.id : '',
      ...parsed.fields,
      source: 'intune',
      lastSynced: typeof raw.lastSynced === 'number' ? raw.lastSynced : 0,
      version: typeof raw.version === 'number' ? raw.version : 0,
    });
  });
  return rules;
}

/**
 * Resolve the company-secrets sync configuration from the one place it is
 * stored: the extension settings record.
 *
 * The background's enable gate and the sync scheduler both resolve through
 * this function, so they can never disagree about whether detection is on or
 * how it behaves. Tenant rules arrive through the native messaging host —
 * Chrome's managed-policy path is deliberately not a config source.
 */
export async function resolveCompanySecretsConfig(): Promise<CompanySecretsConfig> {
  const settings = await loadSettings();
  return settings.companySecrets;
}

/**
 * Enterprise company-secret rule sync.
 *
 * Fetches tenant rules (native messaging host → local cache fallback),
 * converts them to WASM wire rules, and keeps the active rule set in memory.
 * The service worker owns delivery to the WASM pipeline: it pushes
 * `getActiveRuleBatch()` to the offscreen document whenever that document is
 * (re)created, so rules survive offscreen idle-unloads and nothing here needs
 * the offscreen to be running.
 *
 * Provenance rules:
 * - Only rules freshly read from the native host refresh the local cache
 *   (`lastSuccessfulSync`). Rules served from the cache never refresh the cache
 *   age, so a stale cache ages out instead of perpetuating itself.
 * - Regex authority: the JS `RegExp` pre-check is only a
 *   *hint* — JS and the Rust `regex` crate differ in dialect (lookarounds
 *   exist only in JS; Rust named groups use `(?P<name>)`; Rust supports
 *   POSIX character classes). Sync therefore SUBMITS every structurally
 *   valid rule to the WASM pipeline even when JS would reject it, and the
 *   pipeline's authoritative accept/reject report (via
 *   {@link CompanySecretsSync.applyRuntimeReport}) is what prunes the
 *   active rule set. A rule is "applied" only once Rust accepted it.
 *
 * Failures are reported through the module logger's `warn` level under the
 * `[PG:background]` tag: the sync runs headless behind native messaging, and
 * there is no settings surface that could show a status.
 */
export class CompanySecretsSync {
  private config: CompanySecretsConfig = { ...COMPANY_SECRET_DEFAULTS };
  private initialized = false;
  private activeRules: WasmCompanyRule[] = [];
  /** Mints a new token whenever `activeRules` is replaced. */
  private activeBatchToken = 0;

  async initialize(config?: CompanySecretsConfig): Promise<void> {
    if (this.initialized) return;

    this.config = config ?? (await resolveCompanySecretsConfig());
    if (!this.config.enabled) {
      logger.log('Disabled in settings');
      return;
    }

    await this.sync();
    this.schedulePeriodicSync();
    this.initialized = true;
    logger.log('Initialized');
  }

  /** Snapshot of the rules the WASM pipeline should be running, tagged with
   *  the token that identifies this exact set. */
  getActiveRuleBatch(): CompanyRuleBatch {
    return { token: this.activeBatchToken, rules: this.activeRules };
  }

  /** Replace the active set; every replacement mints a new batch token so an
   *  in-flight report for the previous set is recognisably stale. */
  private replaceActiveRules(rules: WasmCompanyRule[]): void {
    this.activeRules = rules;
    this.activeBatchToken += 1;
  }

  async sync(): Promise<void> {
    let source: 'intune' | 'cache' = 'intune';
    let pack: CompanySecretsPackMeta | null = null;

    // 1. Native messaging host (Win32 App path). A successful empty list means
    // the tenant has no rules; a rejection means the pack must not be trusted.
    const native = await this.readNativeRules();

    // A revoked pack or key is authoritative *and* hostile: clear the active
    // set and the cache rather than letting a previously trusted pack survive.
    if (native.kind === 'revoked') {
      logger.warn(`Native host revoked the pack (${native.code}): ${native.error}`);
      this.replaceActiveRules([]);
      await this.purgeCache();
      return;
    }

    let rules = native.kind === 'ok' ? native.rules : null;
    pack = native.kind === 'ok' ? native.meta : null;

    if (native.kind === 'rejected') {
      logger.warn(
        `Native host rejected the pack (${native.code}): ${native.error}; keeping last known good`,
      );
    }

    // 2. Local cache fallback — only when the host was unavailable and the
    // config allows it. Serving from the cache does not refresh
    // `lastSuccessfulSync` (see class doc).
    if (rules === null && this.config.fallbackToCache) {
      const cached = await this.readCacheRules();
      if (cached && cached.rules.length > 0) {
        rules = cached.rules;
        pack = cached.meta;
        source = 'cache';
      }
    }

    if (rules === null) {
      // A rejected pack with no usable cache keeps whatever is already active:
      // fail closed means "do not replace trusted rules with untrusted ones",
      // not "delete the last good set". A host that did not answer at all is
      // the ordinary first-run/outage state and clears an empty set.
      if (native.kind === 'rejected') return;
      this.replaceActiveRules([]);
      return;
    }

    if (rules.length === 0) {
      // Nothing configured anywhere; an empty tenant is a valid state, and
      // clearing the set is what removes rules a deleted policy left behind.
      this.replaceActiveRules([]);
      // Only an authoritative host answer may purge the cache. A host that
      // did not answer says nothing about the tenant, so destroying a cache
      // it could still serve later (e.g. after `fallbackToCache` is re-enabled)
      // would turn one transient outage into permanent rule loss.
      if (native.kind === 'ok') await this.purgeCache();
      return;
    }

    this.replaceActiveRules(this.toWasmRules(rules));

    if (source === 'intune') {
      await this.cacheRules(rules, pack);
    }
  }

  /**
   * Apply the WASM pipeline's authoritative accept/reject report for the batch
   * `pushCompanyRules()` sent earlier.
   *
   * The report is applied only when the batch token still matches the active
   * set — a concurrent re-sync mints a new token, so its report is stale and
   * has to wait for a fresh runtime report. Report indices name positions in
   * `batch.rules`, which are the same positions as the active set whenever the
   * token matches. The report must also be self-consistent
   * (`accepted + rejected.length === batch.rules.length`); anything else is a
   * bridge/protocol bug and is logged, not acted on.
   */
  applyRuntimeReport(batch: CompanyRuleBatch, report: CompanyRulesUpdateReport): void {
    if (typeof report?.error === 'string') {
      logger.warn('Runtime report carries an error; active rules kept as sent:', report.error);
      return;
    }
    const reportedTotal = report.accepted + report.rejected.length;
    if (reportedTotal !== batch.rules.length) {
      logger.warn(
        `Runtime report covers ${reportedTotal} of ${batch.rules.length} submitted rules — treating it as stale, no pruning`,
      );
      return;
    }
    if (batch.token !== this.activeBatchToken) {
      logger.warn(
        'Active rules no longer match the reported batch (likely re-synced) — report ignored',
      );
      return;
    }
    const rejectedIndices = new Set(report.rejected.map((rejected) => rejected.index));
    const pruned = this.activeRules.filter((_, index) => !rejectedIndices.has(index));
    if (pruned.length !== this.activeRules.length) {
      logger.warn(
        `Runtime pruned ${this.activeRules.length - pruned.length} rule(s) the Rust regex engine rejected`,
      );
      this.replaceActiveRules(pruned);
    }
  }

  /**
   * Native-host rules, or the reason the host could not supply them.
   * The distinction matters: a success response with `rules: []` is the
   * tenant saying "no rules" and must not fall through to the cache, while
   * a missing host is exactly what the cache fallback covers. A structured
   * pack rejection is neither: it keeps the last known good set.
   */
  private async readNativeRules(): Promise<NativeRead> {
    try {
      const response = await requestCompanyRules();
      if (response?.success && Array.isArray(response.rules)) {
        return {
          kind: 'ok',
          rules: parseCompanySecretRules(response.rules, 'native'),
          meta: normalizeCompanySecretsPackMeta(response.pack),
        };
      }
      const code = typeof response?.code === 'string' ? response.code : '';
      const error = typeof response?.error === 'string' ? response.error : '';
      if (code === 'PACK_REVOKED') return { kind: 'revoked', code, error };
      if (code.length > 0) return { kind: 'rejected', code, error };
      if (error.length > 0) logger.warn('Native host reported an error:', error);
      return { kind: 'unavailable' };
    } catch (e) {
      // An uninstalled host is the normal case outside managed deployments.
      logger.warn('Native messaging failed:', e);
      return { kind: 'unavailable' };
    }
  }

  /** Best-effort cache removal; a failure only leaves a stale fallback. */
  private async purgeCache(): Promise<void> {
    try {
      await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.CACHE);
    } catch (e) {
      logger.warn('Purging cache failed:', e);
    }
  }

  /**
   * Age-checked local cache. Returns null when there is no usable cache and
   * purges an expired one.
   *
   * The cache carries a SHA-256 fingerprint of the sync config it
   * was written under. A mismatch means the settings changed since that sync
   * (e.g. maxCacheAgeHours or fallbackToCache policy) — the cached rules no
   * longer describe the current behavior and are purged instead of served.
   */
  private async readCacheRules(): Promise<CompanyRuleSet | null> {
    try {
      const result = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE);
      const cache = result[COMPANY_SECRET_STORAGE_KEYS.CACHE] as
        Partial<CompanySecretsCache> | undefined;
      if (!cache?.rules?.length) return null;

      const lastSuccessfulSync =
        typeof cache.lastSuccessfulSync === 'number' ? cache.lastSuccessfulSync : 0;
      const ageHours = (Date.now() - lastSuccessfulSync) / 3_600_000;
      if (ageHours > this.config.maxCacheAgeHours) {
        logger.log('Cache expired, purging');
        await this.purgeCache();
        return null;
      }

      const storedConfigVersion =
        typeof cache.configVersion === 'string' ? cache.configVersion : '';
      const meta = normalizeCompanySecretsPackMeta(cache.pack);
      const currentConfigVersion = await this.hashConfig(this.config, meta);
      if (storedConfigVersion !== currentConfigVersion) {
        logger.warn(
          'Cache config version mismatch (settings changed since the cached sync), purging',
        );
        await this.purgeCache();
        return null;
      }

      return Array.isArray(cache.rules)
        ? {
            rules: parseCompanySecretRules(cache.rules, 'cached'),
            meta,
          }
        : null;
    } catch (e) {
      logger.warn('Cache read failed:', e);
      return null;
    }
  }

  /**
   * Convert tenant rules to WASM wire rules. Skipped rules (disabled, empty
   * pattern, over-length) are logged with the reason so an operator can see
   * exactly what was dropped. Malformed entries never reach here — the
   * boundary parser has already reported them.
   *
   * Dialect note: patterns the JS RegExp rejects are still
   * submitted — the Rust `regex` crate is the authority on what the
   * pipeline can run, and its dialect differs from JS (see the divergence
   * table in tests/background/company-secrets-sync.test.ts). Rules that
   * neither engine accepts are pruned by the runtime report instead, so no
   * broken pattern ever reaches the active set.
   */
  private toWasmRules(rules: CompanySecretRule[]): WasmCompanyRule[] {
    const wasmRules: WasmCompanyRule[] = [];
    for (const rule of rules) {
      const ruleId = typeof rule.id === 'string' ? rule.id : '<no id>';
      if (!rule.enabled) {
        logger.warn(`Skipped rule ${ruleId}: disabled`);
        continue;
      }
      if (rule.pattern.length === 0) {
        logger.warn(`Skipped rule ${ruleId}: empty pattern`);
        continue;
      }
      if (rule.pattern.length > COMPANY_SECRET_MAX_PATTERN_LENGTH) {
        logger.warn(
          `Skipped rule ${ruleId}: pattern exceeds ${COMPANY_SECRET_MAX_PATTERN_LENGTH} chars`,
        );
        continue;
      }
      // Fast-path hint only: a JS RegExp failure influences nothing
      // — the rule ships and the Rust report decides. Logged for operators
      // staring at a pattern that looks broken in their tooling.
      if (!this.isValidRegex(rule.pattern)) {
        logger.warn(
          `JS-side hint: ${ruleId} is not a valid JS RegExp — submitted for Rust-side validation anyway`,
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

  /**
   * Persist freshly synced tenant rules. Best effort: a failed write only
   * costs the offline fallback, never the rules just applied, so it must not
   * abort the sync that is already holding them.
   */
  private async cacheRules(
    rules: CompanySecretRule[],
    pack: CompanySecretsPackMeta | null,
  ): Promise<void> {
    try {
      const cache: CompanySecretsCache = {
        rules,
        lastSuccessfulSync: Date.now(),
        configVersion: await this.hashConfig(this.config, pack),
        pack,
      };
      await chrome.storage.local.set({ [COMPANY_SECRET_STORAGE_KEYS.CACHE]: cache });
    } catch (e) {
      logger.warn('Caching synced rules failed:', e);
    }
  }

  private schedulePeriodicSync(): void {
    chrome.alarms.create(SYNC_ALARM, {
      periodInMinutes: this.config.syncIntervalMinutes,
    });
  }

  /**
   * Deterministic SHA-256 fingerprint of the sync configuration and the pack
   * it describes, replacing the additive `charCodeAt` checksum which collided
   * freely and could not prove a cache was written under the same settings.
   * WebCrypto keeps it dependency-free; the digest is hex-encoded so it
   * survives as a plain storage string.
   */
  private async hashConfig(
    config: CompanySecretsConfig,
    pack: CompanySecretsPackMeta | null,
  ): Promise<string> {
    const identity = pack
      ? { packId: pack.packId, packVersion: pack.packVersion, schemaVersion: pack.schemaVersion }
      : null;
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(JSON.stringify({ config, pack: identity })),
    );
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }
}
