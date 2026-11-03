/**
 * The keyboard policy every modal content dialog shares.
 *
 * Escape is consumed — the page behind the dialog never sees it — and handed
 * to `onEscape`. Tab cycles through the dialog's own focusable elements,
 * wrapping at both ends and entering at the first when focus sits outside. A
 * dialog with nothing focusable leaves Tab to the browser rather than
 * swallowing the key.
 */
const FOCUSABLE_SELECTOR =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function dialogKeydownHandler(
  shadow: ShadowRoot,
  onEscape: () => void,
): (event: KeyboardEvent) => void {
  return (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onEscape();
      return;
    }
    if (event.key !== 'Tab') return;

    const focusables = Array.from(shadow.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
      (element) => !element.hasAttribute('disabled'),
    );
    if (focusables.length === 0) return;

    const active = shadow.activeElement ?? document.activeElement;
    const current = focusables.indexOf(active as HTMLElement);
    const next = event.shiftKey
      ? current <= 0
        ? focusables.length - 1
        : current - 1
      : current === -1 || current === focusables.length - 1
        ? 0
        : current + 1;
    event.preventDefault();
    focusables[next]?.focus();
  };
}
