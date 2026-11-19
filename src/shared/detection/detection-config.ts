import type {
  DetectionOptions,
  NerStatus,
  ResolvedDetectionOptions,
} from '../protocol/message-types';
import type { CatalogNerModelKey, NerProviderMode, Settings } from '../protocol/settings-types';

import { DEFAULT_NER_MODEL, nerModelDefinitionFor } from '../protocol/ner-catalog';
import { isTransientMessagingError } from '../protocol/transient-errors';
import { minResolvedThreshold } from './sensitivity-resolver';

/**
 * The resolved config every background call site reads from, re-exported here
 * so consumers of this module need no second protocol import.
 */
export type { ResolvedDetectionOptions } from '../protocol/message-types';

/**
 * Build the per-run detection options.
 *
 * Persisted settings are the single authority for detector tuning
 * (`min_confidence`, `context_boost`, `context_window`). `overrides` carries
 * caller intent for *which* provider, model and WebGPU dtype to use; any other
 * field is ignored so a caller cannot loosen detection by sending its own
 * thresholds.
 */
export function detectionOptionsFromSettings(
  settings: Settings,
  overrides?: DetectionOptions,
): ResolvedDetectionOptions {
  const provider = overrides?.ner_provider ?? settings.nerProvider;
  return {
    min_confidence: minResolvedThreshold(settings),
    context_boost: settings.contextBoost,
    context_window: settings.contextWindow,
    ner_provider: provider,
    ner_model: overrides?.ner_model ?? settings.nerModel,
    ner_webgpu_dtype: overrides?.ner_webgpu_dtype ?? settings.nerWebGpuDtype,
  };
}

/**
 * The one constructor for a reported status. Every boundary names the model
 * the status describes, so the popup can render the same fields regardless of
 * which context answered.
 */
function modelNerStatus(
  mode: NerProviderMode,
  state: NerStatus['state'],
  model: CatalogNerModelKey = DEFAULT_NER_MODEL,
  message?: string,
): NerStatus {
  const definition = nerModelDefinitionFor(model);
  return {
    mode,
    state,
    model: definition.key,
    modelLabel: definition.label,
    ...(message === undefined ? {} : { message }),
  };
}

export function fallbackNerStatus(
  mode: NerProviderMode,
  model: CatalogNerModelKey = DEFAULT_NER_MODEL,
  message = 'NER status is unavailable.',
): NerStatus {
  return modelNerStatus(mode, mode === 'off' ? 'unavailable' : 'failed', model, message);
}

/**
 * The status every boundary reports when Local AI is turned off: there is
 * nothing to load or fail. Kept here so the off answer and its copy cannot
 * drift between the background, the offscreen pipeline and the benchmark.
 */
export function providerOffNerStatus(model: CatalogNerModelKey = DEFAULT_NER_MODEL): NerStatus {
  return modelNerStatus('off', 'unavailable', model, 'Local AI detection is turned off.');
}

/**
 * A mode nothing has loaded yet. Transformers also says when it will load, so
 * the offscreen pipeline and the boot-free cached route answer with the same
 * message.
 */
export function notLoadedNerStatus(
  mode: NerProviderMode,
  model: CatalogNerModelKey = DEFAULT_NER_MODEL,
): NerStatus {
  if (mode === 'off') return providerOffNerStatus(model);
  const status = modelNerStatus(mode, 'idle', model);
  return mode === 'transformers'
    ? { ...status, message: `${status.modelLabel} will load on first detection.` }
    : status;
}

/** A provider or pipeline stage that cannot run in this environment. */
export function unavailableNerStatus(
  mode: NerProviderMode,
  model: CatalogNerModelKey,
  message: string,
): NerStatus {
  return modelNerStatus(mode, 'unavailable', model, message);
}

/** A failed offscreen `GET_NER_STATUS` round trip, decoded for its callers. */
export interface NerStatusFailure {
  /**
   * Status to report. A recognised messaging failure is `idle`: nothing was
   * learned about the model, so the next request should retry.
   */
  status: NerStatus;
  /**
   * Whether the failure matched one of the known messaging errors. False means
   * the caller should treat it as a load failure and persist it.
   */
  transient: boolean;
}

/**
 * Decode a failed offscreen status request.
 *
 * Only the recognised Chrome messaging errors (see `isTransientMessagingError`)
 * are transient: a torn-down message channel or evicted document says nothing
 * about whether the model can load, so `failed` must not be persisted for them.
 * Every other failure — including a pipeline-reported load error, whose text is
 * opaque and has no stable marker to match on — is reported as `failed`. An
 * unrecognised message therefore means "assume the pipeline is broken", not
 * "retry forever"; callers distinguish the two through `transient`, never by
 * re-reading the message.
 *
 * Callers answer an off provider with {@link providerOffNerStatus} before
 * asking; there is no round trip to decode once detection is off.
 */
export function decodeNerStatusFailure(
  mode: NerProviderMode,
  message: string,
  model: CatalogNerModelKey = DEFAULT_NER_MODEL,
): NerStatusFailure {
  if (isTransientMessagingError(message)) {
    return { status: modelNerStatus(mode, 'idle', model, message), transient: true };
  }
  return { status: fallbackNerStatus(mode, model, message), transient: false };
}
