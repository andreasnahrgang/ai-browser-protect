import { writable, type Writable } from 'svelte/store';
import type {
  DetectionOptions,
  NerStatus,
  SystemCompatibilityStatus,
} from '../shared/protocol/message-types';
import type { Settings } from '../shared/protocol/settings-types';

import type { NerRuntimeState } from '../shared/protocol/ner-runtime-state';
import { isBackgroundOperationError, sendMessageTyped } from '../shared/protocol/runtime-transport';
import { readStatus, type StatusRead } from '../shared/protocol/status-read';
import { DEFAULT_SETTINGS } from '../shared/protocol/constants';
import { shouldAutoWarmLocalAi } from '../shared/local-ai/warmup-gate';
import { createLogger } from '../shared/logging';
import type { StatusPill, StatusTone } from './view-models';

const logger = createLogger('PG:popup');

/**
 * One row per NER runtime state: the pill's label and tone, plus the compact
 * label used when the status is copied out as a diagnostic line. Both readers
 * share the row so a new or renamed state cannot appear in one and not the other.
 */
export const NER_STATE_PRESENTATION: Record<
  NerRuntimeState,
  { pill: string; tone: StatusTone; diagnostic: string }
> = {
  ready: { pill: 'Ready', tone: 'ok', diagnostic: 'NER ready' },
  idle: { pill: 'Not loaded', tone: 'muted', diagnostic: 'NER not loaded' },
  loading: { pill: 'Loading...', tone: 'muted', diagnostic: 'NER loading' },
  failed: { pill: 'Failed', tone: 'danger', diagnostic: 'NER failed' },
  unavailable: { pill: 'Unavailable', tone: 'muted', diagnostic: 'NER unavailable' },
};

export function statusPill(label: string, tone: StatusTone, title?: string): StatusPill {
  return { label, tone, title };
}

function shortModelLabel(label: string): string {
  if (label.startsWith('AI4Privacy')) return 'AI4Privacy';
  if (label.startsWith('BardsAI')) return 'BardsAI';
  if (label.startsWith('HikmaAI')) return 'HikmaAI';
  return label;
}

/**
 * The Local AI slice of the popup: the status pill and the raw status the
 * resource summary derives from, plus the reads and warm-ups that move them.
 * The settings accessor is injected because the store owns the loaded settings
 * and this slice only needs a config when a read or warm-up starts.
 */
export class NerStatusSlice {
  readonly status: Writable<StatusPill> = writable(statusPill('Loading...', 'muted'));
  readonly cpuFallback = writable(false);
  readonly raw = writable<NerStatus | null>(null);
  readonly modelLabel = writable('');

  private lastStatus: NerStatus | null = null;

  constructor(private readonly currentSettings: () => Settings | null) {}

  /**
   * Caller intent for a read or warm-up, defaulting to the user's current
   * settings. The background resolves the thresholds, so the popup never
   * sends — or claims — detector authority.
   */
  config(): DetectionOptions {
    const settings = this.currentSettings() ?? DEFAULT_SETTINGS;
    return {
      ner_provider: settings.nerProvider,
      ner_model: settings.nerModel,
      ner_webgpu_dtype: settings.nerWebGpuDtype,
    };
  }

  /** Show a status the background or the offscreen document pushed. */
  apply(statusValue: NerStatus): void {
    this.lastStatus = statusValue;
    this.raw.set(statusValue);
    this.cpuFallback.set(
      statusValue.mode === 'transformers' &&
        statusValue.state === 'ready' &&
        statusValue.device === 'wasm',
    );
    if (statusValue.modelLabel) this.modelLabel.set(statusValue.modelLabel);
    const title = statusValue.message
      ? statusValue.modelLabel
        ? `${statusValue.modelLabel}: ${statusValue.message}`
        : statusValue.message
      : undefined;
    const presentation = NER_STATE_PRESENTATION[statusValue.state];
    const pillLabel =
      statusValue.state === 'ready' && statusValue.modelLabel
        ? `${presentation.pill}: ${shortModelLabel(statusValue.modelLabel)}`
        : presentation.pill;
    this.status.set(statusPill(pillLabel, presentation.tone, title));
  }

  /** Show "Loading..." before a run that will report through `apply`. */
  beginLoad(): void {
    this.cpuFallback.set(false);
    this.status.set(statusPill('Loading...', 'muted'));
  }

  /** Read the status the background recorded without booting the engine. */
  async refresh(): Promise<void> {
    this.beginLoad();
    const result = await this.read();
    if (result.ok) {
      this.apply(result.value);
      return;
    }
    // Keep the failure visible: leaving "Loading..." forever would hide that
    // the background never answered. The offscreen document still pushes
    // NER_STATUS_CHANGED, which replaces this pill once it transitions.
    this.status.set(statusPill('Unavailable', 'danger', result.error));
  }

  /**
   * Load the model in the background and show the status its reply reports.
   * The background owns what a warm-up is — sample text, request id, and the
   * outcome it records — so its reply is the transition to display; reading the
   * status again would only re-derive what the reply already said. In-flight
   * transitions still arrive as `NER_STATUS_CHANGED`.
   *
   * Returns false when no usable reply arrived, so the caller can fall back to
   * the recorded status.
   */
  async warmUp(config = this.config()): Promise<boolean> {
    if (config.ner_provider === 'off') return false;
    try {
      const response = await sendMessageTyped({ type: 'WARM_UP_LOCAL_AI', payload: { config } });
      if (isBackgroundOperationError(response)) return false;
      this.apply(response.payload);
      return true;
    } catch {
      return false;
    }
  }

  /** Reflect that the user turned Local AI off; pattern detection still runs. */
  markLocalAiOff(): void {
    this.lastStatus = null;
    this.raw.set(null);
    this.cpuFallback.set(false);
    this.modelLabel.set('');
    this.status.set(
      statusPill('Off', 'muted', 'Local AI detection is off. Pattern detection remains active.'),
    );
  }

  /**
   * Populate the slice on popup open. When warming is unsafe for the reported
   * memory tier there is nothing to warm, so the recorded status is read; when
   * it is safe, the warm-up reply is the status and only a failed warm-up falls
   * back to the record.
   */
  async load(settings: Settings | null, system: SystemCompatibilityStatus | null): Promise<void> {
    const config = this.config();
    if (config.ner_provider === 'off') {
      this.markLocalAiOff();
      return;
    }
    if (!shouldAutoWarmLocalAi(settings, system, this.lastStatus) || !(await this.warmUp(config))) {
      await this.refresh();
    }
  }

  /** One-line diagnostic form of a status, used by the self-test report. */
  describe(statusValue: NerStatus): string {
    const model = statusValue.modelLabel ? `${statusValue.modelLabel}: ` : '';
    const label = NER_STATE_PRESENTATION[statusValue.state].diagnostic;
    return statusValue.message ? `${model}${label}: ${statusValue.message}` : `${model}${label}`;
  }

  /** Read the background's recorded status without touching the pill. */
  async read(): Promise<StatusRead<NerStatus>> {
    return readStatus(
      'Local AI status',
      () => sendMessageTyped({ type: 'GET_CACHED_NER_STATUS' }),
      (reply) => reply.payload,
      logger,
    );
  }
}
