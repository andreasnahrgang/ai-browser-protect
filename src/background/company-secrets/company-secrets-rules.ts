import type {
  CompanyRuleBatch,
  CompanyRulesUpdateReport,
} from '../../shared/protocol/company-secrets';
import {
  isBackgroundOperationError,
  sendMessageTyped,
} from '../../shared/protocol/runtime-transport';
import type { UpdateCompanyRulesRequest } from '../../shared/protocol/message-types';
import { createLogger } from '../../shared/logging';

const logger = createLogger('PG:background');

/**
 * Owns the tenant rule set the offscreen WASM pipeline should be running:
 * which source (if any) tenant configuration resolved to, whether the open
 * pipeline is behind that set, and the coalesced push that catches it up.
 * The offscreen lifecycle asks before each operation; the company-secrets
 * runtime resolves the source and marks a finished sync dirty.
 */

/** The parts of the company-secret sync a rule push needs. */
export interface CompanyRulesSource {
  /** Snapshot of the rule set the pipeline should run, with its batch token. */
  getActiveRuleBatch(): CompanyRuleBatch;
  applyRuntimeReport(batch: CompanyRuleBatch, report: CompanyRulesUpdateReport): void;
}

/**
 * Whether the tenant configuration has been resolved for this worker lifetime.
 * "Resolved with no source" is deliberately distinct from "unresolved": the
 * first must push the empty set to clear a stale pipeline, while the second
 * must push nothing so the next operation retries with real rules.
 */
type CompanyRulesResolution =
  { state: 'unresolved' } | { state: 'resolved'; source: CompanyRulesSource | null };

let resolution: CompanyRulesResolution = { state: 'unresolved' };
/**
 * True while the open pipeline still needs the current rules pushed: on
 * service-worker start, after the document is (re)created following an idle
 * unload, after tenant rules are resolved mid-life, or after a sync that ran
 * while the document was closed.
 */
let rulesDirty = true;
/**
 * Bumped by every transition that invalidates an in-flight push. A push clears
 * `rulesDirty` only when it still holds the version it started with; a change
 * that landed mid-flight has to be pushed by the follow-up.
 */
let rulesVersion = 0;
/**
 * The push concurrent operations join. Parallel detections must not send the
 * same batch twice; they all wait for the batch they need.
 */
let pushInFlight: Promise<void> | null = null;

/** Record the tenant configuration resolved for this worker lifetime. */
export function resolveCompanyRulesSource(source: CompanyRulesSource | null): void {
  resolution = { state: 'resolved', source };
  rulesDirty = true;
  rulesVersion += 1;
}

/** Forget the resolution so the next push waits for a fresh one. */
export function resetCompanyRules(): void {
  resolution = { state: 'unresolved' };
  // "Unresolved" must imply "dirty": whatever the pipeline currently holds
  // belongs to the previous resolution, so the next operation has to retry
  // the push once a fresh resolution lands, however the reset was reached.
  rulesDirty = true;
  rulesVersion += 1;
}

export function areCompanyRulesResolved(): boolean {
  return resolution.state === 'resolved';
}

/**
 * Mark the open pipeline as out of date: it was just created empty, or a sync
 * replaced the active set. The next operation pushes before it runs.
 */
export function markCompanyRulesDirty(): void {
  rulesDirty = true;
  rulesVersion += 1;
}

/**
 * Push the current rule set when the open pipeline is behind it. Best effort:
 * when the offscreen document is not running the send fails and the flag stays
 * set, so the next detection or warm-up retries. This never creates the
 * offscreen document by itself.
 *
 * A transition that lands while a push is in flight bumps the version, so this
 * loops and sends the superseding set instead of resolving on the stale batch.
 */
export async function pushCompanyRulesIfDirty(): Promise<void> {
  while (rulesDirty) {
    const version = rulesVersion;
    pushInFlight ??= pushCompanyRules(version).finally(() => {
      pushInFlight = null;
    });
    await pushInFlight;
    // No transition arrived mid-flight: either the send cleared the flag or it
    // failed while unresolved, in which case the next operation retries.
    if (rulesVersion === version) return;
  }
}

/**
 * An empty set is still pushed once tenant configuration has been resolved:
 * the Rust pipeline treats it as "clear all rules", which is how a tenant that
 * disabled or deleted its rules takes effect while the offscreen document
 * stays alive. Skipping that push would leave the previous rule set active in
 * the WASM pipeline. Before resolution, the push is skipped and the dirty flag
 * stays set so the next operation retries with the real configuration.
 */
async function pushCompanyRules(version: number): Promise<void> {
  // Tenant configuration has not been resolved in this worker yet. Returning
  // without clearing the dirty flag lets the next operation retry once
  // initialization has run; pushing `[]` here would make the cold-start
  // pipeline forget the rules forever.
  if (resolution.state !== 'resolved') return;

  const { source } = resolution;
  const batch = source?.getActiveRuleBatch() ?? null;
  try {
    const request: UpdateCompanyRulesRequest = {
      type: 'UPDATE_COMPANY_RULES',
      // The batch is readonly by design; the message carries a fresh copy.
      payload: { rules: batch ? [...batch.rules] : [] },
    };
    const response = await sendMessageTyped(request);
    if (isBackgroundOperationError(response)) {
      logger.warn('Company rules update failed:', response.error);
      return; // keep dirty so the next operation retries
    }
    if (response.payload.rejected.length > 0) {
      logger.warn(
        'Company rules partially applied:',
        response.payload.accepted,
        'accepted,',
        response.payload.rejected.length,
        'rejected:',
        response.payload.rejected.map((r) => `${r.reason} @#${r.index}`).join('; '),
      );
    }
    // The Rust pipeline is the regex authority. Its report is
    // what prunes JS-side activeRules (a JS RegExp failure is only a hint —
    // the dialects diverge in both directions). The batch token tells the sink
    // whether this report still describes the active set.
    if (batch) source?.applyRuntimeReport(batch, response.payload);
    // A sync or re-resolution may have replaced the batch while this send was
    // in flight; only this exact version may declare the pipeline current.
    if (rulesVersion === version) rulesDirty = false;
  } catch (err) {
    logger.warn('Failed to push company rules:', err);
  }
}
