import { derived, get, writable, type Readable, type Writable } from 'svelte/store';
import type {
  ComposerMatchState,
  DetectionOptions,
  DetectPiiRequest,
  GetCompanySecretsStatusRequest,
  GetPageProtectionStateRequest,
  GetSystemCompatibilityStatusRequest,
  NerModelKey,
  NerStatus,
  PageProtectionStateResponse,
  PiiResultResponse,
  Settings,
  SystemCompatibilityStatus,
  SystemCompatibilityStatusResponse,
} from '../../shared/message-types';
import type { CompanySecretsPackStatus } from '../../shared/company-secrets';
import { ACTIVE_NER_MODELS, runtimeNerModelKey } from '../../shared/constants';
import { shouldAutoWarmLocalAi } from '../../shared/local-ai-warmup-gate';
import { deriveResourceSummary, type ResourceSummary } from '../../shared/popup-resource-summary';
import { loadSettings } from '../../shared/storage';
import { currentDetectionConfig } from './detection-config';
import { createNerStatusModel } from './ner-status-model';
import { status, type StatusPill } from './status-pill';

export type ProtectionModel = {
  enabled: Writable<boolean>;
  wasmStatus: Writable<StatusPill>;
  nerStatus: Writable<StatusPill>;
  cpuFallback: Writable<boolean>;
  version: Writable<string>;
  modelLabel: Writable<string>;
  systemCompatibility: Writable<SystemCompatibilityStatus | null>;
  resourceSummary: Readable<ResourceSummary | null>;
  /** How the active supported page last found its message box, if it has. */
  composerMatch: Writable<ComposerMatchState | null>;
  /** The company pack the background runs, or null when none is active. */
  packStatus: Writable<CompanySecretsPackStatus | null>;
  /** The pack as a pill; absent when no pack is configured. */
  packPill: Readable<StatusPill | null>;
  toggle: () => void;
  setEnabled: (enabled: boolean) => Promise<void>;
};

export type ProtectionModelDeps = {
  getSettings: () => Settings | null;
  getNerModel: () => NerModelKey;
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
  refreshStats: () => Promise<void>;
  onSettingsLoaded: (settings: Settings) => void;
};

export type ProtectionModelKit = {
  model: ProtectionModel;
  applySettings: (settings: Settings) => void;
  fetchNerStatus: (config?: DetectionOptions) => Promise<NerStatus | null>;
  renderNerStatus: (value: NerStatus) => void;
  refreshNerStatus: (config?: DetectionOptions) => Promise<void>;
  warmUpNer: (config?: DetectionOptions) => Promise<void>;
  setSystemCompatibility: (value: SystemCompatibilityStatus | null) => void;
  init: () => Promise<void>;
};

function modelLabelFor(key: NerModelKey): string {
  return ACTIVE_NER_MODELS.find((model) => model.key === key)?.label ?? key;
}

/**
 * Turn the pack status into a pill.
 *
 * A rejection is the one state an operator must not miss, so it gets the
 * danger tone and the code; a healthy pack stays quiet and names itself only
 * in the tooltip. With no pack the pill is absent, which keeps the consumer
 * surface unchanged.
 */
function packPillFor(value: CompanySecretsPackStatus | null): StatusPill | null {
  if (!value) return null;

  if (value.rejectionCode) {
    const label = value.versionUnsupported ? 'needs update' : 'rejected';
    const detail = [value.packId, value.rejectionReason].filter(Boolean).join(' — ');
    return status(label, 'danger', detail || value.rejectionCode);
  }

  const title = [
    value.packId ? `${value.packId} ${value.packVersion}`.trim() : '',
    value.publisher,
    `${value.enabledCount} of ${value.ruleCount} rules`,
    value.rejectionCode ? `rejected: ${value.rejectionCode}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return status(`${value.enabledCount}/${value.ruleCount}`, 'ok', title);
}

export function createProtectionModel(deps: ProtectionModelDeps): ProtectionModelKit {
  const enabled = writable(true);
  const wasmStatus = writable<StatusPill>(status('Loading...', 'muted'));
  const version = writable(typeof chrome !== 'undefined' ? chrome.runtime.getManifest().version : '');
  const modelLabel = writable('');
  const systemCompatibility = writable<SystemCompatibilityStatus | null>(null);
  const composerMatch = writable<ComposerMatchState | null>(null);
  const packStatus = writable<CompanySecretsPackStatus | null>(null);
  const packPill: Readable<StatusPill | null> = derived(packStatus, packPillFor);
  const settingsStore = writable<Settings | null>(null);

  const ner = createNerStatusModel(modelLabel, deps);
  const resourceSummary: Readable<ResourceSummary | null> = derived(
    [settingsStore, systemCompatibility, ner.nerStatusRaw],
    ([$settings, $status, $ner]) => deriveResourceSummary($settings, $status, $ner),
  );

  function applySettings(settings: Settings): void {
    settingsStore.set(settings);
    enabled.set(settings.enabled);
    const normalizedModel = runtimeNerModelKey(settings.nerModel);
    modelLabel.set(modelLabelFor(normalizedModel));
  }

  async function probeWasm(): Promise<void> {
    try {
      const response: PiiResultResponse = await chrome.runtime.sendMessage({
        type: 'DETECT_PII',
        payload: { text: 'test', requestId: 'init_check', config: { ner_provider: 'off', ner_enabled: false } },
      } as DetectPiiRequest);
      wasmStatus.set(response?.type === 'PII_RESULT' ? status('Loaded', 'ok') : status('Not loaded', 'danger'));
    } catch {
      wasmStatus.set(status('Not loaded', 'danger'));
    }
  }

  async function fetchSystemCompatibility(): Promise<SystemCompatibilityStatus | null> {
    try {
      const request: GetSystemCompatibilityStatusRequest = { type: 'GET_SYSTEM_COMPATIBILITY_STATUS' };
      const response: SystemCompatibilityStatusResponse = await chrome.runtime.sendMessage(request);
      return response?.type === 'SYSTEM_COMPATIBILITY_STATUS' ? response.payload : null;
    } catch {
      return null;
    }
  }

  /**
   * Ask the page in front of the user how it is attaching to the site.
   *
   * Only the content script knows, and only from the moment a paste asks it.
   * A tab with no content script — an unsupported site, a page loaded before
   * the extension — simply does not answer, which is the same as having
   * nothing to report.
   */
  async function fetchPageProtectionState(): Promise<ComposerMatchState | null> {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (typeof tab?.id !== 'number') return null;
      const request: GetPageProtectionStateRequest = { type: 'GET_PAGE_PROTECTION_STATE' };
      const response: PageProtectionStateResponse = await chrome.tabs.sendMessage(tab.id, request);
      return response?.type === 'PAGE_PROTECTION_STATE' ? response.payload.composerMatch : null;
    } catch {
      return null;
    }
  }

  async function fetchPackStatus(): Promise<CompanySecretsPackStatus | null> {
    try {
      const request: GetCompanySecretsStatusRequest = { type: 'GET_COMPANY_SECRETS_STATUS' };
      const response = await chrome.runtime.sendMessage(request);
      return response?.type === 'COMPANY_SECRETS_STATUS' ? response.payload ?? null : null;
    } catch {
      return null;
    }
  }

  async function init(): Promise<void> {
    const settings = deps.getSettings() ?? await loadSettings();
    deps.onSettingsLoaded(settings);
    await deps.refreshStats();
    void probeWasm();
    packStatus.set(await fetchPackStatus());

    const systemStatus = await fetchSystemCompatibility();
    systemCompatibility.set(systemStatus);
    composerMatch.set(await fetchPageProtectionState());

    const config = currentDetectionConfig(deps.getSettings(), deps.getNerModel());
    if (config.ner_provider === 'off') {
      ner.applyLocalAiOffStatus();
      return;
    }

    if (!shouldAutoWarmLocalAi(deps.getSettings(), systemStatus, ner.lastStatus())) {
      // Resource-unsafe state (warning/critical-override/unknown/known
      // CPU/WASM fallback). Read cached runtime status without warming.
      await ner.refreshNerStatus(config);
      return;
    }

    const warmup = ner.warmUpNer(config);
    await ner.refreshNerStatus(config);
    await warmup.catch(() => undefined);
    await ner.refreshNerStatus(config);
  }

  const model: ProtectionModel = {
    enabled,
    wasmStatus,
    nerStatus: ner.nerStatus,
    cpuFallback: ner.cpuFallback,
    version,
    modelLabel,
    systemCompatibility,
    resourceSummary,
    composerMatch,
    packStatus,
    packPill,
    toggle: () => void deps.saveAndBroadcast({ enabled: !get(enabled) }),
    setEnabled: (value) => deps.saveAndBroadcast({ enabled: value }),
  };

  return {
    model,
    applySettings,
    fetchNerStatus: ner.fetchNerStatus,
    renderNerStatus: ner.renderNerStatus,
    refreshNerStatus: ner.refreshNerStatus,
    warmUpNer: ner.warmUpNer,
    setSystemCompatibility: systemCompatibility.set,
    init,
  };
}
