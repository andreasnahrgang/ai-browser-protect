import { shouldShowCriticalLocalAiModal } from '../../shared/local-ai/modal-trigger';
import { CriticalLocalAiModal } from '../ui/critical-local-ai-modal';
import { PageStatusChip } from '../ui/page-status-chip/page-status-chip';
import {
  chipReasonMessageForStatus,
  deriveChipReason,
} from '../ui/page-status-chip/page-status-chip-reason';
import type {
  ComposerMatchState,
  NerStatus,
  SystemCompatibilityStatus,
} from '../../shared/protocol/message-types';
import type { Settings } from '../../shared/protocol/settings-types';

import {
  isBackgroundOperationError,
  sendMessageTyped,
  sendRuntimeMessageBestEffort,
} from '../../shared/protocol/runtime-transport';
import { readStatus, type StatusRead } from '../../shared/protocol/status-read';
import { StorageReadGuard } from '../../shared/persistence/storage-read-guard';
import { LOCAL_AI_ACTIVITY_HEARTBEAT_MS } from '../../shared/local-ai/activity-window';
import { createLogger } from '../../shared/logging';

const logger = createLogger('PG:content');

export interface StatusCoordinatorDeps {
  /** Current settings; seeded with the defaults before the first load resolves. */
  getSettings: () => Settings;
  /** The page status chip, once init has built it. */
  getChip: () => PageStatusChip | null;
  /** Centered indicator used when no chip exists yet to speak through. */
  showIndicator: (text: string, durationMs: number) => void;
}

/**
 * Owns the supported-page visibility reporting to the background service
 * worker and everything that derives the page status chip's reason: cached
 * system compatibility status, NER runtime status, how the composer was found,
 * and the one-time critical Local AI modal.
 */
export class StatusCoordinator {
  /**
   * Longer than the routine indicators: this one reports that protection is
   * off, so it must survive a glance away from the screen.
   */
  static readonly INIT_FAILURE_INDICATOR_MS = 8000;

  private composerMatch: ComposerMatchState | null = null;
  private lastSystemStatus: SystemCompatibilityStatus | null = null;
  private lastNerStatus: NerStatus | null = null;
  // The session subscribes to the system-check record before its first GET, so
  // a record adopted mid-read must not be overwritten by the older reply.
  private readonly systemCheckReadGuard = new StorageReadGuard();
  private activityListenersStarted = false;
  private lastVisibilityReportAt = 0;

  constructor(private readonly deps: StatusCoordinatorDeps) {}

  /**
   * How this page's message box was last found — `null` before the first
   * lookup, otherwise the PasteInterceptor's ComposerMatchState verdict.
   */
  getComposerMatch(): ComposerMatchState | null {
    return this.composerMatch;
  }

  getLastSystemStatus(): SystemCompatibilityStatus | null {
    return this.lastSystemStatus;
  }

  reportSupportedPageVisibility(visible: boolean, force = false): void {
    if (visible && !this.deps.getSettings().enabled) {
      return;
    }
    const now = Date.now();
    if (visible && !force && now - this.lastVisibilityReportAt < LOCAL_AI_ACTIVITY_HEARTBEAT_MS) {
      return;
    }
    this.lastVisibilityReportAt = now;
    sendRuntimeMessageBestEffort({
      type: 'SUPPORTED_PAGE_ACTIVITY',
      payload: { visible },
    });
  }

  reportUserActivity(): void {
    if (document.visibilityState !== 'visible') return;
    this.reportSupportedPageVisibility(true);
  }

  reportCurrentDocumentVisibility(): void {
    this.reportSupportedPageVisibility(document.visibilityState === 'visible', true);
  }

  /** Listen for user activity and report it while Local AI may be in use. */
  startActivityHeartbeat(): void {
    if (this.activityListenersStarted) return;
    this.activityListenersStarted = true;
    const options: AddEventListenerOptions = { passive: true };
    // DOM dispatch rebinds `this` to the event target, so these must be
    // arrow wrappers rather than the unbound methods.
    const onUserActivity = () => this.reportUserActivity();
    const onVisibility = () => this.reportCurrentDocumentVisibility();
    const onHidden = () => this.reportSupportedPageVisibility(false, true);
    window.addEventListener('pointermove', onUserActivity, options);
    window.addEventListener('pointerdown', onUserActivity, options);
    window.addEventListener('keydown', onUserActivity, options);
    window.addEventListener('scroll', onUserActivity, options);
    window.addEventListener('touchstart', onUserActivity, options);
    window.addEventListener('paste', onUserActivity, options);
    window.addEventListener('focus', onVisibility, options);
    window.addEventListener('blur', onHidden, options);
    window.addEventListener('pagehide', onHidden, options);
    document.addEventListener('visibilitychange', onVisibility);
    this.reportCurrentDocumentVisibility();
  }

  /**
   * Read the compatibility status once for this activation.
   *
   * The critical-modal decision and the chip render the same snapshot, so the
   * read happens here and both consumers take its result — a second read would
   * be a round trip whose answer could only disagree with the first. The
   * result is adopted under the read guard, so a storage record that lands
   * while the read is in flight stays the newer value.
   */
  async readSystemStatus(): Promise<StatusRead<SystemCompatibilityStatus>> {
    const snapshot = this.systemCheckReadGuard.snapshot();
    const read = await readStatus(
      'System compatibility',
      () => sendMessageTyped({ type: 'GET_SYSTEM_COMPATIBILITY_STATUS' }),
      (reply) => reply.payload,
      logger,
    );
    if (read.ok && this.systemCheckReadGuard.unchangedSince(snapshot)) {
      this.lastSystemStatus = read.value;
    }
    return read;
  }

  async maybeShowCriticalLocalAiModal(read: StatusRead<SystemCompatibilityStatus>): Promise<void> {
    if (!read.ok || !shouldShowCriticalLocalAiModal(read.value)) {
      return;
    }

    try {
      const modal = new CriticalLocalAiModal(this.deps.getSettings().theme, {
        onDismiss: async () => {
          const reply = await sendMessageTyped({ type: 'DISMISS_CRITICAL_LOCAL_AI_MODAL' });
          if (isBackgroundOperationError(reply)) {
            logger.warn('Dismiss Local AI modal rejected:', reply.error);
          }
        },
        onOpenSettings: async () => {
          const url = chrome.runtime.getURL('options/options.html');
          const reply = await sendMessageTyped({ type: 'OPEN_OPTIONS_PAGE', payload: { url } });
          if (isBackgroundOperationError(reply)) {
            logger.warn('Open options page rejected:', reply.error);
          }
        },
      });
      modal.show();
    } catch (err) {
      if (this.deps.getSettings().debug) {
        logger.warn('Failed to show Local AI resource modal', err);
      }
    }
  }

  /**
   * Refresh the chip from the latest cached system-compatibility + NER state.
   * This must never trigger model loading or any other heavy probe — callers
   * pass status they already received from background broadcasts/storage
   * events or from the lightweight GET_SYSTEM_COMPATIBILITY_STATUS read.
   */
  private refreshChip(): void {
    const chip = this.deps.getChip();
    if (!chip) return;
    const reason = deriveChipReason({
      status: this.lastSystemStatus,
      nerStatus: this.lastNerStatus,
      composerMissing: this.composerMatch === 'none',
    });
    chip.update(
      reason,
      reason ? chipReasonMessageForStatus(reason, this.lastSystemStatus) : undefined,
    );
  }

  /**
   * Record how this page's message box was found.
   *
   * A site can change its DOM at any time, and the worst failure mode available
   * to a privacy tool is the silent one: initialization succeeds, the chip
   * stays green, and every paste goes through unreviewed with nothing said.
   * Three outcomes are distinguished because they mean three different things
   * to the user — protected, protected on a guess, and not protected — and the
   * strongest warning keeps its meaning only if the middle case has its own.
   */
  reportComposerLookup(match: ComposerMatchState): void {
    if (match === 'none') {
      // Unconditional, NOT behind `settings.debug`: reaching here means text
      // reached the page without review, or reviewed text never landed. The
      // page's own UI shows nothing either way.
      logger.warn(
        'No message box found on this page — neither the one this ' +
          'site adapter knows nor the target of the paste. Text here is not ' +
          'reviewed, and reviewed text has nowhere to be inserted.',
      );

      // The chip owns this surface: it appears on this same paste and says the
      // same thing, and a centred indicator on top of it only covers the text
      // it duplicates. Fall back to the indicator when there is no chip to
      // speak through — a paste that beats `init()` to the chip, or an `init()`
      // that failed before building one.
      if (!this.deps.getChip()) {
        this.deps.showIndicator(
          '⚠ Privacy Guardrail could not find this page’s message box',
          StatusCoordinator.INIT_FAILURE_INDICATOR_MS,
        );
      }
    }

    if (this.composerMatch === match) return;
    this.composerMatch = match;
    this.refreshChip();
  }

  /**
   * A pg_system_check storage record arrived from the background (e.g. the
   * system check completed in another context); adopt it into the chip.
   */
  handleSystemStatusRecord(next: SystemCompatibilityStatus | null | undefined): void {
    this.systemCheckReadGuard.markChanged();
    this.lastSystemStatus = next ?? null;
    this.refreshChip();
  }

  /**
   * Read the NER status the background recorded. The route answers from that
   * record without opening the detection document, so probing here cannot
   * boot the runtime or load a model just to render the chip.
   */
  private async probeNerStatus(): Promise<void> {
    const read = await readStatus(
      'Local AI status',
      () => sendMessageTyped({ type: 'GET_CACHED_NER_STATUS' }),
      (reply) => reply.payload,
      logger,
    );
    // A failed probe leaves the chip rendering whatever the system status
    // already justifies; the read logs why it did not answer.
    if (!read.ok) return;
    this.lastNerStatus = read.value;
    this.refreshChip();
  }

  /**
   * Bring the chip up from the snapshot this activation read, then probe the
   * recorded NER status. Rendering the adopted snapshot is what makes the
   * single read visible; probing the record costs no document boot.
   */
  async refreshSystemStatus(): Promise<void> {
    this.refreshChip();
    await this.probeNerStatus();
  }
}
