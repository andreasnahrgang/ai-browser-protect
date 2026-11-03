import type {
  NerRunFailure,
  NerStatus,
  NerStatusChangedBroadcast,
  NerTimingInfo,
  PiiSpan,
  ResolvedDetectionOptions,
} from '../shared/protocol/message-types';
import type { NerProviderMode } from '../shared/protocol/settings-types';

import {
  DEFAULT_NER_MODEL,
  nerModelDefinitionFor,
  runtimeNerModelKey,
  type NerModelDefinition,
} from '../shared/protocol/ner-catalog';
import { errorMessage } from '../shared/protocol/error-message';
import { sendRuntimeMessageBestEffort } from '../shared/protocol/runtime-transport';
import { throwIfAborted } from '../shared/detection/abort';
import {
  fallbackNerStatus,
  notLoadedNerStatus,
  providerOffNerStatus,
  unavailableNerStatus,
} from '../shared/detection/detection-config';
import { createDebugLogger } from '../shared/logging';
import { isDebugEnabled, waitForDebugFlag } from './debug';
import { detectPii, WasmBridgeError } from './wasm-bridge';
import {
  createNerProvider,
  NerProviderUnavailableError,
  resetNerProviderCachesForTests,
  type NerProvider,
  type NerProviderSelection,
} from './ner-provider';

type NerProviderFactory = (selection: NerProviderSelection) => NerProvider | null;

let providerFactory: NerProviderFactory = createNerProvider;
let status: NerStatus = notLoadedNerStatus('transformers', DEFAULT_NER_MODEL);

const logger = createDebugLogger('PG:offscreen', isDebugEnabled);

const FIXTURE_READY_MESSAGE = 'Fixture NER provider is ready.';

/** The offscreen pipeline works on the resolved contract; tests and the
 *  benchmark supply it in part, so its config parameters stay partial. */
type PipelineDetectionConfig = Partial<ResolvedDetectionOptions>;

function providerMode(config?: PipelineDetectionConfig): NerProviderMode {
  return config?.ner_provider ?? 'transformers';
}

function providerModel(
  config?: PipelineDetectionConfig,
): NonNullable<ResolvedDetectionOptions['ner_model']> {
  return runtimeNerModelKey(config?.ner_model);
}

/**
 * Timings belong in the status comparison: a provider that stays ready while
 * its timings change (warm vs. cold load, new inference duration) is still a
 * status change the popup must see.
 */
function nerTimingsEqual(a?: NerTimingInfo, b?: NerTimingInfo): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return (
    a.totalMs === b.totalMs &&
    a.loadMs === b.loadMs &&
    a.inferenceMs === b.inferenceMs &&
    a.chunkCount === b.chunkCount &&
    a.textBytes === b.textBytes &&
    a.wasCold === b.wasCold
  );
}

export function nerStatusEqual(a: NerStatus, b: NerStatus): boolean {
  return (
    a.mode === b.mode &&
    a.state === b.state &&
    a.model === b.model &&
    a.modelLabel === b.modelLabel &&
    a.device === b.device &&
    a.message === b.message &&
    nerTimingsEqual(a.timings, b.timings)
  );
}

function setNerStatus(next: NerStatus): void {
  if (nerStatusEqual(status, next)) return;
  status = next;
  const broadcast: NerStatusChangedBroadcast = { type: 'NER_STATUS_CHANGED', payload: next };
  sendRuntimeMessageBestEffort(broadcast);
}

export function getNerStatus(config?: PipelineDetectionConfig): NerStatus {
  const mode = providerMode(config);
  const model = providerModel(config);

  if (mode === 'off') {
    return providerOffNerStatus(model);
  }

  // A ready snapshot only describes the model it was produced for; asking
  // about another model must not report that one as loaded.
  if (
    mode === 'transformers' &&
    status.mode === 'transformers' &&
    status.state === 'ready' &&
    status.model === model
  ) {
    return status;
  }

  if (mode === 'transformers' && (status.mode !== 'transformers' || status.model !== model)) {
    return notLoadedNerStatus('transformers', model);
  }

  if (mode === 'fixture' && status.mode !== 'fixture') {
    return {
      mode,
      state: 'ready',
      message: FIXTURE_READY_MESSAGE,
    };
  }

  return status;
}

interface ExternalNerResult {
  spans: PiiSpan[];
  nerMs?: number;
  /** Set when Local AI was expected to run and did not. */
  failure?: NerRunFailure;
  /** The runtime status this run produced, for callers that persist it. */
  status: NerStatus;
}

function providerNerStatus(
  mode: NerProviderMode,
  state: 'loading' | 'ready',
  provider: NerProvider,
  definition: NerModelDefinition,
  detail?: { device?: NerStatus['device']; timings?: NerTimingInfo },
): NerStatus {
  const base: NerStatus = {
    mode,
    state,
    model: provider.model ?? definition.key,
    modelLabel: provider.modelLabel ?? definition.label,
  };
  if (state === 'loading') return base;

  const label = provider.modelLabel ?? definition.label;
  return {
    ...base,
    state: 'ready',
    device: detail?.device,
    timings: detail?.timings,
    message: mode === 'fixture' ? FIXTURE_READY_MESSAGE : `${label} is ready.`,
  };
}

function failedNerStatus(
  err: unknown,
  provider: NerProvider,
  mode: NerProviderMode,
  definition: NerModelDefinition,
): NerStatus {
  // Only a packaged-asset/environment failure is 'unavailable'. A crash or
  // model-load error is 'failed': the distinction is what lets the warm-up
  // policy treat provable environmental problems differently from a failure
  // that may be transient.
  const model = provider.model ?? definition.key;
  const message = errorMessage(err);
  return err instanceof NerProviderUnavailableError
    ? unavailableNerStatus(mode, model, message)
    : fallbackNerStatus(mode, message, model);
}

async function externalNerSpansFor(
  text: string,
  config?: PipelineDetectionConfig,
  signal?: AbortSignal,
): Promise<ExternalNerResult> {
  throwIfAborted(signal);
  const mode = providerMode(config);
  const model = providerModel(config);
  const definition = nerModelDefinitionFor(model);
  logger.debug('external NER requested', {
    mode,
    model,
    textLength: text.length,
  });
  if (mode === 'off') {
    return { spans: [], status: providerOffNerStatus(model) };
  }

  const startedAt = performance.now();
  const elapsedMs = (): number => Math.round(performance.now() - startedAt);
  const provider = providerFactory({
    mode,
    modelKey: model,
    webGpuDtypePreference: config?.ner_webgpu_dtype,
  });
  if (!provider) {
    logger.warn('no provider returned for mode/model', { mode, model });
    const message = 'No NER provider is available for the selected mode.';
    const status = unavailableNerStatus(mode, model, message);
    setNerStatus(status);
    return {
      spans: [],
      nerMs: elapsedMs(),
      failure: { state: 'unavailable', message },
      status,
    };
  }

  logger.debug('provider obtained', {
    providerMode: provider.mode,
    model: provider.model,
  });

  setNerStatus(providerNerStatus(mode, 'loading', provider, definition));

  try {
    const spans = await provider.detect(text, signal);
    throwIfAborted(signal);
    const nerMs = elapsedMs();
    const timings = provider.getLastTiming?.();
    const device = provider.getDevice?.();
    logger.debug('provider.detect returned', {
      mode,
      model: provider.model,
      nerMs,
      spanCount: spans.length,
      timings,
      device,
    });
    const readyStatus = providerNerStatus(mode, 'ready', provider, definition, { device, timings });
    setNerStatus(readyStatus);
    return { spans, nerMs, status: readyStatus };
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }

    logger.error('NER provider failed:', err);
    const failure = failedNerStatus(err, provider, mode, definition);
    setNerStatus(failure);
    return {
      spans: [],
      nerMs: elapsedMs(),
      failure: {
        state: failure.state === 'unavailable' ? 'unavailable' : 'failed',
        message: failure.message,
      },
      status: failure,
    };
  }
}

export interface DetectionResult {
  spans: PiiSpan[];
  nerMs?: number;
  /** Set when this run degraded to pattern detection. */
  nerFailure?: NerRunFailure;
  /** The runtime status this run produced. */
  nerStatus: NerStatus;
}

export async function detectWithExternalNer(
  text: string,
  config?: PipelineDetectionConfig,
  signal?: AbortSignal,
): Promise<DetectionResult> {
  await waitForDebugFlag();
  throwIfAborted(signal);
  const {
    spans: externalNerSpans,
    nerMs,
    failure: nerFailure,
    status: nerStatus,
  } = await externalNerSpansFor(text, config, signal);
  throwIfAborted(signal);
  logger.debug('handing off to WASM', {
    externalNerSpanCount: externalNerSpans.length,
  });
  let spans: PiiSpan[];
  try {
    spans = await detectPii(text, config, externalNerSpans);
  } catch (err) {
    // A module that cannot load is an environment problem, not a bad run.
    // Surface it through the same 'unavailable' channel as missing packaged
    // assets so the popup and warm-up policy can tell it from a crash; the
    // caller still receives the failure and answers the request with an error.
    if (err instanceof WasmBridgeError && err.kind === 'initialization') {
      setNerStatus(
        unavailableNerStatus(providerMode(config), providerModel(config), errorMessage(err)),
      );
    }
    throw err;
  }
  spans = withNerRawLabels(spans, externalNerSpans);
  throwIfAborted(signal);
  logger.debug('WASM pipeline result', {
    finalSpanCount: spans.length,
    bySource: spans.reduce<Record<string, number>>((acc, s) => {
      acc[s.source] = (acc[s.source] ?? 0) + 1;
      return acc;
    }, {}),
  });
  return { spans, nerMs, nerFailure, nerStatus };
}

/**
 * Copy the raw NER labels onto the surviving NER spans.
 *
 * The Rust `PiiSpan` has no `nerRawLabel` field, so the label is stripped at
 * the WASM boundary and re-joined here. The merge key is the
 * `(start, end, entity_type)` triple, which the pipeline preserves whenever it
 * keeps an external NER span — merger either keeps a span as-is or replaces it
 * wholesale. A span the pipeline dropped (below its confidence threshold, or
 * superseded by a structured detection) has no label to carry, by design.
 */
function withNerRawLabels(spans: PiiSpan[], externalNerSpans: PiiSpan[]): PiiSpan[] {
  if (externalNerSpans.length === 0) return spans;
  const key = (s: PiiSpan): string => `${s.start}:${s.end}:${s.entity_type}`;
  const labels = new Map<string, string>();
  for (const span of externalNerSpans) {
    if (span.nerRawLabel) labels.set(key(span), span.nerRawLabel);
  }
  if (labels.size === 0) return spans;
  return spans.map((span) => {
    if (span.source !== 'ner' || span.nerRawLabel) return span;
    const raw = labels.get(key(span));
    return raw ? { ...span, nerRawLabel: raw } : span;
  });
}

export function setNerProviderFactoryForTests(factory: NerProviderFactory): void {
  providerFactory = factory;
}

export function resetNerProviderStateForTests(): void {
  providerFactory = createNerProvider;
  resetNerProviderCachesForTests();
  status = notLoadedNerStatus('transformers', DEFAULT_NER_MODEL);
}
