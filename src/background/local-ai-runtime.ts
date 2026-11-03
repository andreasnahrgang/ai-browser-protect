import {
  type DetectionOptions,
  type ForwardedDetectPiiRequest,
  type NerStatus,
  type NerStatusResponse,
  type ResolvedDetectionOptions,
} from '../shared/protocol/message-types';
import {
  type CatalogNerModelKey,
  type NerProviderMode,
  type Settings,
} from '../shared/protocol/settings-types';

import { isBackgroundOperationError, sendMessageTyped } from '../shared/protocol/runtime-transport';
import {
  decodeNerStatusFailure,
  detectionOptionsFromSettings,
  notLoadedNerStatus,
  providerOffNerStatus,
} from '../shared/detection/detection-config';
import { runtimeNerModelKey } from '../shared/protocol/ner-catalog';
import { isNerFailureState } from '../shared/protocol/ner-runtime-state';
import { errorMessage } from '../shared/protocol/error-message';
import { BACKGROUND_DETECTION_SCOPE } from '../shared/detection/detection-owner-scope';
import { loadSettings, saveSettings } from '../shared/persistence/storage';
import { recordLoadFailure, recordRuntimeState } from '../shared/persistence/system-check-storage';
import type { SystemCheckResult } from '../shared/protocol/system-check';
import {
  closeOffscreenBestEffort,
  withDetectionOperation,
} from './offscreen-documents/offscreen-lifecycle';
import { createLogger } from '../shared/logging';

const logger = createLogger('PG:background');

/**
 * The Local AI runtime: warming the model, recording what the load produced,
 * and the off-transition that stops the provider and releases the pipeline.
 * The system check that decides *whether* Local AI may run lives in
 * `system-check-runtime.ts`, and the single offscreen document every load
 * travels through is owned by `offscreen-documents/`.
 */

/** Dummy detection shared by every Local AI warm-up path: the text never
 *  reaches a model without passing the same pipeline a real paste would. */
const LOCAL_AI_WARMUP_TEXT = 'Alice from Acme visited Berlin.';
const LOCAL_AI_WARMUP_REQUEST_PREFIX = 'local-ai-warmup';

let warmupInFlight: Promise<NerStatus> | null = null;

/** True while a warm-up is loading the model, whichever path started it. */
export function isLocalAiWarmupInFlight(): boolean {
  return warmupInFlight !== null;
}

/**
 * The one Local AI off-transition: stop the provider, release the loaded
 * pipeline, then record why it is off in the shared system-check state.
 *
 * The settings-change listener also tears the runtime down for writes made
 * outside this module (the options debug fixtures), but awaiting the same
 * teardown here keeps this transition complete before the caller — a warm-up,
 * the popup toggle, the recommendation dialog — sees its result.
 */
export async function disableLocalAi(
  record: () => Promise<SystemCheckResult | null>,
): Promise<SystemCheckResult | null> {
  const settings = await loadSettings();
  if (settings.nerProvider === 'transformers') {
    await saveSettings({ nerProvider: 'off' });
  }
  await closeOffscreenBestEffort();
  return record();
}

async function persistWarmupOutcome(status: NerStatusResponse['payload']): Promise<void> {
  if (isNerFailureState(status.state)) {
    await disableLocalAi(() => recordLoadFailure(status.message ?? 'Local AI failed to load.'));
    return;
  }
  await recordRuntimeState(status.state);
}

/**
 * Decode a warm-up failure and persist it unless it is transient. A torn-down
 * channel says nothing about the model, so a transient failure is not
 * persisted: the next paste or activity retries instead of Local AI staying
 * off for good. A failed bookkeeping write must not turn the original failure
 * into a second, unobserved rejection.
 */
async function recordWarmupFailure(
  provider: NerProviderMode,
  failureText: string,
  model?: CatalogNerModelKey,
): Promise<NerStatus> {
  const failure = decodeNerStatusFailure(provider, failureText, model);
  if (failure.transient) return failure.status;
  try {
    await persistWarmupOutcome(failure.status);
  } catch (persistError) {
    logger.error('failed to persist local AI warm-up fallback:', persistError);
  }
  return failure.status;
}

/**
 * Persist the model the offscreen pipeline actually resolved to.
 *
 * The detection reply carries the runtime status that run produced, so this is
 * a plain write next to the data that produced it: no status round trip, and
 * no second entry into the offscreen document while the run is still in flight.
 */
export async function persistResolvedNerModel(
  status: NerStatus | undefined,
  requested: ResolvedDetectionOptions | undefined,
): Promise<void> {
  if (requested?.ner_provider !== 'transformers') return;
  if (status?.state !== 'ready' || !status.model) return;
  const resolvedModel = runtimeNerModelKey(status.model);
  if (resolvedModel === requested.ner_model) return;

  try {
    await saveSettings({ nerModel: resolvedModel });
  } catch (persistError) {
    // Best effort: detection already succeeded, and the runtime status still
    // reports the resolved model even if this write failed.
    logger.warn('failed to persist the resolved NER model:', persistError);
  }
}

/**
 * The warm-up sequence: ensure the offscreen document, run one dummy
 * detection through the pipeline (which loads the model), persist the
 * resulting runtime state, and return the status the caller can surface.
 * Failures are returned as a fallback status rather than thrown, so every
 * caller reports the same outcome. Non-transient failures are also persisted
 * as the load state; a transient messaging failure (a torn-down channel or
 * offscreen document) is returned without a stored load failure, so the next
 * operation retries instead of keeping Local AI off.
 */
export async function runLocalAiWarmup(
  settings: Settings,
  configOverride?: DetectionOptions,
): Promise<NerStatus> {
  const config = detectionOptionsFromSettings(settings, configOverride);
  const provider = config.ner_provider;
  // A provider turned off has nothing to load: answer directly rather than
  // starting the offscreen document to be told there is no work.
  if (provider === 'off') {
    return providerOffNerStatus(config.ner_model);
  }
  try {
    return await withDetectionOperation(async () => {
      // Warm-up is background-initiated, so it forwards the same executor
      // contract a routed detection does: resolved options and an owner scope,
      // not the caller-facing intent shape.
      const request: ForwardedDetectPiiRequest = {
        type: 'DETECT_PII',
        payload: {
          requestId: `${LOCAL_AI_WARMUP_REQUEST_PREFIX}-${Date.now()}`,
          text: LOCAL_AI_WARMUP_TEXT,
          config,
          ownerScope: BACKGROUND_DETECTION_SCOPE,
        },
      };
      const response = await sendMessageTyped(request);
      // The reply carries the runtime status that run produced, so it is the
      // answer as well as the load: a GET_NER_STATUS here would ask the
      // pipeline a second time from inside the operation it just served.
      // Branch on the typed envelope where it arrives: the failure text is the
      // message the decoder classifies, so it never needs to survive a throw.
      if (isBackgroundOperationError(response)) {
        return recordWarmupFailure(provider, response.error, config.ner_model);
      }
      if (response.type === 'DETECTION_CANCELED' || !response.payload.nerStatus) {
        // Nothing cancels a warm-up, and the offscreen pipeline always reports
        // the status it ran under; if either is missing, nothing was learned
        // about the model, so the next activity retries.
        return notLoadedNerStatus(provider, config.ner_model);
      }
      await persistWarmupOutcome(response.payload.nerStatus);
      return response.payload.nerStatus;
    });
  } catch (err) {
    return recordWarmupFailure(provider, errorMessage(err), config.ner_model);
  }
}

/**
 * Start a warm-up unless one is already loading the model. A second caller
 * joins the running attempt instead of starting another load, and the guard
 * clears as soon as it settles.
 */
export function startLocalAiWarmup(settings: Settings): Promise<NerStatus> {
  warmupInFlight ??= runLocalAiWarmup(settings).finally(() => {
    warmupInFlight = null;
  });
  return warmupInFlight;
}
