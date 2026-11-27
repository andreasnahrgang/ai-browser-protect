import { PageStatusChip } from '../ui/page-status-chip/page-status-chip';
import { CriticalLocalAiModal } from '../ui/critical-local-ai-modal/critical-local-ai-modal';
import {
  chipReasonMessageForStatus,
  deriveChipReason,
} from '../shared/page-status-chip-reason';
import type {
  NerStatus,
  NerStatusResponse,
  SystemCompatibilityStatus,
  SystemCompatibilityStatusResponse,
  ThemeSetting,
} from '../shared/message-types';
import { shouldShowCriticalLocalAiModal } from './critical-local-ai-modal-status';
import { showIndicator, INIT_FAILURE_INDICATOR_MS } from './page-indicator';
import type { ComposerMatch } from './paste-interceptor';

export type StatusChipController = {
  readonly chip: PageStatusChip | null;
  createChip: (theme: ThemeSetting | undefined) => void;
  refreshChip: () => void;
  reportComposerLookup: (match: ComposerMatch) => void;
  composerMatch: () => ComposerMatch | null;
  systemStatus: () => SystemCompatibilityStatus | null;
  setSystemStatus: (status: SystemCompatibilityStatus | null) => void;
  refreshSystemStatusFromBackground: () => Promise<void>;
  maybeShowCriticalLocalAiModal: (getTheme: () => ThemeSetting | undefined, isDebug: () => boolean) => Promise<void>;
};

export function createStatusChipController(): StatusChipController {
  let chip: PageStatusChip | null = null;
  let lastSystemStatus: SystemCompatibilityStatus | null = null;
  let lastNerStatus: NerStatus | null = null;
  let composerMatch: ComposerMatch | null = null;

  /**
   * Refresh the chip from the latest cached system-compatibility + NER state.
   * This must never trigger model loading or any other heavy probe — callers
   * pass status they already received from background broadcasts/storage
   * events or from the lightweight GET_SYSTEM_COMPATIBILITY_STATUS read.
   */
  function refreshChip(): void {
    if (!chip) return;
    const reason = deriveChipReason({
      status: lastSystemStatus,
      nerStatus: lastNerStatus,
      composerMissing: composerMatch === 'none',
    });
    chip.update(reason, reason ? chipReasonMessageForStatus(reason, lastSystemStatus) : undefined);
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
  function reportComposerLookup(match: ComposerMatch): void {
    if (match === 'none') {
      // Unconditional, NOT behind `settings.debug`: reaching here means text
      // reached the page without review, or reviewed text never landed. The
      // page's own UI shows nothing either way.
      console.warn(
        '[PG:content] No message box found on this page — neither the one this '
          + 'site adapter knows nor the target of the paste. Text here is not '
          + 'reviewed, and reviewed text has nowhere to be inserted.',
      );

      // The chip owns this surface: it appears on this same paste and says the
      // same thing, and a centred indicator on top of it only covers the text
      // it duplicates. Fall back to the indicator when there is no chip to
      // speak through — a paste that beats `init()` to the chip, or an `init()`
      // that failed before building one.
      if (!chip) {
        showIndicator(
          '⚠ Privacy Guardrail could not find this page’s message box',
          INIT_FAILURE_INDICATOR_MS,
        );
      }
    }

    if (composerMatch === match) return;
    composerMatch = match;
    refreshChip();
  }

  async function probeNerStatusIfSafe(): Promise<void> {
    // Probe only when the model is already loaded so we can read its device
    // (WebGPU vs CPU/WASM). When Local AI is off or the model has not been
    // initialized, skip the probe — the chip should not cause an offscreen
    // boot or a model load just to render a status string.
    const safeToProbe = lastSystemStatus?.localAiState !== 'off-user-choice'
      && lastSystemStatus?.localAiState !== 'off-low-memory-auto'
      && lastSystemStatus?.localAiState !== 'off-load-failure'
      && lastSystemStatus?.runtimeState === 'ready';
    if (!safeToProbe) return;
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_NER_STATUS' }) as NerStatusResponse;
      lastNerStatus = response?.payload ?? null;
      refreshChip();
    } catch {
      // Ignore probe failures — the chip continues to render whatever
      // SystemCompatibilityStatus already justifies.
    }
  }

  async function refreshSystemStatusFromBackground(): Promise<void> {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_SYSTEM_COMPATIBILITY_STATUS' }) as SystemCompatibilityStatusResponse;
      lastSystemStatus = response?.payload ?? null;
      refreshChip();
      void probeNerStatusIfSafe();
    } catch {
      // Background unavailable; chip will appear on the next storage update.
    }
  }

  async function maybeShowCriticalLocalAiModal(
    getTheme: () => ThemeSetting | undefined,
    isDebug: () => boolean,
  ): Promise<void> {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_SYSTEM_COMPATIBILITY_STATUS' }) as SystemCompatibilityStatusResponse;
      const status = response?.payload;
      if (!shouldShowCriticalLocalAiModal(status)) {
        return;
      }

      const modal = new CriticalLocalAiModal(getTheme() ?? 'dark', {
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
      if (isDebug()) {
        console.warn('[PG:content] Failed to show Local AI resource modal', err);
      }
    }
  }

  return {
    get chip() {
      return chip;
    },
    createChip(theme: ThemeSetting | undefined): void {
      chip = new PageStatusChip(theme);
    },
    refreshChip,
    reportComposerLookup,
    composerMatch: () => composerMatch,
    systemStatus: () => lastSystemStatus,
    setSystemStatus(status: SystemCompatibilityStatus | null): void {
      lastSystemStatus = status;
      refreshChip();
    },
    refreshSystemStatusFromBackground,
    maybeShowCriticalLocalAiModal,
  };
}
