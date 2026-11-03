/**
 * @jest-environment jsdom
 */
import { showOptionsConfirm } from '../../src/options/options-confirm-dialog';

const REQUEST = {
  title: 'Clear the vault?',
  body: 'This removes every stored identity.',
  confirmLabel: 'Clear',
  cancelLabel: 'Keep',
};

function currentDialog(): HTMLDialogElement {
  const dialog = document.querySelector<HTMLDialogElement>('dialog.pg-options-confirm');
  if (!dialog) throw new Error('confirmation dialog was not appended');
  return dialog;
}

function button(label: string): HTMLButtonElement {
  const match = [...currentDialog().querySelectorAll('button')].find(
    (candidate) => candidate.textContent === label,
  );
  if (!match) throw new Error(`no button labelled ${label}`);
  return match;
}

// jsdom implements the dialog element but not its modal methods, so the
// prototype gets stand-ins that mirror the open attribute those methods set.
const showModal = jest.fn(function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
});
const close = jest.fn(function (this: HTMLDialogElement) {
  this.removeAttribute('open');
});

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    writable: true,
    value: showModal,
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    writable: true,
    value: close,
  });
  showModal.mockClear();
  close.mockClear();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('showOptionsConfirm', () => {
  test('renders the request, shows the dialog and focuses cancel', () => {
    void showOptionsConfirm(REQUEST);

    const dialog = currentDialog();
    expect(dialog.getAttribute('aria-labelledby')).toBe('pg-options-confirm-title');
    expect(dialog.getAttribute('aria-describedby')).toBe('pg-options-confirm-body');
    expect(dialog.querySelector('h2')?.textContent).toBe(REQUEST.title);
    expect(dialog.querySelector('p')?.textContent).toBe(REQUEST.body);
    expect(button(REQUEST.cancelLabel)).toBe(document.activeElement);
    expect(showModal).toHaveBeenCalledTimes(1);
  });

  test('resolves true and removes the dialog when the confirm button is used', async () => {
    const confirmed = showOptionsConfirm(REQUEST);
    button(REQUEST.confirmLabel).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    await expect(confirmed).resolves.toBe(true);
    expect(document.querySelector('dialog.pg-options-confirm')).toBeNull();
  });

  test('resolves false when the cancel button is used', async () => {
    const confirmed = showOptionsConfirm(REQUEST);
    button(REQUEST.cancelLabel).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    await expect(confirmed).resolves.toBe(false);
  });

  test('treats Escape as a cancel and prevents the default dismissal', async () => {
    const confirmed = showOptionsConfirm(REQUEST);
    const escape = new Event('cancel', { cancelable: true, bubbles: true });
    currentDialog().dispatchEvent(escape);

    await expect(confirmed).resolves.toBe(false);
    expect(escape.defaultPrevented).toBe(true);
  });

  test('treats a backdrop click as a cancel but ignores clicks inside the dialog', async () => {
    const confirmed = showOptionsConfirm(REQUEST);
    const dialog = currentDialog();

    dialog.querySelector('h2')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    await expect(confirmed).resolves.toBe(false);
  });

  test('injects its styles once across dialogs', () => {
    void showOptionsConfirm(REQUEST);
    const styleCount = document.head.querySelectorAll('style').length;
    void showOptionsConfirm(REQUEST);

    expect(styleCount).toBe(1);
    expect(document.head.querySelectorAll('style')).toHaveLength(1);
  });
});
