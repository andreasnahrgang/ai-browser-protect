import type { CancelDecision, ThemeSetting } from '../../shared/protocol/settings-types';

import { SHADOW_DESIGN_SYSTEM_STYLES } from './shared/shadow-design-system';
import { createShadowHost } from './shared/shadow-host';
import { dialogKeydownHandler } from './shared/dialog-focus';

export interface CancelDecisionDialogResult {
  decision: CancelDecision;
  remember: boolean;
  dismissed: boolean;
}

const STYLES = `
  ${SHADOW_DESIGN_SYSTEM_STYLES}
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: var(--color-scrim);
    font-family: var(--font-sans);
  }
  .dialog {
    width: min(420px, 100%);
    border-radius: var(--radius-xl);
    padding: 20px;
  }
  .header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
  h2 { margin: 0 0 10px; font-size: 18px; line-height: 1.2; font-weight: 650; }
  p { margin: 0 0 16px; font-size: 13px; line-height: 1.5; }
  .close {
    appearance: none; border: 0; background: transparent; color: inherit; cursor: pointer;
    font-size: 20px; line-height: 1; padding: 0 2px; opacity: 0.74;
  }
  label { display: flex; align-items: center; gap: 8px; margin-bottom: 18px; font-size: 13px; color: inherit; }
  input { accent-color: var(--color-accent); }
  .actions { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
  .actions button { padding: 8px 13px; font-size: 13px; }
  .close:focus-visible, input:focus-visible {
    outline: 2px solid var(--color-focus); outline-offset: 2px;
  }
`;

export class CancelDecisionDialog {
  private host: HTMLDivElement | null = null;
  private previousActive: Element | null = null;

  constructor(private readonly theme: ThemeSetting = 'dark') {}

  show(): Promise<CancelDecisionDialogResult> {
    this.dispose();
    this.previousActive = document.activeElement;
    const { host, shadow } = createShadowHost({
      id: 'pg-cancel-decision-dialog-host',
      styles: STYLES,
    });
    this.host = host;

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';

    const dialog = document.createElement('section');
    dialog.className = 'dialog pg-design-surface';
    dialog.dataset.theme = this.theme;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'pg-cancel-title');
    dialog.setAttribute('aria-describedby', 'pg-cancel-body');

    const header = document.createElement('div');
    header.className = 'header';

    const title = document.createElement('h2');
    title.id = 'pg-cancel-title';
    title.textContent = 'Scan canceled';

    const close = document.createElement('button');
    close.className = 'close';
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '×';

    const body = document.createElement('p');
    body.id = 'pg-cancel-body';
    body.className = 'pg-design-muted';
    body.textContent = 'Do you want to paste this text without checking for personal data?';

    const rememberLabel = document.createElement('label');
    const remember = document.createElement('input');
    remember.className = 'remember';
    remember.type = 'checkbox';
    const rememberText = document.createElement('span');
    rememberText.textContent = 'Remember this choice';
    rememberLabel.append(remember, rememberText);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const secondary = document.createElement('button');
    secondary.className = 'secondary pg-design-button pg-design-button-subtle';
    secondary.type = 'button';
    secondary.textContent = 'Don’t paste';

    const primary = document.createElement('button');
    primary.className = 'primary pg-design-button';
    primary.type = 'button';
    primary.textContent = 'Paste without checking';

    header.append(title, close);
    actions.append(secondary, primary);
    dialog.append(header, body, rememberLabel, actions);
    backdrop.append(dialog);
    shadow.append(backdrop);
    document.body.appendChild(this.host);

    return new Promise((resolve) => {
      const finish = (result: CancelDecisionDialogResult): void => {
        document.removeEventListener('keydown', onKeyDown, true);
        this.dispose();
        resolve(result);
      };
      const action = (decision: CancelDecision): void => {
        finish({ decision, remember: remember.checked, dismissed: false });
      };
      const dismiss = (): void => finish({ decision: 'drop', remember: false, dismissed: true });
      const onKeyDown = dialogKeydownHandler(shadow, dismiss);

      primary.addEventListener('click', () => action('paste-original'));
      secondary.addEventListener('click', () => action('drop'));
      close.addEventListener('click', dismiss);
      backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop) dismiss();
      });
      dialog.addEventListener('click', (event) => event.stopPropagation());
      document.addEventListener('keydown', onKeyDown, true);
      primary.focus();
    });
  }

  dispose(): void {
    this.host?.remove();
    this.host = null;
    if (this.previousActive instanceof HTMLElement) {
      this.previousActive.focus();
    }
  }
}
