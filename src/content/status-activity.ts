import type { ComposerMatch } from './paste-interceptor';
import { sendRuntimeMessageBestEffort } from './runtime-messaging';
import { shouldShowCriticalLocalAiModal } from './critical-local-ai-modal-status';
import { CriticalLocalAiModal } from '../ui/critical-local-ai-modal/critical-local-ai-modal';
import { PageStatusChip } from '../ui/page-status-chip/page-status-chip';
import { chipReasonMessageForStatus, deriveChipReason } from '../shared/page-status-chip-reason';
import type {
  NerStatus,
  NerStatusResponse,
  Settings,
  SystemCompatibilityStatus,
  SystemCompatibilityStatusResponse,
} from '../shared/message-types';
import { LOCAL_AI_ACTIVITY_HEARTBEAT_MS } from '../shared/constants';

export interface StatusCoordinatorDeps {
  /** Current settings; may be undefined before the first load completes. */
  getSettings: () => Settings | undefined;
  /** The page status chip, once init has built it. */
  getChip: () => PageStatusChip | null;
  /** Centered indicator used when no chip exists yet to speak through. */
  showIndicator: (text: string, durationMs: number) => void;
}

/**
 * Owns the activity/visibility reporting to the background service worker
 * and everything that derives the page status chip's reason: cached system
 * compatibility status, NER runtime status, how the composer was found,
 * and the one-time critical Local AI modal.
 */
export class StatusCoordinator {
  /**
   * Longer than the routine indicators: this one reports that protection is
   * off, so it must survive a glance away from the screen.
   */
  static readonly INIT_FAILURE_INDICATOR_MS = 8000;

  private composerMatch: ComposerMatch | null = null;
  private lastSystemStatus: SystemCompatibilityStatus | null = null;
  private lastNerStatus: NerStatus | null = null;
  private activityListenersStarted = false;
  private lastActivityHeartbeatAt = 0;

  constructor(private readonly deps: StatusCoordinatorDeps) {}

  /**
   * How this page's message box was last found — `null` before the first
   * lookup, otherwise the PasteInterceptor's ComposerMatch verdict.
   */
  getComposerMatch(): ComposerMatch | null {
    return this.composerMatch;
  }

  getLastSystemStatus(): SystemCompatibilityStatus | null {
    return this.lastSystemStatus;
  }

  reportSupportedPageActivity(visible: boolean, force = false): void {
    if (visible && !this.deps.getSettings()?.enabled) {
      return;
    }
    const now = Date.now();
    if (visible && !force && now - this.lastActivityHeartbeatAt < LOCAL_AI_ACTIVITY_HEARTBEAT_MS) {
      return;
    }
    this.lastActivityHeartbeatAt = now;
    sendRuntimeMessageBestEffort({
      type: 'SUPPORTED_PAGE_ACTIVITY',
      payload: { visible },
    });
  }

  reportUserActivity(): void {
    if (document.visibilityState !== 'visible') return;
    this.reportSupportedPageActivity(true);
  }

  reportVisibility(): void {
    this.reportSupportedPageActivity(document.visibilityState === 'visible', true);
  }

  /** Listen for user activity and report it while Local AI may be in use. */
  startActivityHeartbeat(): void {
    if (this.activityListenersStarted) return;
    this.activityListenersStarted = true;
    const options: AddEventListenerOptions = { passive: true };
    window.addEventListener('pointermove', this.reportUserActivity, options);
    window.addEventListener('pointerdown', this.reportUserActivity, options);
    window.addEventListener('keydown', this.reportUserActivity, options);
    window.addEventListener('scroll', this.reportUserActivity, options);
    window.addEventListener('touchstart', this.reportUserActivity, options);
    window.addEventListener('paste', this.reportUserActivity, options);
    window.addEventListener('focus', this.reportVisibility, options);
    window.addEventListener('blur', () => this.reportSupportedPageActivity(false, true), options);
    window.addEventListener(
      'pagehide',
      () => this.reportSupportedPageActivity(false, true),
      options,
    );
    document.addEventListener('visibilitychange', this.reportVisibility);
    this.reportVisibility();
  }

  async maybeShowCriticalLocalAiModal(): Promise<void> {
    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'GET_SYSTEM_COMPATIBILITY_STATUS',
      })) as SystemCompatibilityStatusResponse;
      const status = response?.payload;
      if (!shouldShowCriticalLocalAiModal(status)) {
        return;
      }

      const settings = this.deps.getSettings();
      if (!settings) return;
      const modal = new CriticalLocalAiModal(settings.theme, {
        onDismiss: async () => {
          await chrome.runtime.sendMessage({ type: 'DISMISS_CRITICAL_LOCAL_AI_MODAL' });
        },
        onOpenSettings: async () => {
          const url = chrome.runtime.getURL('options/options.html');
          await chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS_PAGE', payload: { url } });
        },
      });
      modal.show();
    } catch (err) {
      if (this.deps.getSettings()?.debug) {
        console.warn('[PG:content] Failed to show Local AI resource modal', err);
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
  reportComposerLookup(match: ComposerMatch): void {
    if (match === 'none') {
      // Unconditional, NOT behind `settings.debug`: reaching here means text
      // reached the page without review, or reviewed text never landed. The
      // page's own UI shows nothing either way.
      console.warn(
        '[PG:content] No message box found on this page — neither the one this ' +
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
    this.lastSystemStatus = next ?? null;
    this.refreshChip();
  }

  private async probeNerStatusIfSafe(): Promise<void> {
    // Probe only when the model is already loaded so we can read its device
    // (WebGPU vs CPU/WASM). When Local AI is off or the model has not been
    // initialized, skip the probe — the chip should not cause an offscreen
    // boot or a model load just to render a status string.
    const safeToProbe =
      this.lastSystemStatus?.localAiState !== 'off-user-choice' &&
      this.lastSystemStatus?.localAiState !== 'off-low-memory-auto' &&
      this.lastSystemStatus?.localAiState !== 'off-load-failure' &&
      this.lastSystemStatus?.runtimeState === 'ready';
    if (!safeToProbe) return;
    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'GET_NER_STATUS',
      })) as NerStatusResponse;
      this.lastNerStatus = response?.payload ?? null;
      this.refreshChip();
    } catch {
      // Ignore probe failures — the chip continues to render whatever
      // SystemCompatibilityStatus already justifies.
    }
  }

  async refreshSystemStatusFromBackground(): Promise<void> {
    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'GET_SYSTEM_COMPATIBILITY_STATUS',
      })) as SystemCompatibilityStatusResponse;
      this.lastSystemStatus = response?.payload ?? null;
      this.refreshChip();
      void this.probeNerStatusIfSafe();
    } catch {
      // Background unavailable; chip will appear on the next storage update.
    }
  }
}
