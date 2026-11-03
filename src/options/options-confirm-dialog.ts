/**
 * Options-page confirmation dialog. Native `window.confirm` cannot be styled,
 * blocks the whole document and reports nothing about which action was asked
 * for, so the model receives an injected {@link OptionsConfirm} instead and
 * tests can drive it without a DOM.
 */
export interface OptionsConfirmRequest {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
}

export type OptionsConfirm = (request: OptionsConfirmRequest) => Promise<boolean>;

const STYLES = `
  dialog.pg-options-confirm {
    width: min(460px, calc(100vw - 32px));
    border: var(--border-hairline);
    border-radius: var(--radius-xl);
    padding: 20px;
    background: var(--color-card);
    color: var(--color-ink);
    font-family: var(--font-sans);
    box-shadow: var(--shadow-overlay);
  }
  dialog.pg-options-confirm::backdrop { background: var(--color-scrim); }
  dialog.pg-options-confirm h2 {
    margin: 0 0 10px; font-size: 18px; line-height: 1.2; font-weight: 650;
  }
  dialog.pg-options-confirm p {
    margin: 0 0 18px; font-size: 13px; line-height: 1.5; color: var(--color-muted-strong);
  }
  .pg-options-confirm-actions { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
  .pg-options-confirm-actions button {
    font: inherit; font-size: 13px; padding: 8px 13px; border-radius: var(--radius-md);
    cursor: pointer; border: 1px solid var(--color-border-strong);
    background: var(--color-card); color: var(--color-ink);
  }
  .pg-options-confirm-actions button:focus-visible {
    outline: 2px solid var(--color-focus); outline-offset: 2px;
  }
  .pg-options-confirm-actions button.pg-options-confirm-accept {
    border-color: transparent;
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .pg-options-confirm-actions button.pg-options-confirm-accept:hover {
    background: var(--color-accent-hover);
  }
`;

let stylesInjected = false;

function injectStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const style = document.createElement('style');
  style.textContent = STYLES;
  document.head.append(style);
}

type ConfirmOutcome = (confirmed: boolean) => void;

function wireConfirmButtons(
  cancel: HTMLButtonElement,
  accept: HTMLButtonElement,
  finish: ConfirmOutcome,
): void {
  cancel.addEventListener('click', () => finish(false));
  accept.addEventListener('click', () => finish(true));
}

function wireConfirmDismissal(dialog: HTMLDialogElement, finish: ConfirmOutcome): void {
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    finish(false);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) finish(false);
  });
}

/**
 * Ask the user to confirm an action. Resolves false on Escape, backdrop click
 * and the cancel button; focus starts on cancel so a stray Enter is safe.
 */
export function showOptionsConfirm(request: OptionsConfirmRequest): Promise<boolean> {
  injectStyles();

  const dialog = document.createElement('dialog');
  dialog.className = 'pg-options-confirm';
  dialog.setAttribute('aria-labelledby', 'pg-options-confirm-title');
  dialog.setAttribute('aria-describedby', 'pg-options-confirm-body');

  const title = document.createElement('h2');
  title.id = 'pg-options-confirm-title';
  title.textContent = request.title;

  const body = document.createElement('p');
  body.id = 'pg-options-confirm-body';
  body.textContent = request.body;

  const actions = document.createElement('div');
  actions.className = 'pg-options-confirm-actions';

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = request.cancelLabel;

  const accept = document.createElement('button');
  accept.type = 'button';
  accept.className = 'pg-options-confirm-accept';
  accept.textContent = request.confirmLabel;

  actions.append(cancel, accept);
  dialog.append(title, body, actions);
  document.body.append(dialog);

  return new Promise((resolve) => {
    const finish = (confirmed: boolean): void => {
      dialog.close();
      dialog.remove();
      resolve(confirmed);
    };

    wireConfirmButtons(cancel, accept, finish);
    wireConfirmDismissal(dialog, finish);

    dialog.showModal();
    cancel.focus();
  });
}
