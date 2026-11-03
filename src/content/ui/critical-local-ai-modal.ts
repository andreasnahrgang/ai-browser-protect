import type { ThemeSetting } from '../../shared/protocol/settings-types';

import { SHADOW_DESIGN_SYSTEM_STYLES } from './shared/shadow-design-system';
import { createShadowHost } from './shared/shadow-host';
import { dialogKeydownHandler } from './shared/dialog-focus';
import { createLogger, fireAndForget } from '../../shared/logging';

const logger = createLogger('PG:ui');

const MODAL_STYLES = `
  ${SHADOW_DESIGN_SYSTEM_STYLES}

  .pg-critical-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: var(--color-scrim);
    font-family: var(--font-sans);
  }

  .pg-critical-modal {
    width: min(520px, calc(100vw - 48px));
    border-radius: var(--radius-xl);
    padding: 22px;
    line-height: 1.45;
  }

  .pg-critical-modal-title {
    margin: 0 0 10px;
    font-size: 18px;
    font-weight: 700;
  }

  .pg-critical-modal-body {
    margin: 0 0 12px;
    font-size: 14px;
  }

  .pg-critical-modal-list {
    margin: 0 0 18px;
    padding-left: 20px;
    font-size: 14px;
  }

  .pg-critical-modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    flex-wrap: wrap;
  }

  .pg-critical-modal-button {
    padding: 9px 13px;
    font-size: 13px;
  }
`;

export interface CriticalLocalAiModalCallbacks {
  onDismiss: () => Promise<void> | void;
  onOpenSettings: () => Promise<void> | void;
}

export class CriticalLocalAiModal {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private mounted = false;
  private dismissed = false;
  private previouslyFocused: HTMLElement | null = null;
  private readonly onKeydown: (event: KeyboardEvent) => void;
  constructor(
    private readonly theme: ThemeSetting,
    private readonly callbacks: CriticalLocalAiModalCallbacks,
  ) {
    const { host, shadow } = createShadowHost({
      id: 'pg-critical-local-ai-modal-host',
      styles: MODAL_STYLES,
    });
    this.host = host;
    this.shadow = shadow;

    const backdrop = document.createElement('div');
    backdrop.className = 'pg-critical-modal-backdrop';
    backdrop.setAttribute('role', 'presentation');

    const dialog = document.createElement('section');
    dialog.className = 'pg-critical-modal pg-design-surface';
    dialog.dataset.theme = this.theme;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'pg-critical-modal-title');

    const title = document.createElement('h2');
    title.className = 'pg-critical-modal-title';
    title.id = 'pg-critical-modal-title';
    title.textContent = 'Local AI detection is off to protect this browser';

    const body = document.createElement('p');
    body.className = 'pg-critical-modal-body';
    body.textContent =
      'Privacy Guardrail detected critical browser-reported memory and turned off Local AI detection once to reduce the risk of browser slowdowns or freezes.';

    const list = document.createElement('ul');
    list.className = 'pg-critical-modal-list';
    for (const line of [
      'Pattern detection remains active for structured personal data.',
      'Names, organizations, locations, and context-only PII may be missed while Local AI detection is off.',
      'You can review this setting and re-enable Local AI detection if you accept the performance risk.',
    ]) {
      const item = document.createElement('li');
      item.textContent = line;
      list.appendChild(item);
    }

    const actions = document.createElement('div');
    actions.className = 'pg-critical-modal-actions';

    const dismissButton = document.createElement('button');
    dismissButton.className =
      'pg-critical-modal-button pg-critical-modal-button-secondary pg-design-button pg-design-button-subtle';
    dismissButton.type = 'button';
    dismissButton.dataset.action = 'dismiss';
    dismissButton.textContent = 'Keep pattern detection only';
    dismissButton.addEventListener('click', () => {
      void fireAndForget(this.dismiss(), 'critical modal dismiss', logger);
    });

    const settingsButton = document.createElement('button');
    settingsButton.className =
      'pg-critical-modal-button pg-critical-modal-button-primary pg-design-button';
    settingsButton.type = 'button';
    settingsButton.dataset.action = 'settings';
    settingsButton.textContent = 'Open settings';
    settingsButton.addEventListener('click', () => {
      void fireAndForget(this.openSettings(), 'critical modal open settings', logger);
    });

    actions.append(dismissButton, settingsButton);
    dialog.append(title, body, list, actions);
    backdrop.append(dialog);
    this.shadow.append(backdrop);

    this.onKeydown = dialogKeydownHandler(this.shadow, () => {
      void fireAndForget(this.dismiss(), 'critical modal dismiss', logger);
    });
  }

  show(): void {
    if (this.mounted || this.dismissed) return;
    document.body.appendChild(this.host);
    this.mounted = true;
    // Keep keyboard dismissal working no matter where focus currently sits.
    document.addEventListener('keydown', this.onKeydown, true);
    // Focus the dialog: it is aria-modal, so the rest of the page should not
    // be reachable by keyboard while it is open.
    this.previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const primary = this.shadow.querySelector<HTMLButtonElement>('[data-action="settings"]');
    (primary ?? this.shadow.querySelector('button'))?.focus();
  }

  isMounted(): boolean {
    return this.mounted;
  }

  async dismiss(): Promise<void> {
    if (this.dismissed) return;
    this.dismissed = true;
    try {
      await this.callbacks.onDismiss();
    } catch (err) {
      logger.warn('Failed to persist critical-modal dismissal:', err);
    } finally {
      // Always take the modal down — a failed or hanging persistence call
      // must never leave an unclickable page-obscuring dialog behind.
      this.dispose();
    }
  }

  async openSettings(): Promise<void> {
    if (this.dismissed) return;
    try {
      await this.callbacks.onOpenSettings();
    } catch (err) {
      logger.warn('Failed to open settings from the critical modal:', err);
    } finally {
      await this.dismiss();
    }
  }

  dispose(): void {
    document.removeEventListener('keydown', this.onKeydown, true);
    if (this.previouslyFocused?.isConnected) {
      this.previouslyFocused.focus();
    }
    this.previouslyFocused = null;
    if (!this.mounted) return;
    this.host.remove();
    this.mounted = false;
  }
}
