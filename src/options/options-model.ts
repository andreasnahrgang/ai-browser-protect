import { writable } from 'svelte/store';
import type {
  Message,
  ReplyFor,
  RequestReplyMap,
  RuntimeRequestType,
  SystemCompatibilityStatus,
} from '../shared/protocol/message-types';
import type {
  BlocklistEntry,
  CancelDetectionBehavior,
  LocalAiUnloadTimeoutMs,
  ReplacementMode,
  Settings,
} from '../shared/protocol/settings-types';

import { GROUP_NAMES, type EntityType, type GroupName } from '../shared/protocol/entity-types';
import { isBackgroundOperationError, sendMessageTyped } from '../shared/protocol/runtime-transport';
import {
  readStatus,
  statusFailure,
  statusOk,
  type StatusRead,
} from '../shared/protocol/status-read';
import { isNerFailureState } from '../shared/protocol/ner-runtime-state';
import { errorMessage } from '../shared/protocol/error-message';
import { createLogger } from '../shared/logging';
import {
  allowlistConflictMessage,
  appendAllowlistEntry,
  findConflictingPattern,
} from '../shared/detection/list-conflicts';
import {
  type IdentityRecord,
  type IdentityVaultData,
  applyRecordDelete,
  applyRecordPatch,
  emptyVaultData,
  loadIdentityVault,
  mergeImportedVaultRecords,
  parseIdentityVault,
  recordsByRecency,
  removeVaultRecord as removeVaultRecordFromStorage,
  removeVaultRecordsFromStorage,
  saveIdentityVault,
  VAULT_STORAGE_KEY,
} from '../shared/persistence/identity-vault';
import { detectionOptionsFromSettings } from '../shared/detection/detection-config';
import { loadSettings, SETTINGS_KEY } from '../shared/persistence/storage';
import {
  normalizeCompanySecretsStatus,
  type CompanySecretsStatus,
} from '../shared/company-secrets/status';
import {
  COMPANY_SECRET_STORAGE_KEYS,
  type CompanySecretsRuleSummary,
} from '../shared/protocol/company-secrets';
import { PageSettingsWriter } from '../shared/persistence/settings-apply';
import { parseSettings } from '../shared/persistence/settings-schema';
import {
  adoptStorageChange,
  readGuarded,
  StorageReadGuard,
} from '../shared/persistence/storage-read-guard';
import {
  clearSystemCheckResult,
  loadSystemCheckResult,
  normalizeSystemCheckResult,
  saveSystemCheckResult,
  SYSTEM_CHECK_STORAGE_KEY,
} from '../shared/persistence/system-check-storage';
import {
  buildDebugSystemCheckResult,
  debugScenarioSettingsPatch,
  type DebugSystemCheckScenario,
} from './debug-scenarios';
import { showOptionsConfirm, type OptionsConfirm } from './options-confirm-dialog';
import { downloadVaultExport } from './vault-download';
import { parseVaultFile } from './vault-file';

const NO_VALUE: StatusRead<void> = statusOk(undefined);

const logger = createLogger('PG:options');

/**
 * Shown when a System Compatibility action could not reach the background.
 * `chrome.runtime.sendMessage` rejects when the service worker was reloaded or
 * torn down mid-request, and the click that triggered it has nowhere to throw.
 */
const BACKGROUND_UNREACHABLE =
  'Could not reach the extension service. Reload the options page and try again.';

/** Requests whose replies both update the cached system compatibility status. */
type SystemCheckActionType =
  'SET_LOCAL_AI_DETECTION' | 'RE_RUN_SYSTEM_CHECK' | 'APPLY_CRITICAL_RECOMMENDATION';

export function createOptionsModel(confirmAction?: OptionsConfirm): OptionsModelStore {
  return new OptionsModelStore(confirmAction);
}

/** True when the background messaging API exists in this context. */
function hasBackgroundMessaging(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.sendMessage);
}

/** Local AI load progress the options page drives; narrower than the runtime
 *  NER status, which can also be `unavailable` or off. */
export type LocalAiWarmupState = 'idle' | 'loading' | 'ready' | 'failed';

export interface VaultImportSummary {
  imported: number;
}

export interface VaultCleanupSummary {
  removed: number;
}

/**
 * Holds the options page's stores and the mutators that persist through the
 * shared settings/vault helpers. The class is the whole public surface: the
 * page gets it through {@link createOptionsModel} with no forwarding layer, so
 * a new setter is one declaration.
 *
 * Delegation rule: a user action that only changes settings is a thin `set*`
 * method that commits through {@link settingsWriter}; actions with additional
 * effects (background messaging, post-save local-AI warmup, diagnostics) are
 * named methods that perform that work themselves. File I/O lives in
 * `vault-file.ts`/`vault-download.ts` and the confirmation dialog is injected,
 * so this class decides and persists rather than touching the document.
 * Components read the stores but never write them — every change goes through
 * a method here, so validation and persistence cannot be skipped.
 *
 * Binding protocol: public mutators are arrow-function fields, like
 * `PopupModelStore`. The page hands them straight to components
 * (`setDebug={model.setDebug}`), so an extracted reference must keep its
 * receiver. Private helpers stay prototype methods because they are only
 * called through `this` from these fields.
 */
export class OptionsModelStore {
  readonly settings = writable<Settings | null>(null);
  readonly loadError = writable<string | null>(null);
  readonly saveError = writable<string | null>(null);
  readonly vaultRecords = writable<IdentityRecord[]>([]);
  readonly systemCompatibility = writable<SystemCompatibilityStatus | null>(null);
  readonly companySecretsStatus = writable<CompanySecretsStatus | null>(null);
  readonly companySecretsRules = writable<CompanySecretsRuleSummary[]>([]);
  /** Why the Company Secrets card could not reach the background, if it couldn't. */
  readonly companySecretsError = writable<string | null>(null);
  readonly localAiWarmupState = writable<LocalAiWarmupState>('idle');
  /** Why the last System Compatibility action did not take effect, if it didn't. */
  readonly compatibilityError = writable<string | null>(null);
  readonly groupNames = GROUP_NAMES;

  private currentSettings: Settings | null = null;
  private currentSystemCompatibility: SystemCompatibilityStatus | null = null;
  private currentVault: IdentityVaultData = emptyVaultData();
  /** Injected so every destructive options action asks the same way. */
  readonly confirmAction: OptionsConfirm;
  // One guard per key: a change to either store that lands before the initial
  // read resolves must win over that read's older snapshot.
  private readonly settingsReadGuard = new StorageReadGuard();
  private readonly vaultReadGuard = new StorageReadGuard();
  private readonly systemCheckReadGuard = new StorageReadGuard();
  private readonly settingsWriter = new PageSettingsWriter({
    logger,
    apply: (settings) => this.applySettings(settings),
    setSaveError: (error) => this.saveError.set(error),
  });

  /** Settles when the constructor's first load finishes; it never rejects. */
  readonly ready: Promise<void>;

  constructor(confirmAction: OptionsConfirm = showOptionsConfirm) {
    this.confirmAction = confirmAction;
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        adoptStorageChange(
          changes[SETTINGS_KEY],
          this.settingsReadGuard,
          parseSettings,
          (settings) => this.applySettings(settings),
        );
        adoptStorageChange(
          changes[VAULT_STORAGE_KEY],
          this.vaultReadGuard,
          parseIdentityVault,
          (vault) => this.applyVault(vault),
        );
        // The background writes the system-check record when a check reruns or
        // a Local AI transition lands; following it keeps an open card in step
        // without asking the background for a fresh read.
        adoptStorageChange(
          changes[SYSTEM_CHECK_STORAGE_KEY],
          this.systemCheckReadGuard,
          normalizeSystemCheckResult,
          (status) => this.applySystemCompatibility(status),
        );
        if (changes[COMPANY_SECRET_STORAGE_KEYS.STATUS]) {
          const next = changes[COMPANY_SECRET_STORAGE_KEYS.STATUS].newValue;
          this.companySecretsStatus.set(
            next === undefined ? null : normalizeCompanySecretsStatus(next),
          );
        }
      });
    }

    this.ready = this.init().catch((err) => {
      logger.error('initial load failed:', err);
      this.loadError.set(errorMessage(err));
    });
  }

  private applySettings(next: Settings): void {
    this.currentSettings = next;
    this.settings.set(next);
  }

  private applyVault(next: IdentityVaultData): void {
    this.currentVault = next;
    this.vaultRecords.set(recordsByRecency(next));
  }

  private applySystemCompatibility(next: SystemCompatibilityStatus | null): void {
    this.currentSystemCompatibility = next;
    this.systemCompatibility.set(next);
  }

  /**
   * The loaded settings for a mutation, or the failure to return while the
   * first load is still in flight. Mutating before it lands would write
   * defaults over the user's stored lists.
   */
  private requireSettings(): StatusRead<Settings> {
    if (this.currentSettings) return statusOk(this.currentSettings);
    return statusFailure('Settings are still loading — try again.');
  }

  /**
   * Run one vault mutation as snapshot → mutate → write, restoring the
   * in-memory snapshot when the write rejects. Returns the error message, or
   * null after the vault is re-applied on success.
   */
  private async commitVaultWrite(
    operation: string,
    mutate: () => void,
    write: () => Promise<void>,
  ): Promise<string | null> {
    const previous = structuredClone(this.currentVault);
    mutate();
    try {
      await write();
    } catch (err) {
      logger.error(`${operation} failed:`, err);
      this.applyVault(previous);
      return errorMessage(err);
    }
    this.applyVault(this.currentVault);
    return null;
  }

  /**
   * Send a request from an options-page action and turn a rejection into
   * `null`. Every such action is driven by a DOM event handler, so a rejected
   * promise would surface only as an unhandled rejection; the caller instead
   * reports that the background did not answer through its own store.
   */
  private async sendBackground<T extends RuntimeRequestType>(
    request: Extract<Message, { type: T }>,
  ): Promise<ReplyFor<T> | null> {
    try {
      return await sendMessageTyped(request);
    } catch (err) {
      logger.error(`background ${(request as Message).type} failed:`, err);
      return null;
    }
  }

  /**
   * Send one system-check action and publish the status it answers with.
   * Enabling/disabling Local AI, re-running the check and applying the critical
   * recommendation share one reply contract, so the unreachable/refused
   * handling lives here rather than once per action. Returns the applied reply,
   * or null when the failure was already reported through `compatibilityError`.
   */
  private async applySystemCheckAction<T extends SystemCheckActionType>(
    request: Extract<Message, { type: T }>,
  ): Promise<RequestReplyMap[T] | null> {
    const response = await this.sendBackground(request);
    if (response === null) {
      this.compatibilityError.set(BACKGROUND_UNREACHABLE);
      return null;
    }
    if (isBackgroundOperationError(response)) {
      this.compatibilityError.set(response.error);
      return null;
    }
    this.applySystemCompatibility(response.payload);
    return response;
  }

  /**
   * Re-read settings after the background persisted a change on its own.
   * Failures leave the in-memory snapshot in place; they are not worth an
   * error banner, but they must not become an unhandled rejection either.
   */
  private async reloadSettings(): Promise<void> {
    try {
      this.applySettings(await loadSettings());
    } catch (err) {
      logger.error('settings reload failed:', err);
    }
  }

  private async loadSystemCompatibility(): Promise<void> {
    if (!hasBackgroundMessaging()) return;
    const snapshot = this.systemCheckReadGuard.snapshot();
    const result = await readStatus(
      'System compatibility',
      () => sendMessageTyped({ type: 'GET_SYSTEM_COMPATIBILITY_STATUS' }),
      (reply) => reply.payload,
      logger,
    );
    // A failed read keeps the last known status instead of clearing it; the
    // consumed error text is in the read's debug log, so an unreachable
    // background no longer looks like a system check that never ran. A record
    // the listener adopted while this read was in flight is newer than the
    // reply, so it is kept.
    if (result.ok && this.systemCheckReadGuard.unchangedSince(snapshot)) {
      this.applySystemCompatibility(result.value);
    }
  }

  private async warmUpLocalAi(): Promise<void> {
    if (!this.currentSettings || !hasBackgroundMessaging()) return;
    this.localAiWarmupState.set('loading');
    const response = await this.sendBackground({
      type: 'WARM_UP_LOCAL_AI',
      payload: {
        config: detectionOptionsFromSettings(this.currentSettings),
      },
    });
    const failed =
      response === null ||
      isBackgroundOperationError(response) ||
      isNerFailureState(response.payload.state);
    this.localAiWarmupState.set(failed ? 'failed' : 'ready');
    // Background may have flipped nerProvider to 'off' and recorded a load
    // failure; reflect that here so the retry path becomes visible.
    await this.loadSystemCompatibility();
    await this.reloadSettings();
  }

  readonly setLocalAiDetection = async (enabled: boolean): Promise<void> => {
    if (enabled && this.currentSystemCompatibility?.tier === 'critical') {
      const confirmed = await this.confirmAction({
        title: 'Re-enable Local AI detection?',
        body: 'Local AI detection can consume substantial memory on systems with critical browser-reported memory. Re-enable it only if you accept the risk of browser slowdown or instability.',
        confirmLabel: 'Re-enable',
        cancelLabel: 'Cancel',
      });
      if (!confirmed) return;
    }

    this.compatibilityError.set(null);
    this.localAiWarmupState.set('idle');
    // The background owns this transition end to end: it persists the provider
    // change, records the matching system-check state, and releases the loaded
    // pipeline. A local write here would apply only the settings half and
    // diverge from that record, so an unreachable background is reported
    // rather than half-applied.
    const applied = await this.applySystemCheckAction({
      type: 'SET_LOCAL_AI_DETECTION',
      payload: { enabled },
    });
    if (!applied) return;
    await this.reloadSettings();

    if (enabled) await this.warmUpLocalAi();
  };

  readonly retryLocalAi = async (): Promise<void> => {
    await this.setLocalAiDetection(true);
  };

  readonly rerunSystemCheck = async (): Promise<void> => {
    if (!hasBackgroundMessaging()) return;
    this.compatibilityError.set(null);
    const rerun = await this.applySystemCheckAction({ type: 'RE_RUN_SYSTEM_CHECK' });
    if (!rerun) return;

    if (rerun.pendingCriticalRecommendation) {
      const confirmed = await this.confirmAction({
        title: 'Disable Local AI detection?',
        body: 'The system check now reports critical browser-reported memory. Turning Local AI detection off keeps pattern detection active and avoids exhausting browser resources.',
        confirmLabel: 'Disable Local AI',
        cancelLabel: 'Keep enabled',
      });
      await this.applySystemCheckAction({
        type: 'APPLY_CRITICAL_RECOMMENDATION',
        payload: { accepted: confirmed },
      });
      if (confirmed) await this.reloadSettings();
    }
  };

  readonly setNerModelChoice = async (value: string): Promise<void> => {
    // Switching the artifact reloads the model right away so load progress and
    // failures surface here, not on the next paste; the writer only runs the
    // reload after the save landed.
    await this.settingsWriter.commitNerModelChoice(value, async () => {
      if (this.currentSettings?.nerProvider !== 'off') await this.warmUpLocalAi();
    });
  };

  readonly setGroupSensitivity = async (group: GroupName, value: number): Promise<void> => {
    const base = this.currentSettings?.groupSensitivityPositions ?? {};
    await this.settingsWriter.commit({ groupSensitivityPositions: { ...base, [group]: value } });
  };

  readonly setLocalAiUnloadTimeoutMs = async (value: LocalAiUnloadTimeoutMs): Promise<void> => {
    await this.settingsWriter.commit({ localAiUnloadTimeoutMs: value });
  };

  readonly setKeepLocalAiLoadedWhileActive = async (enabled: boolean): Promise<void> => {
    await this.settingsWriter.commit({ keepLocalAiLoadedWhileActive: enabled });
  };

  readonly setAutoWarmLocalAiOnActiveSupportedPage = async (enabled: boolean): Promise<void> => {
    await this.settingsWriter.commit({ autoWarmLocalAiOnActiveSupportedPage: enabled });
  };

  readonly setSensitivityMode = async (mode: Settings['sensitivityMode']): Promise<void> => {
    await this.settingsWriter.commit({ sensitivityMode: mode });
  };

  readonly setGlobalSensitivity = async (value: number): Promise<void> => {
    await this.settingsWriter.commit({ globalSensitivityPosition: value });
  };

  readonly addAllowlistEntry = async (raw: string): Promise<StatusRead<void>> => {
    const loaded = this.requireSettings();
    if (!loaded.ok) return loaded;
    const result = appendAllowlistEntry(loaded.value, raw, 'manual');
    if (result.status === 'empty') return NO_VALUE;
    if (result.status === 'conflict') {
      return statusFailure(allowlistConflictMessage(result.conflict));
    }
    const saved = await this.settingsWriter.save({ allowlist: result.allowlist });
    return saved.ok ? NO_VALUE : statusFailure(saved.error);
  };

  readonly removeAllowlistEntry = async (index: number): Promise<StatusRead<void>> => {
    const loaded = this.requireSettings();
    if (!loaded.ok) return loaded;
    const next = loaded.value.allowlist.filter((_, i) => i !== index);
    const saved = await this.settingsWriter.save({ allowlist: next });
    return saved.ok ? NO_VALUE : statusFailure(saved.error);
  };

  readonly addBlocklistEntry = async (
    raw: string,
    scope: EntityType,
  ): Promise<StatusRead<void>> => {
    const pattern = raw.trim();
    if (!pattern) return NO_VALUE;
    const loaded = this.requireSettings();
    if (!loaded.ok) return loaded;
    const conflict = findConflictingPattern(pattern, loaded.value.allowlist);
    if (conflict) {
      return statusFailure(
        `"${conflict}" is already on the allowlist. Remove it there before adding it to the blocklist.`,
      );
    }
    const entry: BlocklistEntry = { pattern, scope, addedAt: Date.now(), source: 'manual' };
    const saved = await this.settingsWriter.save({
      blocklist: [...loaded.value.blocklist, entry],
    });
    return saved.ok ? NO_VALUE : statusFailure(saved.error);
  };

  readonly removeBlocklistEntry = async (index: number): Promise<StatusRead<void>> => {
    const loaded = this.requireSettings();
    if (!loaded.ok) return loaded;
    const next = loaded.value.blocklist.filter((_, i) => i !== index);
    const saved = await this.settingsWriter.save({ blocklist: next });
    return saved.ok ? NO_VALUE : statusFailure(saved.error);
  };

  readonly updateBlocklistCategory = async (
    index: number,
    scope: EntityType,
  ): Promise<StatusRead<void>> => {
    const loaded = this.requireSettings();
    if (!loaded.ok) return loaded;
    const next = loaded.value.blocklist.map((entry, i) =>
      i === index ? { ...entry, scope } : entry,
    );
    const saved = await this.settingsWriter.save({ blocklist: next });
    return saved.ok ? NO_VALUE : statusFailure(saved.error);
  };

  readonly updateVaultRecord = async (
    id: string,
    patch: Parameters<typeof applyRecordPatch>[2],
  ): Promise<StatusRead<void>> => {
    const error = await this.commitVaultWrite(
      'vault record update',
      () => applyRecordPatch(this.currentVault, id, patch),
      () => saveIdentityVault(this.currentVault),
    );
    return error ? statusFailure(error) : NO_VALUE;
  };

  readonly setVaultEnabled = async (enabled: boolean): Promise<void> => {
    await this.settingsWriter.commit({ identityVaultEnabled: enabled });
  };

  readonly setDefaultReplacementMode = async (mode: ReplacementMode): Promise<void> => {
    await this.settingsWriter.commit({ defaultReplacementMode: mode });
  };

  readonly removeVaultRecord = async (id: string): Promise<StatusRead<void>> => {
    const error = await this.commitVaultWrite(
      'vault record delete',
      () => applyRecordDelete(this.currentVault, id),
      () => removeVaultRecordFromStorage(id),
    );
    return error ? statusFailure(error) : NO_VALUE;
  };

  readonly exportVault = (): void => {
    downloadVaultExport(this.currentVault);
  };

  readonly importVault = async (file: File): Promise<StatusRead<VaultImportSummary>> => {
    let text: string;
    try {
      text = await file.text();
    } catch (err) {
      return statusFailure(`Failed to import vault: ${errorMessage(err)}`);
    }
    const parsed = parseVaultFile(text);
    if (!parsed.ok) return parsed;
    let imported = 0;
    const error = await this.commitVaultWrite(
      'vault import',
      () => {
        imported = mergeImportedVaultRecords(
          this.currentVault,
          parsed.value.records,
          parsed.value.counters,
        );
      },
      () => saveIdentityVault(this.currentVault),
    );
    if (error) return statusFailure(`Failed to import vault: ${error}`);
    return statusOk({ imported });
  };

  readonly clearUnpinned = async (): Promise<StatusRead<VaultCleanupSummary>> => {
    const removedIds = this.currentVault.records.filter((r) => !r.pinned).map((r) => r.id);
    if (removedIds.length === 0) return statusOk({ removed: 0 });
    const error = await this.commitVaultWrite(
      'vault cleanup',
      () => {
        this.currentVault.records = this.currentVault.records.filter((r) => r.pinned);
      },
      () => removeVaultRecordsFromStorage(removedIds),
    );
    if (error) return statusFailure(error);
    return statusOk({ removed: removedIds.length });
  };

  readonly applyDebugSystemCheckScenario = async (
    scenario: DebugSystemCheckScenario,
  ): Promise<void> => {
    try {
      const result = buildDebugSystemCheckResult(scenario, await loadSystemCheckResult());
      await saveSystemCheckResult(result);
      this.applySystemCompatibility(result);
      await this.settingsWriter.commit(debugScenarioSettingsPatch(scenario));
    } catch (err) {
      this.publishSystemCheckActionFailure(err);
    }
  };

  readonly setCancelDetectionBehavior = async (value: CancelDetectionBehavior): Promise<void> => {
    await this.settingsWriter.commit({ cancelDetectionBehavior: value });
  };

  readonly setSkipCodeBlocks = async (value: boolean): Promise<void> => {
    await this.settingsWriter.commit({ skipCodeBlocks: value });
  };

  readonly setDebug = async (value: boolean): Promise<void> => {
    await this.settingsWriter.commit({ debug: value });
  };

  readonly clearDebugSystemCheck = async (): Promise<void> => {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.remove) return;
    try {
      await clearSystemCheckResult();
      this.applySystemCompatibility(null);
      await this.loadSystemCompatibility();
    } catch (err) {
      this.publishSystemCheckActionFailure(err);
    }
  };

  /** Report a debug system-check failure through the card instead of the click. */
  private publishSystemCheckActionFailure(err: unknown): void {
    logger.error('system check debug action failed:', err);
    this.compatibilityError.set(errorMessage(err));
  }

  /**
   * Read the content-free sync status and the active rules the background is
   * running. The sample an administrator types into the local test field never
   * leaves the page, so this request carries no payload and this method stores
   * no test input.
   */
  readonly refreshCompanySecrets = async (): Promise<void> => {
    if (!hasBackgroundMessaging()) return;
    const response = await this.sendBackground({ type: 'GET_COMPANY_SECRETS_STATUS' });
    if (response === null) {
      this.companySecretsError.set(BACKGROUND_UNREACHABLE);
      return;
    }
    if (isBackgroundOperationError(response)) {
      this.companySecretsError.set(response.error);
      return;
    }
    this.companySecretsError.set(null);
    this.companySecretsStatus.set(normalizeCompanySecretsStatus(response.payload.status));
    this.companySecretsRules.set(
      Array.isArray(response.payload.rules) ? response.payload.rules : [],
    );
  };

  private async init(): Promise<void> {
    await Promise.all([
      readGuarded(this.settingsReadGuard, loadSettings, (settings) => this.applySettings(settings)),
      readGuarded(this.vaultReadGuard, loadIdentityVault, (vault) => this.applyVault(vault)),
    ]);
    await Promise.all([this.loadSystemCompatibility(), this.refreshCompanySecrets()]);
  }
}
