import type {
  DetectionOptions,
  NerProviderMode,
  NerStatus,
  NerStatusChangedBroadcast,
} from '../shared/message-types';
import { DEFAULT_NER_MODEL, nerModelDefinitionFor, runtimeNerModelKey } from '../shared/constants';

function initialTransformersStatus(model = DEFAULT_NER_MODEL): NerStatus {
  const definition = nerModelDefinitionFor(runtimeNerModelKey(model));
  return {
    mode: 'transformers',
    state: 'idle',
    model: definition.key,
    modelLabel: definition.label,
    message: `${definition.label} will load on first detection.`,
  };
}

let status: NerStatus = initialTransformersStatus();

export function providerMode(config?: DetectionOptions): NerProviderMode {
  return config?.ner_provider ?? 'transformers';
}

export function providerModel(
  config?: DetectionOptions
): NonNullable<DetectionOptions['ner_model']> {
  return runtimeNerModelKey(config?.ner_model);
}

function nerStatusEqual(a: NerStatus, b: NerStatus): boolean {
  return a.mode === b.mode
    && a.state === b.state
    && a.model === b.model
    && a.modelLabel === b.modelLabel
    && a.device === b.device
    && a.message === b.message;
}

export function setNerStatus(next: NerStatus): void {
  if (nerStatusEqual(status, next)) {
    status = next;
    return;
  }
  status = next;
  const broadcast: NerStatusChangedBroadcast = { type: 'NER_STATUS_CHANGED', payload: next };
  try {
    void chrome.runtime.sendMessage(broadcast).catch(() => undefined);
  } catch {
    // No listeners (popup closed, no options page open) — broadcast is best-effort.
  }
}

export function getNerStatus(config?: DetectionOptions): NerStatus {
  const mode = providerMode(config);
  const model = providerModel(config);
  const definition = nerModelDefinitionFor(model);

  if (mode === 'off') {
    return {
      mode,
      state: 'unavailable',
      model: definition.key,
      modelLabel: definition.label,
      message: 'NER provider is turned off.',
    };
  }

  if (mode === 'transformers' && status.mode === 'transformers' && status.state === 'ready') {
    return status;
  }

  if (mode === 'transformers' && (status.mode !== 'transformers' || status.model !== model)) {
    return initialTransformersStatus(model);
  }

  if (mode === 'fixture' && status.mode !== 'fixture') {
    return {
      mode,
      state: 'ready',
      message: 'Fixture NER provider is ready.',
    };
  }

  return status;
}

export function resetNerStatusForTests(): void {
  status = initialTransformersStatus();
}
