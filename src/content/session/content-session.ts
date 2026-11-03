/**
 * Privacy Guardrail — Content Session
 *
 * Injected into curated LLM chat pages, it orchestrates:
 * 1. Paste interception → WASM detection → review overlay → anonymized insert
 * 2. Response observation → de-anonymization banner → reveal/hide toggle
 * 3. Feedback logging → adaptive threshold computation
 *
 * This module only defines the session; `content-script.ts` is the bundle
 * entry that starts exactly one for the page.
 */

import type { SiteAdapter } from '../site-adapters/site-adapter';
import { selectSiteAdapter } from '../site-adapters/selector-adapter';
import { PasteInterceptor } from '../interception/paste-interceptor';
import { StatusCoordinator } from './status-coordinator';
import { ResponseObserver } from './response-observer';
import { ConversationSessionManager } from '../conversation/conversation-session-manager';
import { ClipboardInterceptor } from '../interception/clipboard-interceptor';
import { ReviewOverlayHost } from '../ui/overlay/review-overlay-host';
import type { OverlayCallbacks } from '../ui/overlay/overlay-model';
import { ScanningIndicator } from '../ui/scanning-indicator';
import { CancelDecisionDialog } from '../ui/cancel-decision-dialog';
import { PageStatusChip } from '../ui/page-status-chip/page-status-chip';
import { showTransientIndicator } from '../ui/transient-indicator';
import {
  normalizeSystemCheckResult,
  SYSTEM_CHECK_STORAGE_KEY,
} from '../../shared/persistence/system-check-storage';
import { denyHandlerCaller } from '../../shared/protocol/message-authorization';
import {
  loadSettings as loadStoredSettings,
  logFeedback,
  SETTINGS_KEY,
} from '../../shared/persistence/storage';
import { parseSettings } from '../../shared/persistence/settings-schema';
import { VAULT_STORAGE_KEY } from '../../shared/persistence/identity-vault';
import { adoptStorageChange, StorageReadGuard } from '../../shared/persistence/storage-read-guard';
import {
  computeAdaptiveThresholdAdjustments,
  type AdaptiveThresholdAdjustments,
} from '../../shared/detection/feedback';
import { prepareReviewSpans } from '../../shared/detection/review-spans';
import { resolveThreshold } from '../../shared/detection/sensitivity-resolver';
import { ACTION_INDICATOR_MS, NO_PII_INDICATOR_MS } from '../constants';
import { DEFAULT_SETTINGS } from '../../shared/protocol/constants';
import type {
  DetectionTimings,
  NerRunFailure,
  PiiSpan,
  UpdateContentSettingsRequest,
} from '../../shared/protocol/message-types';
import type { CancelDecision, Settings } from '../../shared/protocol/settings-types';

import { nerFailureNote } from '../../shared/local-ai/status';
import { asMessage } from '../../shared/protocol/message-validation';
import { errorMessage } from '../../shared/protocol/error-message';
import type { StatusRead } from '../../shared/protocol/status-read';
import {
  isBackgroundOperationError,
  sendMessageTyped,
} from '../../shared/protocol/runtime-transport';
import { createDebugLogger, createLogger, fireAndForget } from '../../shared/logging';
import {
  confirmReviewSelection,
  makePreviewResolverFactory,
  resolveExplicitScanCancel,
} from './content-session-decisions';
import { addTextToAllowlist, recordReviewFeedback } from './content-session-actions';
import { applyExplicitCancelOutcome } from '../interception/explicit-cancel-outcome';

const logger = createLogger('PG:content');

function waitForDocumentBody(): Promise<void> {
  if (document.body) return Promise.resolve();
  return new Promise((resolve) => {
    document.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
  });
}

/**
 * Boot one page's content session: adapter, settings, status chip, paste
 * interceptor, response observer, clipboard de-anonymization, and the
 * storage/message listeners. The instance is returned synchronously so the
 * caller can hold the handle while restoration runs in the background.
 */
export function startContentSession(): ContentSession {
  const session = new ContentSession();
  void session.start();
  return session;
}

/**
 * One page's live session. The session owns every piece of page state
 * (`settings`, chip, indicators, interceptors) and the collaborators built on
 * top of it; `start()` sequences registration and restoration once.
 */
export class ContentSession {
  private readonly adapter: SiteAdapter;
  // Seeded with the shipped defaults so the first paste/render paths (which
  // can run before `loadSettings()` resolves) read a real object instead of
  // relying on optional chains over an uninitialised binding.
  private settings: Settings = { ...DEFAULT_SETTINGS };
  /** Verbose breadcrumbs, gated by the live `debug` setting on every call. */
  private readonly debugLog = createDebugLogger('PG:content', () => this.settings.debug);
  private adaptiveAdjustments: AdaptiveThresholdAdjustments = {};
  private scanningIndicator: ScanningIndicator | null = null;
  private pageStatusChip: PageStatusChip | null = null;
  private releasePasteInterceptor: (() => void) | null = null;
  private readonly pasteInterceptorReady: Promise<void>;
  // One-shot DOM/background activation, plus whether it already failed. The
  // promise is kept so a settings change racing startup joins the same run;
  // a failure is terminal for the page ("reload to retry"), so a later
  // disable→enable must not replay a half-finished setup.
  private activation: Promise<void> | null = null;
  private activationFailed = false;
  // Status + activity orchestration. The coordinator owns its own state
  // (composer match, cached statuses, heartbeat timing); only the chip and
  // indicator live in this session.
  private readonly statusActivity: StatusCoordinator;
  // Conversation ledger, entity map, identity-vault copy, scope and banners.
  private readonly conversation: ConversationSessionManager;
  private readonly interceptor: PasteInterceptor;
  private readonly responseObserver: ResponseObserver;
  private readonly clipboardInterceptor: ClipboardInterceptor;
  // A settings change observed before the initial read resolves must win over
  // that read, which was started from an older snapshot.
  private readonly settingsReadGuard = new StorageReadGuard();

  constructor() {
    this.adapter = selectSiteAdapter(window.location.hostname);
    this.pasteInterceptorReady = new Promise<void>((resolve) => {
      this.releasePasteInterceptor = resolve;
    });
    this.statusActivity = new StatusCoordinator({
      getSettings: () => this.settings,
      getChip: () => this.pageStatusChip,
      showIndicator: (text, durationMs) => this.showIndicator(text, durationMs),
    });
    this.conversation = new ConversationSessionManager({
      adapter: this.adapter,
      getSettings: () => this.settings,
    });
    this.interceptor = this.buildPasteInterceptor();
    this.responseObserver = new ResponseObserver(this.adapter, {
      onResponseWithPlaceholders: (element) => {
        // Resolved against the scope in memory rather than a fresh storage
        // read: the banner holds the resolver and asks again, so there is
        // nothing to wait for here and nothing to go stale.
        if (this.conversation.attachBanner(element, true)) {
          this.debugLog.debug('De-anonymization banner attached to response');
        }
      },
      hasKnownSynthetic: (text) => this.conversation.hasKnownSynthetic(text),
    });
    this.clipboardInterceptor = new ClipboardInterceptor({
      resolve: async (text: string) => {
        // A copy can arrive between document_start and activation. Wait for
        // the same readiness gate the paste path uses so it resolves against
        // the restored vault/scope instead of the empty pre-activation ledger.
        await this.pasteInterceptorReady;
        return this.conversation.resolveClipboard(text);
      },
    });
  }

  async start(): Promise<ContentSession> {
    // Register synchronously at document_start so page scripts cannot win the
    // capture-phase race while this content script restores local state. The
    // clipboard coordinator listens alongside it: the main-world patch starts
    // reporting writes at document_start, and copies made while this session
    // restores state must not fall between the two registrations. Its resolver
    // waits for the readiness gate, so an early copy still resolves against the
    // restored ledger.
    this.interceptor.start();
    this.clipboardInterceptor.start();

    chrome.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
      this.handleRuntimeMessage(rawMessage, sender, sendResponse);
      return undefined;
    });

    try {
      await this.loadSettings();
    } catch (error) {
      this.handleActivationFailure(error);
    }
    return this;
  }

  private releaseHeldPaste(): void {
    this.releasePasteInterceptor?.();
    this.releasePasteInterceptor = null;
  }

  private showIndicator(text: string, durationMs: number): void {
    showTransientIndicator(text, durationMs, this.settings.theme);
  }

  /** Apply the settings the clipboard coordinator reads to the stored values. */
  private applyClipboardSettings(): void {
    this.clipboardInterceptor.setTheme(this.settings.theme);
    this.clipboardInterceptor.setEnabled(
      this.settings.enabled && this.settings.clipboardInterceptEnabled,
    );
  }

  /**
   * Both "nothing to review" endings: stop the scanning indicator, show the
   * outcome note (a NER failure outranks the success copy), and restore the
   * user's text unmodified. The message stays a parameter because the two
   * callers describe different causes — nothing detected versus everything
   * filtered below threshold.
   */
  private finishWithoutReview(
    originalText: string,
    nerFailure: NerRunFailure | undefined,
    message: string,
  ): void {
    this.clearScanningIndicator();
    this.showIndicator(
      nerFailure ? `\u26A0 ${nerFailureNote(nerFailure)}` : message,
      NO_PII_INDICATOR_MS,
    );
    this.interceptor.insertIntoComposer(originalText);
  }

  private showReviewOverlay(
    originalText: string,
    rawSpans: PiiSpan[],
    timings?: DetectionTimings,
    nerFailure?: NerRunFailure,
  ): void {
    const spans = prepareReviewSpans(
      originalText,
      rawSpans,
      this.settings,
      this.adaptiveAdjustments,
    );

    if (spans.length === 0) {
      // Spans were detected but every one fell below the review threshold.
      this.finishWithoutReview(
        originalText,
        nerFailure,
        '\u2713 No actionable personal data found',
      );
      return;
    }

    const overlay = new ReviewOverlayHost({
      originalText,
      spans,
      nerFailure,
      callbacks: this.buildOverlayCallbacks(originalText, timings),
      thresholdResolver: (span: PiiSpan) => resolveThreshold(this.settings, span.entity_type),
      timings,
      previewResolverFactory: makePreviewResolverFactory(
        this.settings.identityVaultEnabled ? this.conversation.getVaultSnapshot() : null,
        this.conversation.getEntityMap(),
        this.settings.defaultReplacementMode,
      ),
    });

    overlay.show();
  }

  /**
   * The overlay's six decision callbacks. Each one hands work to a collaborator
   * (confirm, cancel handling, feedback, allowlist, options page) while reading
   * the session's current settings, so they stay closures over this session
   * rather than free functions.
   */
  private buildOverlayCallbacks(
    originalText: string,
    timings?: DetectionTimings,
  ): OverlayCallbacks {
    return {
      onConfirm: (spans: PiiSpan[]) => {
        confirmReviewSelection(originalText, spans, this.settings, timings, {
          insertText: (text) => this.interceptor.insertIntoComposer(text),
          showIndicator: (text, durationMs) => this.showIndicator(text, durationMs),
          anonymizePaste: (text, spans, mode) =>
            this.conversation.anonymizePasteWithVault(text, spans, mode),
          anonymizeWithEntityMap: (text, spans) =>
            this.conversation.anonymizePasteWithEntityMap(text, spans),
          noteEmittedReplacements: (replacements) =>
            this.conversation.noteEmittedReplacements(replacements),
          refreshScopeSurface: () => this.conversation.rebuildAndSyncBanners(),
          persistEmittedReplacements: () => this.conversation.persistEmittedReplacements(),
          warn: logger.warn,
        });
      },

      onPasteOriginal: () => {
        this.interceptor.insertIntoComposer(originalText);
      },

      onCancel: () =>
        fireAndForget(
          this.chooseAfterExplicitScanCancel().then((decision) => {
            const outcome = applyExplicitCancelOutcome(decision, originalText, {
              insertText: (text) => this.interceptor.insertIntoComposer(text),
              discardPendingPaste: () => this.interceptor.discardPendingPaste(),
            });
            this.debugLog.debug(
              `Overlay cancelled, ${
                outcome === 'pasted-original' ? 'original pasted' : 'nothing pasted'
              }`,
            );
          }),
          'explicit scan cancel handling',
          logger,
        ),

      onFeedback: (entry) => {
        recordReviewFeedback(entry, {
          getSettings: () => this.settings,
          logFeedback,
          computeAdaptiveThresholdAdjustments,
          setAdaptiveAdjustments: (adjustments) => {
            this.adaptiveAdjustments = adjustments;
          },
        });
      },

      onAddToAllowlist: (text: string) => {
        addTextToAllowlist(text, {
          getSettings: () => this.settings,
          applySettings: (next) => {
            this.settings = next;
          },
          persistAllowlist: (allowlist) => this.persistContentSettings({ allowlist }),
          showIndicator: (indicatorText, durationMs) =>
            this.showIndicator(indicatorText, durationMs),
        });
      },

      onEditDetails: (text: string) => {
        const url = chrome.runtime.getURL(
          `options/options.html?allowlist=${encodeURIComponent(text)}`,
        );
        return fireAndForget(
          sendMessageTyped({ type: 'OPEN_OPTIONS_PAGE', payload: { url } }).then((reply) => {
            // Log the envelope where it arrives instead of throwing only for
            // fireAndForget to log the wrapped error.
            if (isBackgroundOperationError(reply)) {
              logger.warn('Open options page rejected:', reply.error);
            }
          }),
          'open options page',
          logger,
        );
      },
    };
  }

  private chooseAfterExplicitScanCancel(): Promise<CancelDecision> {
    return resolveExplicitScanCancel(this.settings.cancelDetectionBehavior, this.settings.theme, {
      showDecision: (theme) => new CancelDecisionDialog(theme).show(),
      saveBehavior: (behavior) =>
        this.persistContentSettings({ cancelDetectionBehavior: behavior }).then(
          (result) => result.ok,
        ),
      rememberBehavior: (behavior) => {
        this.settings = { ...this.settings, cancelDetectionBehavior: behavior };
      },
      showIndicator: (text, durationMs) => this.showIndicator(text, durationMs),
    });
  }

  /**
   * Persist a content-script-owned settings change through the background.
   *
   * The background's storage listener treats settings transitions (provider,
   * enabled, dtype) as privileged, so the content script does not write the
   * settings record itself: it asks the one handler whose caller policy and
   * patch are limited to the keys a content script owns.
   */
  private async persistContentSettings(
    patch: UpdateContentSettingsRequest['payload'],
  ): Promise<StatusRead<void>> {
    try {
      const reply = await sendMessageTyped({ type: 'UPDATE_CONTENT_SETTINGS', payload: patch });
      if (!reply.ok) {
        logger.warn('Content settings update rejected:', reply.error);
        return { ok: false, error: reply.error };
      }
      return { ok: true, value: undefined };
    } catch (error) {
      logger.warn('Content settings update failed:', error);
      return { ok: false, error: errorMessage(error) };
    }
  }

  private clearScanningIndicator(): void {
    this.scanningIndicator?.dispose();
    this.scanningIndicator = null;
  }

  private buildPasteInterceptor(): PasteInterceptor {
    return new PasteInterceptor(
      this.adapter,
      {
        onAnalyzing: () => {
          this.clearScanningIndicator();
          this.scanningIndicator = new ScanningIndicator(this.settings.theme, () => {
            this.interceptor.cancelActiveDetection();
          });
          this.scanningIndicator.start();
        },

        onNoPii: (text, nerFailure) => {
          this.finishWithoutReview(text, nerFailure, '\u2713 No personal data found');
        },

        onPiiDetected: (text, spans, timings, nerFailure) => {
          this.clearScanningIndicator();
          this.showReviewOverlay(text, spans, timings, nerFailure);
        },

        onError: (error) => {
          this.clearScanningIndicator();
          this.showIndicator(`\u26A0 Privacy Guardrail error: ${error}`, ACTION_INDICATOR_MS);
        },

        onCanceled: (explicitUserCancel) => {
          this.clearScanningIndicator();
          if (!explicitUserCancel) {
            this.showIndicator('Detection canceled', NO_PII_INDICATOR_MS);
          }
        },

        onPasteBlocked: () => {
          this.showIndicator(
            '\u26A0 Finish reviewing the previous paste first',
            ACTION_INDICATOR_MS,
          );
        },

        onExplicitCancelDecision: () => this.chooseAfterExplicitScanCancel(),

        onComposerLookup: (match) => this.statusActivity.reportComposerLookup(match),
      },
      {
        waitForReady: () => this.pasteInterceptorReady,
      },
    );
  }

  /**
   * Apply a settings change from the pg_settings storage event.
   *
   * The stored record is the only cross-context channel: every context
   * receives `chrome.storage.onChanged`, so popup/options/background saves
   * arrive here without a second broadcast path to keep in sync.
   */
  private applySettingsChange(next: Settings): void {
    const wasEnabled = this.settings.enabled;
    const vaultToggled = this.settings.identityVaultEnabled !== next.identityVaultEnabled;
    this.settings = next;
    this.interceptor.setEnabled(this.settings.enabled);
    if (vaultToggled) {
      void this.conversation
        .reloadVaultAndScope()
        .catch((err) => logger.warn('vault/scope reload failed', err));
    }
    this.applyClipboardSettings();
    this.pageStatusChip?.setTheme(this.settings.theme);
    if (!this.settings.enabled || this.settings.nerProvider === 'off') {
      this.statusActivity.reportSupportedPageVisibility(false, true);
    } else {
      this.statusActivity.reportCurrentDocumentVisibility();
    }

    // A page that loaded while disabled skipped the DOM and observer setup;
    // without this, enabling the extension would leave that tab unguarded
    // until the user reloads it.
    if (!wasEnabled && this.settings.enabled && !this.activationFailed) {
      void fireAndForget(
        this.activate().catch((error) => this.handleActivationFailure(error)),
        'page activation after enable',
        logger,
      );
    }

    // Settings carries the allow/blocklists and curated URLs, so log the
    // shape and counts the debugger needs, never the record itself.
    this.debugLog.debug('Settings reloaded from storage event:', {
      enabled: this.settings.enabled,
      nerProvider: this.settings.nerProvider,
      allowlistEntries: this.settings.allowlist.length,
      blocklistEntries: this.settings.blocklist.length,
    });
  }

  private handleRuntimeMessage(
    rawMessage: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void,
  ): void {
    const message = asMessage(rawMessage, 'content');
    if (!message) return;

    if (message.type === 'GET_PAGE_PROTECTION_STATE') {
      // Only the extension's own UI may query page state; a sibling content
      // script shares this channel and must not drive the status surface.
      const denial = denyHandlerCaller('content-script', message.type, sender, logger.warn);
      if (denial) {
        sendResponse(denial);
        return;
      }
      // Answered synchronously: the popup asks the active tab when it opens,
      // and a page that has not been pasted into yet answers `null` rather than
      // claiming anything about a lookup that never happened.
      sendResponse({
        type: 'PAGE_PROTECTION_STATE',
        payload: { composerMatch: this.statusActivity.getComposerMatch() },
      });
    }
  }

  private handleStorageChange(
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void {
    if (areaName !== 'local') return;
    if (changes[VAULT_STORAGE_KEY]) {
      this.conversation.adoptVaultFromStorage(changes[VAULT_STORAGE_KEY]);
      this.debugLog.debug('Vault reloaded from storage event');
    }
    adoptStorageChange(changes[SETTINGS_KEY], this.settingsReadGuard, parseSettings, (settings) =>
      this.applySettingsChange(settings),
    );
    if (changes[SYSTEM_CHECK_STORAGE_KEY]) {
      // System-check storage updates carry the freshest tier, localAiState,
      // and modal pending/dismissed flags. Re-derive the chip without
      // sending another message to the background.
      this.statusActivity.handleSystemStatusRecord(
        normalizeSystemCheckResult(changes[SYSTEM_CHECK_STORAGE_KEY].newValue),
      );
    }
  }

  private async loadSettings(): Promise<void> {
    // Subscribe before the first read: a settings write that lands while
    // `loadStoredSettings()` is in flight must reach this page, and both paths
    // assign `this.settings`, so the subscription cannot be added too early.
    this.listenForStorageChanges();
    const readSnapshot = this.settingsReadGuard.snapshot();
    const stored = await loadStoredSettings();
    if (this.settingsReadGuard.unchangedSince(readSnapshot)) {
      this.settings = stored;
      this.interceptor.setEnabled(this.settings.enabled);
      this.applyClipboardSettings();
    } else {
      // The storage listener already applied a newer record over the value
      // this read would restore, so the read is discarded rather than replayed.
      this.debugLog.debug('Initial settings read discarded: a storage change was applied first');
    }

    if (!this.settings.enabled) {
      this.releaseHeldPaste();
      this.debugLog.debug('Extension disabled, not activating');
      return;
    }

    await this.activate();
  }

  private listenForStorageChanges(): void {
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    // React to settings and vault edits made elsewhere (options page, other
    // tabs). The stored settings record is the single cross-context channel:
    // without this listener, a page already open would keep the old settings
    // until reload. Without the vault half, a user editing the synthetic value
    // of "John Doe" in the options page would still see the old value applied
    // to subsequent pastes in this tab. Registered before the enabled gate so
    // enabling the extension can revive a page that loaded while disabled.
    chrome.storage.onChanged.addListener((changes, areaName) => {
      this.handleStorageChange(changes, areaName);
    });
  }

  /**
   * Run the one-time setup that needs a live document and the background:
   * chip, system status, adaptive thresholds, vault/scope, and observers.
   * Remembers its promise so a settings change racing startup joins the same
   * run; a failure is terminal for this page, matching the reload-to-retry
   * report from {@link handleActivationFailure}.
   */
  private activate(): Promise<void> {
    this.activation ??= (async () => {
      await waitForDocumentBody();
      // One compatibility read for the whole activation: the modal decision
      // and the chip consume the same snapshot.
      const systemStatus = await this.statusActivity.readSystemStatus();
      await this.statusActivity.maybeShowCriticalLocalAiModal(systemStatus);

      this.pageStatusChip = new PageStatusChip(this.settings.theme);
      await this.statusActivity.refreshSystemStatus();

      this.adaptiveAdjustments = await computeAdaptiveThresholdAdjustments();

      // Restore identity vault (cross-session, cross-provider) before the
      // conversation record: the record's tokens resolve through it.
      await this.conversation.initializeScope();

      this.releaseHeldPaste();

      // Start observation and clipboard restoration after the DOM is available.
      this.statusActivity.startActivityHeartbeat();
      this.conversation.watchConversationUrl();
      this.conversation.watchTranscript();
      this.responseObserver.start();

      this.debugLog.debug('Privacy Guardrail active', {
        site: this.adapter.name,
        hostname: window.location.hostname,
        adaptiveAdjustmentTypes: Object.keys(this.adaptiveAdjustments).length,
        conversationScopeSize: this.conversation.getScopeSize(),
        vaultRecords: this.conversation.getVaultRecordCount(),
      });
    })();
    return this.activation;
  }

  private handleActivationFailure(error: unknown): void {
    this.activationFailed = true;
    // Do not leave an initial paste held if local state restoration fails.
    // Disabling the interceptor restores the user's original paste through the
    // guarded handoff rather than silently dropping it, and stopping the
    // clipboard listener keeps a pre-activation copy from resolving against
    // half-restored state.
    this.interceptor.setEnabled(false);
    this.clipboardInterceptor.setEnabled(false);
    this.releaseHeldPaste();

    // Report unconditionally — NOT behind `settings.debug`. Reaching here means
    // paste review is off for the rest of this page's lifetime: activation is
    // attempted once, and the storage listener does not replay a failed run on
    // a later settings change. A privacy tool that has stopped reviewing
    // pastes must say so rather than let the user keep pasting while believing
    // they are covered.
    logger.error(
      'Activation failed — paste review is OFF for this page. ' + 'Reload the page to retry.',
      error,
    );

    void fireAndForget(
      waitForDocumentBody().then(() => {
        this.showIndicator(
          '\u26A0 Privacy Guardrail is off for this page \u2014 reload to retry',
          StatusCoordinator.INIT_FAILURE_INDICATOR_MS,
        );
      }),
      'activation failure indicator',
      logger,
    );
  }
}
