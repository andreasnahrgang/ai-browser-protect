import type { ClipboardInterceptor } from './clipboard-interceptor';
import type { ComposerMatch, PasteInterceptor } from './paste-interceptor';
import type { PageStatusChip } from '../ui/page-status-chip/page-status-chip';
import type { Settings, SystemCompatibilityStatus, TypingReviewMode } from '../shared/message-types';
import { SYSTEM_CHECK_STORAGE_KEY } from '../shared/system-check-storage';
import { VAULT_SESSION_KEY } from '../shared/crypto/vault-key-store';
import { resolveEnforcementMode } from '../shared/enforcement';

export type SettingsSyncDeps = {
  getSettings: () => Settings | undefined;
  setSettings: (settings: Settings) => void;
  interceptor: Pick<PasteInterceptor, 'setEnabled' | 'setFailClosed' | 'setEnforcementMode'>;
  clipboardInterceptor: Pick<ClipboardInterceptor, 'setTheme' | 'setEnabled'>;
  getPageStatusChip: () => Pick<PageStatusChip, 'setTheme'> | null;
  refreshPageStatusChip: () => void;
  reportSupportedPageActivity: (visible: boolean, force?: boolean) => void;
  reportVisibility: () => void;
  reloadVaultAndScope: () => Promise<void>;
  reloadVaultFromStorage: () => Promise<void>;
  setSystemStatus: (status: SystemCompatibilityStatus | null) => void;
  loadManagedSettings: () => Promise<Settings>;
  getComposerMatch: () => ComposerMatch | null;
  /** Pre-send typing review (ADR 0020); optional so existing callers stay valid. */
  sendGate?: { setMode: (mode: TypingReviewMode) => void };
};

export type SettingsSync = {
  /** Single reaction to a settings change, whether it arrives as a SETTINGS_UPDATED message or a storage.onChanged event. */
  apply: (next: Settings) => void;
  registerMessageListener: () => void;
  startStorageListener: () => void;
};

export function createSettingsSync(deps: SettingsSyncDeps): SettingsSync {
  function apply(next: Settings): void {
    const vaultToggled =
      deps.getSettings()?.identityVaultEnabled !== next.identityVaultEnabled;
    deps.setSettings(next);
    deps.interceptor.setEnabled(next.enabled);
    deps.interceptor.setFailClosed(next.failClosed);
    deps.interceptor.setEnforcementMode(resolveEnforcementMode(window.location.href, next));
    deps.sendGate?.setMode(next.enabled ? next.typingReview : 'off');
    if (vaultToggled) void deps.reloadVaultAndScope();
    deps.clipboardInterceptor.setTheme(next.theme);
    deps.clipboardInterceptor.setEnabled(
      next.enabled && next.clipboardInterceptEnabled,
    );
    deps.getPageStatusChip()?.setTheme(next.theme);
    deps.refreshPageStatusChip();
    if (!next.enabled || next.nerProvider === 'off') {
      deps.reportSupportedPageActivity(false, true);
    } else {
      deps.reportVisibility();
    }
  }

  function registerMessageListener(): void {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse): undefined => {
      if (message.type === 'GET_PAGE_PROTECTION_STATE') {
        // Answered synchronously: the popup asks the active tab when it opens,
        // and a page that has not been pasted into yet answers `null` rather than
        // claiming anything about a lookup that never happened.
        sendResponse({
          type: 'PAGE_PROTECTION_STATE',
          payload: { composerMatch: deps.getComposerMatch() },
        });
        return undefined;
      }

      if (message.type === 'SETTINGS_UPDATED') {
        apply(message.payload);
        if (deps.getSettings()?.debug) {
          // eslint-disable-next-line no-console -- reviewed metadata-only debug log
          console.log('[PG:content] Settings updated:', Object.keys(message.payload));
        }
      }
      return undefined;
    });
  }

  // React to vault edits made elsewhere (options page, other tabs).
  // Without this, a user editing the synthetic value of "John Doe" in the
  // options page would still see the old value applied to subsequent
  // pastes in this tab until reload.
  function startStorageListener(): void {
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'session') {
        // The options page unlock/lock writes or clears the session key.
        // Reload so this tab can view or emit vault records without a reload.
        if (VAULT_SESSION_KEY in changes) {
          void deps.reloadVaultFromStorage();
        }
        return;
      }
      if (areaName !== 'local') return;
      if (changes['pg_identity_vault']) {
        void deps.reloadVaultFromStorage();
      }
      if (changes['pg_settings']) {
        // Re-read through loadSettings so managed policy stays on top of any
        // local write. Applying newValue here would use raw local settings and
        // let a background write override an enterprise policy in this tab.
        void deps.loadManagedSettings().then((next) => {
          apply(next);
          if (deps.getSettings()?.debug) {
            // eslint-disable-next-line no-console -- reviewed metadata-only debug log
            console.log('[PG:content] Settings reloaded from storage event');
          }
        });
      }
      if (changes[SYSTEM_CHECK_STORAGE_KEY]) {
        // System-check storage updates carry the freshest tier, localAiState,
        // and modal pending/dismissed flags. Re-derive the chip without
        // sending another message to the background.
        const next = changes[SYSTEM_CHECK_STORAGE_KEY].newValue as SystemCompatibilityStatus | undefined;
        deps.setSystemStatus(next ?? null);
        deps.refreshPageStatusChip();
      }
    });
  }

  return { apply, registerMessageListener, startStorageListener };
}
