/**
 * Privacy Guardrail — Clipboard Toast (Shadow DOM)
 *
 * Non-blocking notification surfaced after the user copies text that
 * contains resolvable placeholders or synthetic-mode echoes. Offers a
 * single "Replace with originals" action; ignoring auto-dismisses after
 * ~6 seconds (paused while the pointer hovers the toast).
 *
 * After a successful replacement the toast briefly shows a "Clipboard
 * replaced" confirmation and then disposes itself.
 */

import type { ThemeSetting } from '../../shared/protocol/settings-types';

import { createLogger } from '../../shared/logging';
import { SHADOW_DESIGN_SYSTEM_STYLES } from './shared/shadow-design-system';
import { createShadowHost } from './shared/shadow-host';

const logger = createLogger('PG:clipboard-toast');

const TOAST_AUTO_DISMISS_MS = 6000;
const CONFIRMATION_VISIBLE_MS = 1500;

const CLIPBOARD_TOAST_STYLES = `
  ${SHADOW_DESIGN_SYSTEM_STYLES}

  .pg-toast {
    position: fixed;
    bottom: 132px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483646;
    display: inline-flex;
    align-items: center;
    gap: 12px;
    width: max-content;
    max-width: min(480px, calc(100vw - 32px));
    padding: 10px 12px;
    border-radius: var(--radius-md);
    font-size: 13px;
    line-height: 1.4;
    pointer-events: auto;
    animation: pg-design-pop-in 160ms ease-out;
  }

  .pg-toast-status {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--color-success);
    box-shadow: var(--glow-success);
    flex: 0 0 auto;
  }

  .pg-toast-msg {
    flex: 1;
    min-width: 0;
  }

  .pg-toast-btn {
    padding: 6px 10px;
    white-space: nowrap;
  }

  .pg-toast-btn[hidden] {
    display: none;
  }

  @media (max-width: 520px) {
    .pg-toast {
      align-items: flex-start;
      width: calc(100vw - 32px);
    }

    .pg-toast-btn {
      white-space: normal;
      text-align: left;
    }
  }
`;

export interface ClipboardToastCallbacks {
  /** Called when the user clicks "Replace with originals". Rejecting (or a
   *  rejected promise) means the clipboard write failed; the toast reports
   *  that instead of claiming the replacement succeeded. */
  onReplace: () => void | Promise<void>;
  /** Called when the toast disposes itself (auto-dismiss, replace, or
   *  preempted by another toast). Lets the coordinator clear its
   *  singleton reference. */
  onDispose?: () => void;
}

export class ClipboardToast {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private toastEl: HTMLDivElement | null = null;
  private msgEl: HTMLSpanElement | null = null;
  private btnEl: HTMLButtonElement | null = null;
  private dismissTimer: number | null = null;
  private mounted = false;
  private disposed = false;
  private readonly theme: ThemeSetting;
  private readonly cbs: ClipboardToastCallbacks;

  constructor(theme: ThemeSetting, cbs: ClipboardToastCallbacks) {
    this.theme = theme;
    this.cbs = cbs;
    const { host, shadow } = createShadowHost({
      id: 'pg-clipboard-toast-host',
      styles: CLIPBOARD_TOAST_STYLES,
    });
    this.host = host;
    this.shadow = shadow;

    const toast = document.createElement('div');
    toast.className = 'pg-toast pg-design-surface';
    toast.dataset.theme = this.theme;
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.setAttribute('aria-atomic', 'true');

    const statusDot = document.createElement('span');
    statusDot.className = 'pg-toast-status';
    statusDot.setAttribute('aria-hidden', 'true');

    this.msgEl = document.createElement('span');
    this.msgEl.className = 'pg-toast-msg pg-design-muted';
    this.msgEl.textContent = 'Copied — contains replaced items. Restore originals?';

    this.btnEl = document.createElement('button');
    this.btnEl.className = 'pg-toast-btn pg-design-button';
    this.btnEl.id = 'pg-clipboard-replace-btn';
    this.btnEl.type = 'button';
    this.btnEl.textContent = 'Replace with originals';

    toast.append(statusDot, this.msgEl, this.btnEl);
    this.shadow.append(toast);
    this.toastEl = toast;

    this.btnEl.addEventListener('click', () => void this.handleReplace());
    this.toastEl.addEventListener('mouseenter', () => this.pauseAutoDismiss());
    this.toastEl.addEventListener('mouseleave', () => this.scheduleAutoDismiss());
  }

  show(): void {
    if (this.mounted || this.disposed) return;
    document.body.appendChild(this.host);
    this.mounted = true;
    this.scheduleAutoDismiss();
  }

  /**
   * Disposes the toast immediately. Safe to call multiple times.
   * Used by the coordinator to enforce the singleton constraint when a
   * newer copy supersedes an older one.
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pauseAutoDismiss();
    if (this.mounted) {
      this.host.remove();
      this.mounted = false;
    }
    this.cbs.onDispose?.();
  }

  /** True between construction and dispose. Useful for tests. */
  isMounted(): boolean {
    return this.mounted;
  }

  private async handleReplace(): Promise<void> {
    if (this.disposed) return;
    try {
      await this.cbs.onReplace();
    } catch (err) {
      // Clipboard writes fail when the document lost focus or the permission
      // is missing. Saying "replaced" here would be a lie; use the banner's
      // wording for the same failure.
      logger.warn('Clipboard replace failed:', err);
      this.finish('Copy failed');
      return;
    }
    this.finish('Clipboard replaced');
  }

  /** Terminal state after the button is spent: swap in the outcome message,
   *  hide the affordance, and dismiss once the text has been readable. */
  private finish(message: string): void {
    if (this.disposed) return;
    this.pauseAutoDismiss();
    if (this.msgEl) this.msgEl.textContent = message;
    if (this.btnEl) this.btnEl.hidden = true;
    window.setTimeout(() => this.dispose(), CONFIRMATION_VISIBLE_MS);
  }

  private scheduleAutoDismiss(): void {
    if (this.disposed) return;
    this.pauseAutoDismiss();
    this.dismissTimer = window.setTimeout(() => this.dispose(), TOAST_AUTO_DISMISS_MS);
  }

  private pauseAutoDismiss(): void {
    if (this.dismissTimer !== null) {
      clearTimeout(this.dismissTimer);
      this.dismissTimer = null;
    }
  }
}
