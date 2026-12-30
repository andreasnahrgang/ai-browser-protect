import {
  COMPANY_SECRET_STORAGE_KEYS,
  COMPANY_SECRETS_SYNC_LOG_KEY,
  filterRulesByBaseline,
  isVersionAtLeast,
  type CompanySecretRule,
  type CompanySecretsConfig,
  type CompanySecretsPackStatus,
  type CompanySecretsSeverityCounts,
  type CompanySecretsSignatureState,
  type CompanySecretsSyncResult,
} from '../shared/company-secrets';
import { appendConfiguredAuditEvent } from '../shared/audit/background';
import { CompanyRuleBundleError, validateCompanyRuleBundle } from '../shared/company-rule-bundle';
import { COMPANY_RULE_SCHEMA_VERSION, normalizeCompanyRuleBundle } from '../shared/company-rule-schema';

import { sendNativeMessage } from '../shared/native-messaging';
import { isEnterpriseBuild } from '../shared/build-flags';

/** Chrome alarm name for the periodic rule sync. */
export const COMPANY_SECRETS_SYNC_ALARM = 'company-secrets-sync';

const DEFAULT_CONFIG: CompanySecretsConfig = {
  enabled: true,
  syncIntervalMinutes: 60,
  fallbackToCache: true,
  maxCacheAgeHours: 168,
  baseline: 'core10',
  enforceSeverity: 'high',
};

/** What the host reports about the pack it served, minus the rules. */
interface HostPackMeta {
  packId: string;
  packVersion: string;
  publisher: string;
  tenantId?: string;
  signatureState: CompanySecretsSignatureState;
  minExtensionVersion?: string;
}

export { COMPANY_SECRETS_SYNC_LOG_KEY };

/** What `fetchRules` returns: the rules, where they came from, and the pack. */
interface FetchedRules {
  rules: CompanySecretRule[];
  source: 'intune' | 'https';
  pack?: HostPackMeta;
}

/** The pack fields the host adds to a successful GET_RULES reply. */
function packMetaFromResponse(response: Record<string, unknown> | null | undefined): HostPackMeta | undefined {
  if (!response) return undefined;
  const packId = typeof response.packId === 'string' ? response.packId : '';
  if (!packId) return undefined;
  return {
    packId,
    packVersion: typeof response.packVersion === 'string' ? response.packVersion : '',
    publisher: typeof response.packPublisher === 'string' ? response.packPublisher : '',
    ...(typeof response.packTenantId === 'string' && response.packTenantId
      ? { tenantId: response.packTenantId }
      : {}),
    signatureState: (typeof response.packSignatureState === 'string'
      ? response.packSignatureState
      : 'unknown') as CompanySecretsSignatureState,
    ...(typeof response.packMinExtensionVersion === 'string' && response.packMinExtensionVersion
      ? { minExtensionVersion: response.packMinExtensionVersion }
      : {}),
  };
}

/** Enterprise builds accept host rules only when the host verified a signature. */
function assertSignedHostRules(response: Record<string, unknown>): void {
  if (!isEnterpriseBuild()) return;
  if (response.signatureRequired === true && response.signatureValid === true) return;
  throw new Error('PACK_SIGNATURE_INVALID: host returned unsigned or unverified company rules');
}

/**
 * Enterprise builds purge caches written without the verified-source marker.
 * Legacy caches predate the marker and may contain unsigned rules.
 */
async function purgeUntrustedEnterpriseCache(cache: unknown): Promise<boolean> {
  if (!isEnterpriseBuild() || cache == null) return false;
  if ((cache as { enterpriseVerified?: unknown }).enterpriseVerified === true) return false;
  await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.CACHE);
  console.warn('[CompanySecrets] Purged unsigned or legacy cache in Enterprise build');
  return true;
}

/** Pull the stable failure code out of a host error message. */
export function rejectionCodeFromError(error: unknown): string | undefined {
  const message = error instanceof Error ? error.message : String(error);
  const match = /^(PACK_[A-Z_]+):/.exec(message);
  return match ? match[1] : undefined;
}

/** The extension version, or an empty string outside an extension context. */
function extensionVersion(): string {
  try {
    return chrome.runtime.getManifest().version;
  } catch {
    return '';
  }
}

/** Count the enabled rules per severity. Rules without a severity are ignored. */
function countSeverity(rules: CompanySecretRule[]): CompanySecretsSeverityCounts {
  const counts: CompanySecretsSeverityCounts = { high: 0, medium: 0, low: 0 };
  for (const rule of rules) {
    if (rule.enabled && rule.severity) counts[rule.severity] += 1;
  }
  return counts;
}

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
  if (await purgeUntrustedEnterpriseCache(cache)) {
    throw new Error('No verified cached rules available for rollback');
  }
  if (!cache?.rules?.length) throw new Error('No cached rules available for rollback');
  let cachedRules;
  try {
    cachedRules = normalizeCompanyRuleBundle({
      schemaVersion: cache.schemaVersion,
      rules: cache.rules,
    }).rules;
  } catch (error) {
    // Keep the corrupt cache for forensics; never delete it silently.
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Cached rules are invalid and cannot be rolled back: ${message}`);
  }
  const config = await loadCompanySecretsConfig();
  const result = await applyCompanyRules(filterRulesByBaseline(cachedRules, config.baseline));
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
    if (await purgeUntrustedEnterpriseCache(cache)) return 0;
    if (!cache?.rules?.length) return 0;

    const cachedRules = normalizeCompanyRuleBundle({
      schemaVersion: cache.schemaVersion,
      rules: cache.rules,
    }).rules;
    const ageHours = (Date.now() - cache.lastSuccessfulSync) / 3_600_000;
    if (ageHours > config.maxCacheAgeHours) {
      // eslint-disable-next-line no-console -- reviewed metadata-only debug log
      console.log('[CompanySecrets] Cached rules expired, not reapplying');
      await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.CACHE);
      return 0;
    }

    const { applied, skipped } = await applyCompanyRules(
      filterRulesByBaseline(cachedRules, config.baseline),
    );
    if (applied > 0) {
      // eslint-disable-next-line no-console -- reviewed metadata-only debug log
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

    if (isEnterpriseBuild()) {
      const stored = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE);
      await purgeUntrustedEnterpriseCache(stored[COMPANY_SECRET_STORAGE_KEYS.CACHE]);
    }

    this.config = await loadCompanySecretsConfig();
    if (!this.config.enabled) {
      // eslint-disable-next-line no-console -- reviewed metadata-only debug log
      console.log('[CompanySecrets] Disabled via policy');
      return;
    }

    await this.sync();
    this.schedulePeriodicSync();
    this.initialized = true;
    // eslint-disable-next-line no-console -- reviewed metadata-only debug log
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
    let packStatus: CompanySecretsPackStatus | null = null;

    try {
      const fetched = await this.fetchRules();
      if (!fetched) {
        if (this.config.fallbackToCache) {
          const cached = await this.applyCacheFallback(errors);
          if (cached) {
            rulesApplied = cached.applied;
            rulesSkipped = cached.skipped;
            source = 'cache';
            // eslint-disable-next-line no-console -- reviewed metadata-only debug log
            console.log(`[CompanySecrets] Applied ${rulesApplied} cached rules`);
          }
        }
      } else if (fetched.pack && !this.packVersionSupported(fetched.pack)) {
        // Fail closed: a pack that asks for a newer extension is not
        // half-applied. Keeping the previous rules would be worse than
        // running none of them, because the operator would not know.
        await applyCompanyRules([]);
        packStatus = this.statusFromPack(fetched.pack, 0, fetched.rules.length, {
          rejectionCode: 'PACK_UNSUPPORTED',
          rejectionReason: `The pack needs extension ${fetched.pack.minExtensionVersion}, this build is ${extensionVersion()}.`,
          versionUnsupported: true,
        });
        errors.push(packStatus.rejectionReason ?? 'PACK_UNSUPPORTED');
        source = fetched.source;
        console.warn('[CompanySecrets] Pack requires a newer extension:', fetched.pack.minExtensionVersion);
      } else if (fetched.rules.length === 0) {
        await applyCompanyRules([]);
        // An empty sync must not destroy the rollback target. Keep the last
        // known good bundle; it keeps its timestamp and expires on the normal
        // cache schedule.
        const cached = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE);
        const existingCache = cached[COMPANY_SECRET_STORAGE_KEYS.CACHE];
        if (
          (await purgeUntrustedEnterpriseCache(existingCache)) ||
          !existingCache?.rules?.length
        ) {
          await this.cacheRules([]);
        }
        packStatus = fetched.pack ? this.statusFromPack(fetched.pack, 0, 0) : null;
        // eslint-disable-next-line no-console -- reviewed metadata-only debug log
        console.log('[CompanySecrets] Sync returned no rules; cleared the matcher');
      } else {
        const effectiveRules = filterRulesByBaseline(fetched.rules, this.config.baseline);
        const result = await applyCompanyRules(effectiveRules);
        rulesApplied = result.applied;
        rulesSkipped = result.skipped;
        appliedRuleIds = result.appliedRuleIds;
        rejectedRuleIds = result.rejectedRuleIds;
        source = fetched.source;
        // Keep the cache unfiltered so a baseline change can re-apply from it.
        await this.cacheRules(fetched.rules);
        packStatus = fetched.pack
          ? this.statusFromPack(
              fetched.pack,
              result.applied,
              fetched.rules.length,
              undefined,
              countSeverity(effectiveRules),
            )
          : null;
        // eslint-disable-next-line no-console -- reviewed metadata-only debug log
        console.log(`[CompanySecrets] Sync applied ${rulesApplied} rules, skipped ${rulesSkipped}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(message);
      console.warn('[CompanySecrets] Sync failed:', message);

      const rejectionCode = rejectionCodeFromError(error);
      if (rejectionCode) {
        packStatus = {
          packId: '',
          packVersion: '',
          publisher: '',
          signatureState: 'unknown',
          ruleCount: 0,
          enabledCount: 0,
          versionUnsupported: false,
          rejectionCode,
          rejectionReason: message,
          receivedAt: Date.now(),
        };
      }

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
          // eslint-disable-next-line no-console -- reviewed metadata-only debug log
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

    await this.writePackStatus(packStatus);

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
      // Pack lifecycle for the SIEM trail: counts, duration, and the
      // lowercased PACK_ code only. The pack's identity lives in the
      // content-free pack status record; the audit schema has no field for
      // it, and widening the canonical event would break the hash chain on
      // already-stored events.
      if (packStatus && !packStatus.rejectionCode && packStatus.packId) {
        await appendConfiguredAuditEvent({
          type: 'pack.applied',
          source: 'nmh',
          recordCount: rulesApplied,
          durationMs: Date.now() - startTime,
        });
      }
      if (packStatus?.rejectionCode) {
        await appendConfiguredAuditEvent({
          type: 'pack.rejected',
          severity: 'warning',
          source: 'nmh',
          reasonCode: packStatus.rejectionCode.toLowerCase(),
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
    // eslint-disable-next-line no-console -- reviewed metadata-only debug log
    console.log('[CompanySecrets] Cleared company rules');
  }

  /**
   * True when this build can run the pack.
   *
   * A pack without a declared minimum is accepted. A pack that asks for more
   * than this build is refused, which is the fail-closed answer for a rule set
   * the matching engine does not understand.
   */
  private packVersionSupported(pack: HostPackMeta): boolean {
    if (!pack.minExtensionVersion) return true;
    return isVersionAtLeast(extensionVersion(), pack.minExtensionVersion);
  }

  /** Build the content-free status record from a served pack. */
  private statusFromPack(
    pack: HostPackMeta,
    enabledCount: number,
    ruleCount: number,
    extra: Pick<
      CompanySecretsPackStatus,
      'rejectionCode' | 'rejectionReason' | 'versionUnsupported'
    > = { versionUnsupported: false },
    severityCounts?: CompanySecretsSeverityCounts,
  ): CompanySecretsPackStatus {
    return {
      packId: pack.packId,
      packVersion: pack.packVersion,
      publisher: pack.publisher,
      ...(pack.tenantId ? { tenantId: pack.tenantId } : {}),
      signatureState: pack.signatureState,
      ruleCount,
      enabledCount,
      ...(severityCounts ? { severityCounts } : {}),
      ...(pack.minExtensionVersion ? { minExtensionVersion: pack.minExtensionVersion } : {}),
      ...extra,
      receivedAt: Date.now(),
    };
  }

  /**
   * Persist what the popup and the options page read.
   *
   * No pack means no record: the surfaces then say "no company pack" instead
   * of showing a stale one.
   */
  private async writePackStatus(status: CompanySecretsPackStatus | null): Promise<void> {
    try {
      if (status) {
        await chrome.storage.local.set({ [COMPANY_SECRET_STORAGE_KEYS.STATUS]: status });
      } else {
        await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.STATUS);
      }
    } catch (error) {
      // A status write must never break rule sync.
      console.warn('[CompanySecrets] Pack status could not be stored:', error);
    }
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

  private async fetchRules(): Promise<FetchedRules | null> {
    // Developer-mode bundle from the options page. It is local and unsigned,
    // so it deliberately wins over managed policy for a test profile. The
    // enterprise build has no unsigned local override path.
    if (!isEnterpriseBuild()) {
      const devStored = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.DEV_RULES);
      const devBundle = devStored[COMPANY_SECRET_STORAGE_KEYS.DEV_RULES];
      const devRules = devBundle?.rules;
      if (Array.isArray(devRules) && devRules.length > 0) {
        return {
          source: 'intune',
          rules: normalizeCompanyRuleBundle({
            schemaVersion: devBundle?.schemaVersion,
            rules: devRules,
          }).rules,
        };
      }
    }

    // Chrome managed storage is the trusted admin policy channel; its inline
    // rules are administrator-authored config, not unsigned network data.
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
        const result = await sendNativeMessage({
          type: 'FETCH_RULES',
          url: this.config.rulesUrl,
          signatureUrl: this.config.rulesSignatureUrl,
        });
        if (result.kind !== 'ok') {
          throw new Error(result.kind === 'error' ? result.error : 'native messaging is unavailable');
        }
        const response = result.response;
        if (response.success && Array.isArray(response.rules)) {
          assertSignedHostRules(response);
          return {
            source: 'https',
            rules: normalizeCompanyRuleBundle({
              schemaVersion: response.schemaVersion,
              rules: response.rules,
            }).rules,
            pack: packMetaFromResponse(response),
          };
        }
        if (response && response.success === false) {
          throw new Error(response.error ?? 'Native messaging host rejected the remote rules.');
        }
      } catch (error) {
        console.warn('[CompanySecrets] HTTPS rule fetch failed:', error);
        if (rejectionCodeFromError(error)) throw error;
      }
    }

    try {
      const result = await sendNativeMessage({ type: 'GET_RULES' });
      if (result.kind !== 'ok') {
        throw new Error(result.kind === 'error' ? result.error : 'native messaging is unavailable');
      }
      const response = result.response;
      if (response.success && Array.isArray(response.rules)) {
        assertSignedHostRules(response);
        return {
          source: 'intune',
          rules: normalizeCompanyRuleBundle({
            schemaVersion: response.schemaVersion,
            rules: response.rules,
          }).rules,
          pack: packMetaFromResponse(response),
        };
      }
      if (response && response.success === false) {
        throw new Error(response.error ?? 'Native messaging host returned an error.');
      }
    } catch (error) {
      console.warn('[CompanySecrets] Native messaging failed:', error);
      // A pack that did not verify is the one failure the operator must see.
      // Fall back to the cache, but keep the reason.
      if (rejectionCodeFromError(error)) throw error;
    }

    return null;
  }

  private async applyCachedRules(): Promise<{ applied: number; skipped: number }> {
    const stored = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE);
    const cache = stored[COMPANY_SECRET_STORAGE_KEYS.CACHE];
    if (await purgeUntrustedEnterpriseCache(cache)) {
      throw new Error('No cached rules available');
    }
    if (!cache?.rules?.length) {
      throw new Error('No cached rules available');
    }

    const cachedRules = normalizeCompanyRuleBundle({
      schemaVersion: cache.schemaVersion,
      rules: cache.rules,
    }).rules;
    const ageHours = (Date.now() - cache.lastSuccessfulSync) / 3_600_000;
    if (ageHours > this.config.maxCacheAgeHours) {
      // eslint-disable-next-line no-console -- reviewed metadata-only debug log
      console.log('[CompanySecrets] Cache expired, purging');
      await chrome.storage.local.remove(COMPANY_SECRET_STORAGE_KEYS.CACHE);
      throw new Error('Cache expired');
    }

    return applyCompanyRules(filterRulesByBaseline(cachedRules, this.config.baseline));
  }

  private async cacheRules(rules: CompanySecretRule[]): Promise<void> {
    const cache = {
      schemaVersion: COMPANY_RULE_SCHEMA_VERSION,
      rules,
      lastSuccessfulSync: Date.now(),
      configVersion: this.hashConfig(this.config),
      ...(isEnterpriseBuild() ? { enterpriseVerified: true } : {}),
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
