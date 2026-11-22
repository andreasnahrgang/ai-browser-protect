import { derived, writable, get, type Readable } from 'svelte/store';
import type {
  ComposerMatchState,
  GetPageProtectionStateRequest,
  GetSystemCompatibilityStatusRequest,
  SystemCompatibilityStatus,
} from '../shared/protocol/message-types';
import type { ReplacementMode, Settings } from '../shared/protocol/settings-types';

import {
  GROUP_NAMES,
  GROUP_DEFAULT_ON,
  defaultGroupsEnabled,
  type GroupName,
} from '../shared/protocol/entity-types';
import { asMessage, isNerStatus } from '../shared/protocol/message-validation';
import { sendMessageTyped, sendTabMessageTyped } from '../shared/protocol/runtime-transport';
import {
  readStatus,
  statusFailure,
  statusOk,
  type StatusRead,
} from '../shared/protocol/status-read';
import { isTransientMessagingError } from '../shared/protocol/transient-errors';
import { denyHandlerCaller } from '../shared/protocol/message-authorization';
import {
  DEFAULT_NER_MODEL,
  nerModelDefinitionFor,
  nerModelChoiceValue,
  nerModelChoices,
  runtimeNerModelKey,
} from '../shared/protocol/ner-catalog';
import {
  openImpressum,
  openIssueReport,
  openOptionsPage,
  openPrivacyPolicy,
  openPrivacySupport,
  openSecurityReport,
  openTermsOfUse,
  openVaultOptions,
} from '../shared/project-links';
import { errorMessage } from '../shared/protocol/error-message';
import { createLogger, fireAndForget } from '../shared/logging';
import { loadIdentityVault, VAULT_STORAGE_KEY } from '../shared/persistence/identity-vault';
import {
  normalizeCompanySecretsStatus,
  type CompanySecretsStatus,
} from '../shared/company-secrets/status';
import { COMPANY_SECRET_STORAGE_KEYS } from '../shared/protocol/company-secrets';
import { companySecretsPill } from './popup-company-secrets';
import {
  adoptStorageChange,
  readGuarded,
  StorageReadGuard,
} from '../shared/persistence/storage-read-guard';
import { deriveResourceSummary, type ResourceSummary } from './popup-resource-summary';
import { defaultSelfTestInput, runSelfTest } from './popup-self-test';
import {
  SYSTEM_CHECK_STORAGE_KEY,
  normalizeSystemCheckResult,
} from '../shared/persistence/system-check-storage';
import { clearConversationRecords as clearStoredConversationRecords } from '../shared/persistence/conversation-records';
import {
  clearFeedback as clearFeedbackLog,
  loadFeedbackLog,
  loadSettings,
  SETTINGS_KEY,
} from '../shared/persistence/storage';
import { PageSettingsWriter } from '../shared/persistence/settings-apply';
import { parseSettings } from '../shared/persistence/settings-schema';
import { NerStatusSlice, statusPill } from './popup-ner-status';
import type {
  AppModels,
  CategoriesModel,
  DetectionCategory,
  FeedbackCounts,
  NavigationModel,
  ProtectionModel,
  SettingsModel,
  SelfTestModel,
  StatusPill,
  TabDefinition,
  TabId,
  VaultModel,
} from './view-models';

const logger = createLogger('PG:popup');

const CATEGORY_DESCRIPTIONS: Record<GroupName, string> = {
  Identity: 'Names, usernames',
  Contact: 'Email, phone, address',
  Financial: 'Cards, IBAN, accounts',
  Network: 'IP addresses',
  Location: 'Places and regions',
  Password: 'Secrets and keys',
  Organization: 'Companies and orgs',
  'Low-signal': 'URLs, dates, misc',
  'Company Secrets': 'Company secrets (organization rules)',
};

function categoriesFromSettings(settings: Settings): DetectionCategory[] {
  return GROUP_NAMES.map((group) => ({
    id: group,
    label: group,
    description: CATEGORY_DESCRIPTIONS[group],
    enabled: settings.groupsEnabled[group],
    defaultEnabled: GROUP_DEFAULT_ON[group],
  }));
}

/**
 * A read-only view of one settings field. The popup renders settings in several
 * cards, and every one of them follows `settingsStore`, so a new setting is one
 * slice here rather than a writable that every apply path has to remember.
 */
function settingsSlice<T>(
  settingsStore: Readable<Settings | null>,
  pick: (settings: Settings) => T,
  fallback: T,
): Readable<T> {
  return derived(settingsStore, ($settings) => ($settings ? pick($settings) : fallback));
}

/**
 * Owns the popup's settings, stats and slice wiring, and exposes the per-tab
 * slices the page reads. Local AI state lives in {@link NerStatusSlice}; every
 * store mutation and every background round-trip still goes through this class
 * so the slices stay a view over one owner.
 */
export class PopupModelStore implements AppModels {
  readonly loadError = writable<string | null>(null);
  readonly saveError = writable<string | null>(null);
  readonly activeTab = writable<TabId>('protect');
  /**
   * The one settings snapshot the popup renders. Every settings-backed store
   * below is a slice of it; nothing else writes those values.
   */
  readonly settingsStore = writable<Settings | null>(null);
  readonly enabled = settingsSlice(this.settingsStore, (settings) => settings.enabled, true);
  readonly wasmStatus = writable<StatusPill>(statusPill('Loading...', 'muted'));
  /** Latest content-free Company Secrets state; null before the first read. */
  readonly companySecretsStatus = writable<CompanySecretsStatus | null>(null);
  readonly companySecrets = derived(this.companySecretsStatus, ($status) =>
    companySecretsPill($status),
  );
  readonly version = writable(
    typeof chrome !== 'undefined' ? chrome.runtime.getManifest().version : '',
  );
  readonly systemCompatibility = writable<SystemCompatibilityStatus | null>(null);
  readonly composerMatch = writable<ComposerMatchState | null>(null);
  readonly lastStatusError = writable<string | null>(null);
  /** Local AI status slice; the public mirrors below keep the store flat. */
  readonly ner = new NerStatusSlice(() => this.currentSettings);
  readonly nerStatus = this.ner.status;
  readonly cpuFallback = this.ner.cpuFallback;
  readonly resourceSummary: Readable<ResourceSummary | null> = derived(
    [this.settingsStore, this.systemCompatibility, this.ner.raw],
    ([$settings, $status, $ner]) => deriveResourceSummary($settings, $status, $ner),
  );
  /**
   * The runtime reports which model actually loaded; until it does, the label
   * describes the model the settings select. Both come from the catalog, so the
   * popup never keeps its own key → label map.
   */
  readonly modelLabel = derived(
    [this.ner.modelLabel, this.settingsStore],
    ([$runtimeLabel, $settings]) =>
      $runtimeLabel ||
      ($settings ? nerModelDefinitionFor(runtimeNerModelKey($settings.nerModel)).label : ''),
  );

  readonly categoryRows = settingsSlice(this.settingsStore, categoriesFromSettings, []);
  readonly enabledCount = derived(
    this.categoryRows,
    ($categories) => $categories.filter((category) => category.enabled).length,
  );
  readonly sensitivityMode = settingsSlice(
    this.settingsStore,
    (settings) => settings.sensitivityMode,
    'global',
  );

  readonly vaultEnabled = settingsSlice(
    this.settingsStore,
    (settings) => settings.identityVaultEnabled,
    true,
  );
  readonly replacementMode = settingsSlice<ReplacementMode>(
    this.settingsStore,
    (settings) => settings.defaultReplacementMode,
    'placeholder',
  );
  readonly savedIdentityCount = writable(0);

  readonly testSample = writable(defaultSelfTestInput());
  readonly isRunning = writable(false);
  readonly selfTestResult = writable('');
  readonly feedbackCounts = writable<FeedbackCounts>({ corrections: 0, allowlisted: 0 });

  readonly sensitivity = settingsSlice(
    this.settingsStore,
    (settings) => settings.globalSensitivityPosition,
    0.5,
  );
  readonly debug = settingsSlice(this.settingsStore, (settings) => settings.debug, false);
  readonly clipboardInterceptEnabled = settingsSlice(
    this.settingsStore,
    (settings) => settings.clipboardInterceptEnabled,
    true,
  );
  readonly nerModel = settingsSlice(
    this.settingsStore,
    (settings) => runtimeNerModelKey(settings.nerModel),
    DEFAULT_NER_MODEL,
  );
  readonly nerModelChoice = settingsSlice(
    this.settingsStore,
    (settings) =>
      nerModelChoiceValue(runtimeNerModelKey(settings.nerModel), settings.nerWebGpuDtype),
    nerModelChoiceValue(DEFAULT_NER_MODEL, undefined),
  );

  private currentSettings: Settings | null = null;
  // A settings change observed before the initial read resolves must win over
  // that read, which was started from an older snapshot.
  private readonly settingsReadGuard = new StorageReadGuard();
  // Same rule for the background-owned system-check record and the in-flight
  // status GET that competes with it.
  private readonly systemCheckReadGuard = new StorageReadGuard();
  private readonly settingsWriter = new PageSettingsWriter({
    logger,
    apply: (settings) => this.applySettings(settings),
    setSaveError: (error) => this.saveError.set(error),
    afterSave: () => this.refreshStats(),
  });

  /** Settles when the constructor's first load finishes; it never rejects. */
  readonly ready: Promise<void>;

  constructor() {
    this.registerRuntimeListeners();
    this.ready = this.init().catch((err) => {
      logger.error('initial load failed:', err);
      this.loadError.set(errorMessage(err));
    });
  }

  readonly toggle = (): Promise<StatusRead<void>> =>
    this.settingsWriter.commit({ enabled: !get(this.enabled) });

  readonly setEnabled = (value: boolean): Promise<StatusRead<void>> =>
    this.settingsWriter.commit({ enabled: value });

  readonly toggleCategory = (categoryId: GroupName): Promise<StatusRead<void>> => {
    const enabled =
      get(this.categoryRows).find((category) => category.id === categoryId)?.enabled ?? false;
    return this.setCategoryEnabled(categoryId, !enabled);
  };

  readonly setCategoryEnabled = (
    categoryId: GroupName,
    value: boolean,
  ): Promise<StatusRead<void>> =>
    this.settingsWriter.commit({ groupsEnabled: this.updateCategoryLocal(categoryId, value) });

  readonly restoreDefaults = (): Promise<StatusRead<void>> =>
    this.settingsWriter.commit({ groupsEnabled: defaultGroupsEnabled() });

  readonly clearConversationRecords = async (): Promise<void> => {
    await clearStoredConversationRecords();
    await this.refreshStats();
  };

  readonly setVaultEnabled = (value: boolean): Promise<StatusRead<void>> =>
    this.settingsWriter.commit({ identityVaultEnabled: value });

  readonly setDefaultReplacementMode = (mode: ReplacementMode): Promise<StatusRead<void>> =>
    this.settingsWriter.commit({ defaultReplacementMode: mode });

  readonly clearFeedback = async (): Promise<void> => {
    try {
      await clearFeedbackLog();
    } catch (err) {
      logger.error('feedback clear failed:', err);
      this.saveError.set(errorMessage(err));
    }
    await this.refreshStats();
  };

  readonly setGlobalSensitivity = (value: number): Promise<StatusRead<void>> =>
    this.settingsWriter.commit({ globalSensitivityPosition: value });

  readonly setDebug = (enabled: boolean): Promise<StatusRead<void>> =>
    this.settingsWriter.commit({ debug: enabled });

  readonly setClipboardInterceptEnabled = (enabled: boolean): Promise<StatusRead<void>> =>
    this.settingsWriter.commit({ clipboardInterceptEnabled: enabled });

  /**
   * Read the background's content-free Company Secrets status. A failure is
   * quiet: the popup still works without the line, and the options page is the
   * place an administrator goes to diagnose a missing host.
   */
  readonly refreshCompanySecrets = async (): Promise<void> => {
    const result = await readStatus(
      'Company secrets',
      () => sendMessageTyped({ type: 'GET_COMPANY_SECRETS_STATUS' }),
      (reply) => reply.payload,
      logger,
    );
    if (result.ok) {
      this.companySecretsStatus.set(normalizeCompanySecretsStatus(result.value.status));
    } else {
      logger.debug('Company secrets status unavailable:', result.error);
    }
  };

  readonly setNerModelChoice = (value: string): Promise<StatusRead<void>> =>
    this.settingsWriter.commitNerModelChoice(value, async () => {
      this.ner.beginLoad();
      if (!(await this.ner.warmUp())) await this.ner.refresh();
    });

  private registerRuntimeListeners(): void {
    if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener((rawMessage: unknown, sender) => {
        const message = asMessage(rawMessage, logger);
        if (message?.type === 'NER_STATUS_CHANGED' && isNerStatus(message.payload)) {
          // The status pill reflects Local AI state, so only the detection
          // offscreen document may push it; extension pages and content
          // scripts share this channel.
          if (denyHandlerCaller('popup', message.type, sender, logger.warn)) return false;
          this.ner.apply(message.payload);
        }
        return false;
      });
    }

    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        if (
          adoptStorageChange(
            changes[SETTINGS_KEY],
            this.settingsReadGuard,
            parseSettings,
            (settings) => this.applySettings(settings),
          )
        ) {
          void fireAndForget(this.refreshStats(), 'stats refresh after settings change', logger);
        }
        if (changes[VAULT_STORAGE_KEY]) {
          void fireAndForget(this.refreshStats(), 'stats refresh after vault change', logger);
        }
        if (changes[SYSTEM_CHECK_STORAGE_KEY]) {
          adoptStorageChange(
            changes[SYSTEM_CHECK_STORAGE_KEY],
            this.systemCheckReadGuard,
            normalizeSystemCheckResult,
            (status) => this.systemCompatibility.set(status),
          );
        }
        if (changes[COMPANY_SECRET_STORAGE_KEYS.STATUS]) {
          const next = changes[COMPANY_SECRET_STORAGE_KEYS.STATUS].newValue;
          this.companySecretsStatus.set(
            next === undefined ? null : normalizeCompanySecretsStatus(next),
          );
        }
      });
    }
  }

  private applySettings(settings: Settings): void {
    this.currentSettings = settings;
    this.settingsStore.set(settings);
  }

  /**
   * Refresh the counters derived from storage. Best-effort by contract: this
   * runs from storage listeners and event handlers that cannot await, and the
   * counters are informational, so a rejected storage read must not surface as
   * an unhandled rejection.
   */
  private async refreshStats(): Promise<void> {
    try {
      const [feedback, vault] = await Promise.all([loadFeedbackLog(), loadIdentityVault()]);
      this.feedbackCounts.set({
        corrections: feedback.length,
        allowlisted: this.currentSettings?.allowlist.length ?? 0,
      });
      this.savedIdentityCount.set(vault.records.length);
    } catch (err) {
      logger.error('stats refresh failed:', err);
    }
  }

  /**
   * Read whether the offscreen engine is loaded. The background answers
   * "not loaded" without opening a document, so opening the popup does not
   * load the WASM engine just to describe it.
   */
  private async refreshWasmStatus(): Promise<void> {
    const result = await readStatus(
      'WASM status',
      () => sendMessageTyped({ type: 'GET_WASM_STATUS' }),
      (reply) => reply.payload,
      logger,
    );
    if (!result.ok) {
      this.wasmStatus.set(statusPill('Not loaded', 'danger', result.error));
      return;
    }
    const { loaded } = result.value;
    this.wasmStatus.set(
      loaded
        ? statusPill('Loaded', 'ok')
        : statusPill('Not loaded', 'muted', 'No detection has run since the extension started.'),
    );
  }

  private async fetchSystemCompatibility(): Promise<StatusRead<SystemCompatibilityStatus>> {
    const request: GetSystemCompatibilityStatusRequest = {
      type: 'GET_SYSTEM_COMPATIBILITY_STATUS',
    };
    return readStatus(
      'System compatibility',
      () => sendMessageTyped(request),
      (reply) => reply.payload,
      logger,
    );
  }

  /**
   * Ask the page in front of the user how it is attaching to the site.
   *
   * Only the content script knows, and only from the moment a paste asks it.
   * A tab with no content script — an unsupported site, a page loaded before
   * the extension — simply does not answer, which is the same as having
   * nothing to report.
   */
  private async fetchPageProtectionState(): Promise<StatusRead<ComposerMatchState | null>> {
    let tabId: number;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (typeof tab?.id !== 'number') return statusOk(null);
      tabId = tab.id;
    } catch (err) {
      logger.debug('Page protection state failed:', err);
      return statusFailure(errorMessage(err));
    }

    const request: GetPageProtectionStateRequest = { type: 'GET_PAGE_PROTECTION_STATE' };
    const result = await readStatus(
      'Page protection state',
      () => sendTabMessageTyped(tabId, request),
      (reply) => reply.payload.composerMatch,
      logger,
    );
    // A tab with no content script never answers; that is "nothing to report",
    // not a status-read failure the popup should surface.
    if (!result.ok && isTransientMessagingError(result.error)) return statusOk(null);
    return result;
  }

  private async loadStoredSettings(): Promise<void> {
    await readGuarded(this.settingsReadGuard, loadSettings, (settings) =>
      this.applySettings(settings),
    );
    await this.refreshStats();
  }

  /**
   * Read the background-owned runtime state and return the system status the
   * Local AI warm-up gate needs.
   */
  private async loadRuntimeState(): Promise<SystemCompatibilityStatus | null> {
    void fireAndForget(this.refreshWasmStatus(), 'WASM status', logger);

    const systemSnapshot = this.systemCheckReadGuard.snapshot();
    const system = await this.fetchSystemCompatibility();
    // A record the listener adopted while this GET was in flight is newer than
    // the reply, so the reply must not overwrite it and the warm-up gate reads
    // the adopted record instead. The page-protection read below still belongs
    // to this open: it has nothing to do with the system record.
    const replyIsStale = !this.systemCheckReadGuard.unchangedSince(systemSnapshot);
    if (!replyIsStale) {
      if (system.ok) {
        this.systemCompatibility.set(system.value);
      } else {
        this.systemCompatibility.set(null);
        this.lastStatusError.set(`System compatibility could not be read: ${system.error}`);
      }
    }

    const page = await this.fetchPageProtectionState();
    if (page.ok) {
      this.composerMatch.set(page.value);
    } else {
      this.composerMatch.set(null);
      this.lastStatusError.set(`Page protection state could not be read: ${page.error}`);
    }

    if (replyIsStale) return get(this.systemCompatibility);
    return system.ok ? system.value : null;
  }

  private async init(): Promise<void> {
    await this.loadStoredSettings();
    const [systemStatus] = await Promise.all([
      this.loadRuntimeState(),
      this.refreshCompanySecrets(),
    ]);
    await this.ner.load(this.currentSettings, systemStatus);
  }

  private updateCategoryLocal(categoryId: GroupName, value: boolean): Record<GroupName, boolean> {
    const base = this.currentSettings?.groupsEnabled ?? defaultGroupsEnabled();
    return { ...base, [categoryId]: value };
  }

  readonly runSelfTest = (): Promise<void> =>
    runSelfTest({
      testSample: this.testSample,
      isRunning: this.isRunning,
      selfTestResult: this.selfTestResult,
      beginDetection: () => this.ner.beginLoad(),
      applySettings: (settings) => this.applySettings(settings),
      // The self-test crosses a message boundary, so it sends caller intent and
      // lets the background resolve thresholds from the same persisted settings.
      detectionConfig: () => this.ner.config(),
      applyNerStatus: (statusValue) => this.ner.apply(statusValue),
      describeNer: (statusValue) => this.ner.describe(statusValue),
      refreshStats: () => this.refreshStats(),
    });

  /**
   * Everything the popup UI reads, grouped by the card that reads it.
   *
   * Each group is declared once against its interface, so a field the store
   * no longer has fails to compile here rather than quietly vanishing from a
   * parallel forwarding list.
   */
  readonly navigation: NavigationModel = {
    activeTab: this.activeTab,
    setActiveTab: this.activeTab.set,
  };

  readonly protection: ProtectionModel = {
    enabled: this.enabled,
    wasmStatus: this.wasmStatus,
    nerStatus: this.nerStatus,
    companySecrets: this.companySecrets,
    cpuFallback: this.cpuFallback,
    version: this.version,
    modelLabel: this.modelLabel,
    systemCompatibility: this.systemCompatibility,
    resourceSummary: this.resourceSummary,
    composerMatch: this.composerMatch,
    lastStatusError: this.lastStatusError,
    toggle: this.toggle,
    setEnabled: this.setEnabled,
  };

  readonly categories: CategoriesModel = {
    categories: this.categoryRows,
    enabledCount: this.enabledCount,
    sensitivityMode: this.sensitivityMode,
    toggleCategory: this.toggleCategory,
    setCategoryEnabled: this.setCategoryEnabled,
    restoreDefaults: this.restoreDefaults,
  };

  readonly vault: VaultModel = {
    vaultEnabled: this.vaultEnabled,
    replacementMode: this.replacementMode,
    savedIdentityCount: this.savedIdentityCount,
    clearConversationRecords: this.clearConversationRecords,
    openVaultOptions,
    setVaultEnabled: this.setVaultEnabled,
    setDefaultReplacementMode: this.setDefaultReplacementMode,
  };

  readonly selfTest: SelfTestModel = {
    testSample: this.testSample,
    isRunning: this.isRunning,
    selfTestResult: this.selfTestResult,
    feedbackCounts: this.feedbackCounts,
    runSelfTest: this.runSelfTest,
    clearFeedback: this.clearFeedback,
  };

  readonly settings: SettingsModel = {
    sensitivity: this.sensitivity,
    debug: this.debug,
    clipboardInterceptEnabled: this.clipboardInterceptEnabled,
    nerModel: this.nerModel,
    nerModelChoice: this.nerModelChoice,
    nerModelChoices: nerModelChoices(),
    openOptions: openOptionsPage,
    openIssueReport,
    openSecurityReport,
    openPrivacySupport,
    openPrivacyPolicy,
    openTermsOfUse,
    openImpressum,
    setGlobalSensitivity: this.setGlobalSensitivity,
    setDebug: this.setDebug,
    setClipboardInterceptEnabled: this.setClipboardInterceptEnabled,
    setNerModelChoice: this.setNerModelChoice,
  };
}

export const tabs: TabDefinition[] = [
  { id: 'protect', label: 'Protect' },
  { id: 'detect', label: 'Detect' },
  { id: 'test', label: 'Self-test' },
  { id: 'settings', label: 'Settings' },
];

/** Build the store whose per-tab slices `App.svelte` renders. */
export function createAppModels(): PopupModelStore {
  return new PopupModelStore();
}
