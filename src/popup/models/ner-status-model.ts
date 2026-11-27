import { writable, type Writable } from 'svelte/store';
import type {
  DetectionOptions,
  DetectPiiRequest,
  GetNerStatusRequest,
  NerModelKey,
  NerStatus,
  NerStatusResponse,
  Settings,
} from '../../shared/message-types';
import { currentDetectionConfig } from './detection-config';
import { status, type StatusPill } from './status-pill';

export type NerStatusModelDeps = {
  getSettings: () => Settings | null;
  getNerModel: () => NerModelKey;
};

export type NerStatusModelKit = {
  nerStatus: Writable<StatusPill>;
  cpuFallback: Writable<boolean>;
  nerStatusRaw: Writable<NerStatus | null>;
  fetchNerStatus: (config?: DetectionOptions) => Promise<NerStatus | null>;
  renderNerStatus: (value: NerStatus) => void;
  refreshNerStatus: (config?: DetectionOptions) => Promise<void>;
  warmUpNer: (config?: DetectionOptions) => Promise<void>;
  applyLocalAiOffStatus: () => void;
  lastStatus: () => NerStatus | null;
};

function shortModelLabel(label: string): string {
  if (label.startsWith('AI4Privacy')) return 'AI4Privacy';
  if (label.startsWith('BardsAI')) return 'BardsAI';
  if (label.startsWith('HikmaAI')) return 'HikmaAI';
  return label;
}

export function createNerStatusModel(
  modelLabel: Writable<string>,
  deps: NerStatusModelDeps,
): NerStatusModelKit {
  let lastNerStatus: NerStatus | null = null;

  const nerStatus = writable<StatusPill>(status('Loading...', 'muted'));
  const cpuFallback = writable(false);
  const nerStatusRaw = writable<NerStatus | null>(null);

  async function fetchNerStatus(config?: DetectionOptions): Promise<NerStatus | null> {
    try {
      const request: GetNerStatusRequest = { type: 'GET_NER_STATUS', payload: { config } };
      const response: NerStatusResponse = await chrome.runtime.sendMessage(request);
      return response?.type === 'NER_STATUS' ? response.payload : null;
    } catch {
      return null;
    }
  }

  function renderNerStatus(statusValue: NerStatus): void {
    lastNerStatus = statusValue;
    nerStatusRaw.set(statusValue);
    cpuFallback.set(statusValue.mode === 'transformers' && statusValue.state === 'ready' && statusValue.device === 'wasm');
    if (statusValue.modelLabel) modelLabel.set(statusValue.modelLabel);
    const readyLabel = statusValue.modelLabel ? `Ready: ${shortModelLabel(statusValue.modelLabel)}` : 'Ready';
    const title = statusValue.message ? (statusValue.modelLabel ? `${statusValue.modelLabel}: ${statusValue.message}` : statusValue.message) : undefined;
    switch (statusValue.state) {
      case 'ready': nerStatus.set(status(readyLabel, 'ok', title)); break;
      case 'idle': nerStatus.set(status('Not loaded', 'muted', title)); break;
      case 'loading': nerStatus.set(status('Loading...', 'muted', title)); break;
      case 'failed': nerStatus.set(status('Failed', 'danger', title)); break;
      case 'unavailable': nerStatus.set(status('Unavailable', 'muted', title)); break;
    }
  }

  async function refreshNerStatus(config = currentDetectionConfig(deps.getSettings(), deps.getNerModel())): Promise<void> {
    cpuFallback.set(false);
    nerStatus.set(status('Loading...', 'muted'));
    const statusValue = await fetchNerStatus(config);
    if (statusValue) renderNerStatus(statusValue);
    // If fetch failed (e.g., offscreen listener wasn't ready yet), leave the
    // "Loading..." pill in place. The offscreen will push NER_STATUS_CHANGED
    // once it transitions, so we don't need to synthesise a "Failed" label.
  }

  async function warmUpNer(config = currentDetectionConfig(deps.getSettings(), deps.getNerModel())): Promise<void> {
    if (config.ner_provider === 'off') return;
    try {
      await chrome.runtime.sendMessage({
        type: 'DETECT_PII',
        payload: { text: 'warmup', requestId: `popup_warmup_${Date.now()}`, config },
      } as DetectPiiRequest);
    } catch {
      // refreshNerStatus will show cached failure/unavailable state where possible.
    }
  }

  function applyLocalAiOffStatus(): void {
    lastNerStatus = null;
    nerStatusRaw.set(null);
    cpuFallback.set(false);
    nerStatus.set(status('Off', 'muted', 'Local AI detection is off. Pattern detection remains active.'));
  }

  return {
    nerStatus,
    cpuFallback,
    nerStatusRaw,
    fetchNerStatus,
    renderNerStatus,
    refreshNerStatus,
    warmUpNer,
    applyLocalAiOffStatus,
    lastStatus: () => lastNerStatus,
  };
}
