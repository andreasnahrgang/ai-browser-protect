import { get, writable, type Writable } from 'svelte/store';
import type { DetectionOptions, NerModelKey, Settings } from '../../shared/message-types';
import {
  nerModelChoices,
  nerModelChoiceValue,
  parseNerModelChoice,
  runtimeNerModelKey,
  type NerModelChoice,
} from '../../shared/constants';
import { packagedTermsUrl, PUBLIC_PROJECT_LINKS } from '../../shared/project-links';
import { saveSettings } from '../../shared/storage';
import { currentDetectionConfig } from './detection-config';
import { status, type StatusPill } from './status-pill';

export type SettingsModel = {
  minConfidence: Writable<number>;
  debug: Writable<boolean>;
  clipboardInterceptEnabled: Writable<boolean>;
  nerModel: Writable<NerModelKey>;
  nerModelChoice: Writable<string>;
  nerModelChoices: readonly NerModelChoice[];
  openOptions: () => void;
  openIssueReport: () => void;
  openSecurityReport: () => void;
  openPrivacySupport: () => void;
  openPrivacyPolicy: () => void;
  openTermsOfUse: () => void;
  openImpressum: () => void;
  setMinConfidence: (value: number) => Promise<void>;
  setDebug: (enabled: boolean) => Promise<void>;
  setClipboardInterceptEnabled: (enabled: boolean) => Promise<void>;
  setNerModelChoice: (value: string) => Promise<void>;
};

export type SettingsModelKit = {
  model: SettingsModel;
  applySettings: (settings: Settings) => void;
};

function openExternalUrl(url: string): void {
  void chrome.tabs.create({ url });
}

export function createSettingsModel(deps: {
  getSettings: () => Settings | null;
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
  warmUpNer: (config?: DetectionOptions) => Promise<void>;
  refreshNerStatus: (config?: DetectionOptions) => Promise<void>;
  nerStatus: Writable<StatusPill>;
  cpuFallback: Writable<boolean>;
}): SettingsModelKit {
  const minConfidence = writable(0.5);
  const debug = writable(false);
  const clipboardInterceptEnabled = writable(true);
  const nerModel = writable<NerModelKey>('bardsai');
  const nerModelChoice = writable<string>(nerModelChoiceValue('bardsai', undefined));

  function applySettings(settings: Settings): void {
    minConfidence.set(settings.minConfidence);
    debug.set(settings.debug);
    clipboardInterceptEnabled.set(settings.clipboardInterceptEnabled);
    const normalizedModel = runtimeNerModelKey(settings.nerModel);
    nerModel.set(normalizedModel);
    nerModelChoice.set(nerModelChoiceValue(normalizedModel, settings.nerWebGpuDtype));
  }

  const model: SettingsModel = {
    minConfidence,
    debug,
    clipboardInterceptEnabled,
    nerModel,
    nerModelChoice,
    nerModelChoices: nerModelChoices(),
    openOptions: () => chrome.runtime.openOptionsPage(),
    openIssueReport: () => openExternalUrl(PUBLIC_PROJECT_LINKS.newIssue),
    openSecurityReport: () => openExternalUrl(PUBLIC_PROJECT_LINKS.security),
    openPrivacySupport: () => openExternalUrl(PUBLIC_PROJECT_LINKS.support),
    openPrivacyPolicy: () => openExternalUrl(PUBLIC_PROJECT_LINKS.privacy),
    openTermsOfUse: () => openExternalUrl(packagedTermsUrl()),
    openImpressum: () => openExternalUrl(PUBLIC_PROJECT_LINKS.impressum),
    setMinConfidence: (value) => deps.saveAndBroadcast({ minConfidence: value }),
    setDebug: async (value) => { await saveSettings({ debug: value }); debug.set(value); },
    setClipboardInterceptEnabled: (value) => deps.saveAndBroadcast({ clipboardInterceptEnabled: value }),
    setNerModelChoice: async (value) => {
      const parsed = parseNerModelChoice(value);
      const patch: Partial<Settings> = { nerModel: runtimeNerModelKey(parsed.nerModel) };
      if (parsed.nerWebGpuDtype) patch.nerWebGpuDtype = parsed.nerWebGpuDtype;
      await deps.saveAndBroadcast(patch);
      const config = currentDetectionConfig(deps.getSettings(), get(nerModel));
      deps.nerStatus.set(status('Loading...', 'muted'));
      deps.cpuFallback.set(false);
      await deps.warmUpNer(config).catch(() => undefined);
      await deps.refreshNerStatus(config);
    },
  };

  return { model, applySettings };
}
