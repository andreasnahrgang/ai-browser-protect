import { PageStatusChip } from '../ui/page-status-chip/page-status-chip';
import { CriticalLocalAiModal } from '../ui/critical-local-ai-modal/critical-local-ai-modal';
import { derivePageProtectionStatus, shouldSuppressPageChip } from '../shared/page-protection-status';
import type {
  NerStatus,
  NerStatusResponse,
  Settings,
  SystemCompatibilityStatus,
  SystemCompatibilityStatusResponse,
  ThemeSetting,
} from '../shared/message-types';
import { PRODUCT_NAME } from '../shared/build-flags';
import { shouldShowCriticalLocalAiModal } from './critical-local-ai-modal-status';
import { showIndicator, INIT_FAILURE_INDICATOR_MS } from './page-indicator';
import type { ComposerMatch } from './paste-interceptor';

export type StatusChipControllerDeps = {
  getSettings: () => Settings | undefined;
  hasAdapterInput: () => boolean;
};

export type StatusChipController = {
  readonly chip: PageStatusChip | null;
  createChip: (theme: ThemeSetting | undefined) => void;
  refresh: () => void;
  reportComposerLookup: (match: ComposerMatch) => void;
  probeComposer: () => void;
  composerMatch: () => ComposerMatch | null;
  setSystemStatus: (status: SystemCompatibilityStatus | null) => void;
  systemStatus: () => SystemCompatibilityStatus | null;
  refreshSystemStatusFromBackground: () => Promise<void>;
  maybeShowCriticalLocalAiModal: () => Promise<void>;
  markPasteBlocked: () => void;
};

export function createStatusChipController(
  deps: StatusChipControllerDeps,
): StatusChipController {
  let chip: PageStatusChip | null = null;
  let lastSystemStatus: SystemCompatibilityStatus | null = null;
  let lastNerStatus: NerStatus | null = null;
  let composerMatch: ComposerMatch | null = null;
  let pasteBlocked = false;

  /**
   * Refresh the chip from the latest cached system-compatibility + NER state.
   * This must never trigger model loading or any other heavy probe — callers
   * pass status they already received from background broadcasts/storage
   * events or from the lightweight GET_SYSTEM_COMPATIBILITY_STATUS read.
   */
  function refresh(): void {
    if (!chip) return;
    if (shouldSuppressPageChip(lastSystemStatus)) {
      // The critical Local AI modal is on screen and owns this surface.
      chip.update(null);
      return;
    }
    const settings = deps.getSettings();
    const protection = derivePageProtectionStatus({
      enabled: settings?.enabled !== false,
      composerMatch,
      status: lastSystemStatus,
      nerStatus: lastNerStatus,
      pasteBlocked,
    });
    chip.update(protection.reason, protection.message);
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
          `⚠ ${PRODUCT_NAME} could not find this page’s message box`,
          INIT_FAILURE_INDICATOR_MS,
          deps.getSettings()?.theme,
        );
      }
    }

    if (match !== 'none' && pasteBlocked) {
      pasteBlocked = false;
      refresh();
    }

    if (composerMatch === match) return;
    composerMatch = match;
    refresh();
  }

  /**
   * Probe the adapter once without waiting for a paste. A supported page that
   * loads its composer late stays "unverified" until the first paste; this makes
   * the common case show "protected" immediately after the DOM is ready.
   */
  function probeComposer(): void {
    if (composerMatch) return;
    if (deps.hasAdapterInput()) {
      reportComposerLookup('adapter');
      return;
    }
    refresh();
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
      refresh();
    } catch {
      // Ignore probe failures — the chip continues to render whatever
      // SystemCompatibilityStatus already justifies.
    }
  }

  async function refreshSystemStatusFromBackground(): Promise<void> {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_SYSTEM_COMPATIBILITY_STATUS' }) as SystemCompatibilityStatusResponse;
      lastSystemStatus = response?.payload ?? null;
      refresh();
      void probeNerStatusIfSafe();
    } catch {
      // Background unavailable; chip will appear on the next storage update.
    }
  }

  async function maybeShowCriticalLocalAiModal(): Promise<void> {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_SYSTEM_COMPATIBILITY_STATUS' }) as SystemCompatibilityStatusResponse;
      const status = response?.payload;
      if (!shouldShowCriticalLocalAiModal(status)) {
        return;
      }

      const settings = deps.getSettings();
      const modal = new CriticalLocalAiModal(settings?.theme ?? 'dark', {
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
      if (deps.getSettings()?.debug) {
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
    refresh,
    reportComposerLookup,
    probeComposer,
    composerMatch: () => composerMatch,
    setSystemStatus(status: SystemCompatibilityStatus | null): void {
      lastSystemStatus = status;
      refresh();
    },
    systemStatus: () => lastSystemStatus,
    refreshSystemStatusFromBackground,
    maybeShowCriticalLocalAiModal,
    markPasteBlocked(): void {
      pasteBlocked = true;
      refresh();
    },
  };
}
