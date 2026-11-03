import { type SystemSignalsResponse } from '../shared/protocol/message-types';

import { isBackgroundOperationError, sendMessageTyped } from '../shared/protocol/runtime-transport';
import type { StatusRead } from '../shared/protocol/status-read';
import { errorMessage } from '../shared/protocol/error-message';
import { shouldAutoWarmLocalAi } from '../shared/local-ai/warmup-gate';
import { loadSettings, saveSettings } from '../shared/persistence/storage';
import {
  buildSystemCheckResult,
  loadSystemCheckResult,
  markCriticalModalDismissed,
  recordLocalAiEnabled,
  recordLowMemoryAutoDisable,
  recordLowMemoryOverride,
  recordRecommendationDeclined,
  recordUserLocalAiOff,
  saveSystemCheckResult,
} from '../shared/persistence/system-check-storage';
import type { SystemCheckResult } from '../shared/protocol/system-check';
import {
  SYSTEM_CHECK_DOCUMENT,
  withExclusiveOffscreen,
} from './offscreen-documents/offscreen-lifecycle';
import {
  ensureSupportedPageVisibilityLoaded,
  hasRecentForegroundSupportedPageVisibility,
} from './supported-page-activity';
import { disableLocalAi, isLocalAiWarmupInFlight, startLocalAiWarmup } from './local-ai-runtime';
import { createLogger } from '../shared/logging';

const logger = createLogger('PG:background');

/**
 * The system-compatibility check: passive signal collection through the
 * ephemeral system-check document, reconciliation with stored settings, the
 * critical-memory recommendation, and the transitions the popup and options
 * page request. The Local AI runtime it gates — warm-up, load bookkeeping and
 * the off-transition — lives in `local-ai-runtime.ts`; `offscreen-documents/`
 * owns only the single offscreen document's lifecycle.
 */

/** The rebuilt status plus whether the caller must confirm the recommendation. */
export interface SystemCheckRerun {
  status: SystemCheckResult;
  pendingCriticalRecommendation: boolean;
}

const MISSING_SYSTEM_CHECK = 'No stored system check result';

/**
 * Resolve an action's work to its declared outcome. Every exported action in
 * this module promises a StatusRead and must never reject, so callers branch
 * on `.ok` instead of wrapping each call in a try/catch.
 */
async function asStatusRead<T>(work: () => Promise<T>): Promise<StatusRead<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * The honest-null convention: a mutator returns null when there is no stored
 * record to change, which is a failure of the requested transition — never a
 * success carrying the status the caller already had.
 */
async function asStoredRecordOutcome(
  work: () => Promise<SystemCheckResult | null>,
): Promise<StatusRead<SystemCheckResult>> {
  try {
    const value = await work();
    return value === null ? { ok: false, error: MISSING_SYSTEM_CHECK } : { ok: true, value };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Auto-apply the low-memory recommendation during a fresh collection. */
async function autoDisableLocalAiOnCriticalMemory(
  result: SystemCheckResult,
): Promise<SystemCheckResult | null> {
  if (result.recommendation !== 'auto-disable-local-ai' || result.lowMemoryOverride) {
    return result;
  }

  const settings = await loadSettings();
  if (settings.nerProvider === 'transformers') {
    return disableLocalAi(recordLowMemoryAutoDisable);
  }

  if (settings.nerProvider === 'off' && result.localAiState === 'enabled') {
    return recordUserLocalAiOff();
  }

  return result;
}

/**
 * Restore the Local AI runtime after the system check evicted the detection
 * document. Only acts when Local AI is enabled and the user is actively on a
 * supported page (i.e. the moment where losing the loaded model hurts); the
 * warm-up itself re-checks the resource gate before loading the model.
 *
 * Callers must invoke this only AFTER the rebuilt result has been persisted,
 * because the warm-up path re-reads the stored system check result.
 */
async function restoreLocalAiAfterSystemCheck(): Promise<void> {
  try {
    const settings = await loadSettings();
    if (settings.nerProvider !== 'transformers') return;
    if (isLocalAiWarmupInFlight()) return;
    const visibility = await ensureSupportedPageVisibilityLoaded();
    if (!(await hasRecentForegroundSupportedPageVisibility(settings, visibility))) return;
    // Read the stored result instead of ensureSystemCheckResult(): callers
    // persist before restoring, and re-entering the in-flight guard from the
    // collection it guards would wait on itself.
    const systemStatus = await loadSystemCheckResult();
    if (!systemStatus) return;
    if (!shouldAutoWarmLocalAi(settings, systemStatus, null)) return;
    // Fire-and-forget: the model load takes seconds, and neither the RE_RUN
    // response nor the popup should wait for it. The shared in-flight guard
    // keeps this from racing an activity warm-up or a caller's retry.
    void startLocalAiWarmup(settings);
  } catch (err) {
    logger.warn('Local AI restore after system check failed:', err);
  }
}

function collectPassiveSignals(): Promise<StatusRead<SystemSignalsResponse['payload']>> {
  // The lifecycle module owns the single offscreen document: it waits for an
  // in-flight detection, replaces the detection document with the system-check
  // one, waits for that document's listener to answer, and closes it again when
  // the collection settles. The document's own reply carries a failure as an
  // envelope, so branch on it here instead of throwing to a catch.
  return withExclusiveOffscreen(
    SYSTEM_CHECK_DOCUMENT,
    async (): Promise<StatusRead<SystemSignalsResponse['payload']>> => {
      const signalsResponse = await sendMessageTyped({ type: 'COLLECT_SYSTEM_SIGNALS' });
      if (isBackgroundOperationError(signalsResponse)) {
        return { ok: false, error: signalsResponse.error };
      }
      return { ok: true, value: signalsResponse.payload };
    },
  ).catch((err): StatusRead<SystemSignalsResponse['payload']> => ({
    ok: false,
    error: errorMessage(err),
  }));
}

async function runPassiveSystemCheck(): Promise<StatusRead<SystemCheckResult>> {
  // One load decides both arms: an existing record is reconciled with current
  // settings, otherwise a fresh check is collected and persisted.
  const previous = await loadSystemCheckResult();
  if (previous) {
    return { ok: true, value: await reconcileSystemCheckWithSettings(previous) };
  }

  const signals = await collectPassiveSignals();
  if (!signals.ok) return signals;
  const initial = buildSystemCheckResult(signals.value);
  // Persist before the recommendation step: the record* mutators re-read the
  // stored result so their field deltas never overwrite a concurrent update.
  await saveSystemCheckResult(initial);
  const result = (await autoDisableLocalAiOnCriticalMemory(initial)) ?? initial;
  // The check evicted the detection document; bring the runtime back before
  // the user's next paste if they are actively working on a supported page.
  await restoreLocalAiAfterSystemCheck();
  return { ok: true, value: result };
}

let systemCheckInFlight: Promise<StatusRead<SystemCheckResult>> | null = null;

/**
 * Every content session asks for this on load, so concurrent callers must join
 * one collection instead of each starting its own offscreen system check.
 * A failed collection is reported as an outcome rather than a rejection, so
 * every caller handles one shape whether the probe succeeded or not.
 */
export function ensureSystemCheckResult(): Promise<StatusRead<SystemCheckResult>> {
  systemCheckInFlight ??= runPassiveSystemCheck()
    .catch((err): StatusRead<SystemCheckResult> => ({ ok: false, error: errorMessage(err) }))
    .finally(() => {
      systemCheckInFlight = null;
    });
  return systemCheckInFlight;
}

async function reconcileSystemCheckWithSettings(
  result: SystemCheckResult,
): Promise<SystemCheckResult> {
  if (result.localAiState !== 'off-low-memory-auto' || result.tier === 'critical') {
    return result;
  }

  const settings = await loadSettings();
  if (settings.nerProvider !== 'off') return result;

  const next: SystemCheckResult = {
    ...result,
    localAiState: 'enabled',
    criticalModal: 'none',
    lowMemoryOverride: false,
    recommendationDeclinedAt: undefined,
    loadFailure: undefined,
  };
  await saveSettings({ nerProvider: 'transformers' });
  await saveSystemCheckResult(next);
  return next;
}

/**
 * Re-collect passive signals, persist the rebuilt result and restore the
 * detection runtime. The caller forwards the rebuilt result to the popup and
 * uses the flag to decide whether the critical-memory modal should open.
 */
export async function rerunSystemCheck(): Promise<StatusRead<SystemCheckRerun>> {
  const signals = await collectPassiveSignals();
  if (!signals.ok) return signals;

  return asStatusRead(async () => {
    const previous = await loadSystemCheckResult();
    const rebuilt = buildSystemCheckResult(signals.value, previous);
    await saveSystemCheckResult(rebuilt);

    const settings = await loadSettings();
    const pendingCriticalRecommendation =
      rebuilt.recommendation === 'auto-disable-local-ai' &&
      settings.nerProvider === 'transformers' &&
      !rebuilt.lowMemoryOverride;

    // Restore after persisting: the warm-up path re-reads the stored check.
    await restoreLocalAiAfterSystemCheck();

    return { status: rebuilt, pendingCriticalRecommendation };
  });
}

/**
 * Apply the user's decision on the critical-memory recommendation: accepting
 * turns Local AI off, declining records the refusal. This is the user-confirmed
 * path, distinct from the automatic disable that collection performs when the
 * check itself flags low memory.
 */
export function applyCriticalRecommendation(
  accepted: boolean,
): Promise<StatusRead<SystemCheckResult>> {
  return asStoredRecordOutcome(async () => {
    const current = await loadSystemCheckResult();
    if (!current) return null;
    return accepted ? disableLocalAi(recordLowMemoryAutoDisable) : recordRecommendationDeclined();
  });
}

export function dismissCriticalLocalAiModal(): Promise<StatusRead<SystemCheckResult | null>> {
  return asStatusRead(markCriticalModalDismissed);
}

/** Turn Local AI on/off, recording the matching system-check transition. */
export async function setLocalAiDetection(
  enabled: boolean,
): Promise<StatusRead<SystemCheckResult>> {
  const outcome = await ensureSystemCheckResult();
  if (!outcome.ok) return outcome;
  const current = outcome.value;

  return asStoredRecordOutcome(async () => {
    if (enabled) {
      await saveSettings({ nerProvider: 'transformers' });
      return current.tier === 'critical' ? recordLowMemoryOverride() : recordLocalAiEnabled();
    }
    return disableLocalAi(recordUserLocalAiOff);
  });
}
