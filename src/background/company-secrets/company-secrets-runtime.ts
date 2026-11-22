import {
  CompanySecretsSync,
  resolveCompanySecretsConfig,
  SYNC_ALARM,
} from './company-secrets-sync';
import { resetCompanySecretsStatus } from './company-secrets-status';
import {
  areCompanyRulesResolved,
  markCompanyRulesDirty,
  pushCompanyRulesIfDirty,
  resetCompanyRules,
  resolveCompanyRulesSource,
} from './company-secrets-rules';
import type { CompanySecretsRuleSummary } from '../../shared/protocol/company-secrets';
import { createLogger } from '../../shared/logging';

const logger = createLogger('PG:background');

let companySecretsSync: CompanySecretsSync | null = null;
let companySecretsInitialization: { generation: number; work: Promise<void> } | null = null;
/**
 * Bumped whenever tenant rules are invalidated. A run that started under an
 * older generation is resolving configuration that predates the reset, so it
 * must not publish its sync or rules over the newer run.
 */
let initializationGeneration = 0;

/** Caps how long a caller waits for tenant rules before proceeding without them. */
export const COMPANY_SECRETS_INIT_LIMIT_MS = 5_000;

/** The active rules as summaries, for the options page's read-only list. */
export function getCompanySecretsRuleSummaries(): CompanySecretsRuleSummary[] {
  return companySecretsSync?.getActiveRuleSummaries() ?? [];
}

/** Invalidate the resolved rules and any initialization still in flight. */
function resetCompanySecretsResolution(): void {
  resetCompanyRules();
  initializationGeneration += 1;
}

export async function initializeCompanySecrets(): Promise<void> {
  // The rules module owns whether this worker has resolved tenant rules
  // (including the disabled case), so the resolution is not mirrored here.
  if (areCompanyRulesResolved()) return;
  const generation = initializationGeneration;
  if (companySecretsInitialization?.generation === generation) {
    return companySecretsInitialization.work;
  }

  const work = (async () => {
    try {
      // Resolve the config once and hand it to the sync: the enable gate and
      // the sync scheduler then act on exactly the same settings record.
      const config = await resolveCompanySecretsConfig();
      // A reset while the read was in flight supersedes this run; its config
      // predates the change that triggered the reset.
      if (generation !== initializationGeneration) return;
      if (!config.enabled) {
        // Resolved with no rules: declaring the source lets a running
        // offscreen pipeline clear itself, and later detections skip the
        // settings read. The status goes too; a disabled feature has no
        // Company Secrets state to show.
        resetCompanySecretsStatus();
        resolveCompanyRulesSource(null);
        return;
      }
      // Deliberately no ensureDetectionDocument() here: creating the NER offscreen
      // eagerly would load the whole WASM/NER runtime at browser startup
      // even when nothing is pasted. Rules are pushed by the next operation
      // (via the dirty flag) before its detection runs.
      const sync = new CompanySecretsSync();
      await sync.initialize(config);
      // The sync may have outlived another reset; publishing it now would
      // overwrite the rules the newer run resolved.
      if (generation !== initializationGeneration) return;
      companySecretsSync = sync;
      resolveCompanyRulesSource(sync);
    } catch (e) {
      logger.warn('Company secrets initialization failed:', e);
    }
  })();

  companySecretsInitialization = { generation, work };
  try {
    await work;
  } finally {
    if (companySecretsInitialization?.work === work) companySecretsInitialization = null;
  }
}

/**
 * Whether the caller may detect with tenant rules in hand. A miss keeps the
 * cause: the deadline expired, or initialization finished without resolving
 * rules (the sync failed, or a reset superseded that run).
 */
export type CompanySecretsReadiness =
  { settled: true } | { settled: false; reason: 'timeout' | 'failed' };

/**
 * Wait for tenant rules at most `timeoutMs`. The sync's native-messaging call
 * has no timeout of its own, so a wedged host would otherwise hang the caller
 * forever. Returns an unsettled outcome when the deadline expires or
 * initialization finished without resolving rules; the initialization that is
 * still running marks the rule set dirty when it lands, so the next operation
 * pushes whatever it resolves to.
 */
export async function initializeCompanySecretsWithin(
  timeoutMs = COMPANY_SECRETS_INIT_LIMIT_MS,
): Promise<CompanySecretsReadiness> {
  if (areCompanyRulesResolved()) return { settled: true };

  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const settled = await Promise.race([
      initializeCompanySecrets().then(() => areCompanyRulesResolved()),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          resolve(false);
        }, timeoutMs);
      }),
    ]);
    return settled
      ? { settled: true }
      : { settled: false, reason: timedOut ? 'timeout' : 'failed' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Re-read tenant configuration after a settings change.
 *
 * The rule set and sync alarm are otherwise captured once per worker lifetime.
 * Clearing the resolution makes the next push wait for the new configuration;
 * an enabled configuration schedules a fresh alarm during initialization, and
 * a disabled one has the alarm left by the previous configuration removed.
 */
export async function reinitializeCompanySecrets(): Promise<void> {
  resetCompanySecretsResolution();
  companySecretsSync = null;
  await initializeCompanySecrets();
  // Read the intent separately: initialization also bails out on failure, and
  // a failed resolution should keep the previous alarm as a retry trigger.
  const config = await resolveCompanySecretsConfig();
  if (!config.enabled) {
    await chrome.alarms.clear(SYNC_ALARM);
  }
}

/**
 * The service worker may have been killed and re-awoken by the alarm that
 * calls this, in which case nothing is resolved and the sync must be
 * re-initialized before running.
 */
export async function syncCompanySecretsOnAlarm(): Promise<void> {
  if (!companySecretsSync) {
    // Re-resolve on the alarm even when an earlier resolution found the
    // feature disabled: the tenant may have enabled it since.
    resetCompanySecretsResolution();
    await initializeCompanySecrets();
  }
  try {
    await companySecretsSync?.sync();
  } finally {
    // The sync may have replaced the active set: apply it immediately when the
    // offscreen document is running, otherwise the dirty flag defers the push
    // to the next operation. The push runs even if the sync rejects: whatever
    // active rule set survived is the one the pipeline should be using.
    markCompanyRulesDirty();
    await pushCompanyRulesIfDirty();
  }
}
