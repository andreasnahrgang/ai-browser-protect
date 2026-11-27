import { isTextFormControl } from './site-adapters/adapter-interface';

/**
 * Saved cursor/selection state so we can restore it after async detection.
 * `<textarea>` composers (ChatGPT's current client) keep their caret on
 * `selectionStart`/`selectionEnd`, which no DOM Range can describe, so the
 * two cases are tracked separately.
 */
export type SavedSelection =
  | { kind: 'range'; range: Range; inputElement: HTMLElement }
  | {
      kind: 'formControl';
      start: number;
      end: number;
      inputElement: HTMLTextAreaElement | HTMLInputElement;
    };

/** Capture the caret/selection before the default paste is prevented. */
export function saveSelection(inputElement: HTMLElement): SavedSelection | null {
  if (isTextFormControl(inputElement)) {
    return {
      kind: 'formControl',
      start: inputElement.selectionStart ?? inputElement.value.length,
      end: inputElement.selectionEnd ?? inputElement.value.length,
      inputElement,
    };
  }

  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) {
    return {
      kind: 'range',
      range: selection.getRangeAt(0).cloneRange(),
      inputElement,
    };
  }

  return null;
}

/** Restore the saved cursor position so text inserts at the original caret. */
export function restoreSelection(saved: SavedSelection): void {
  saved.inputElement.focus();

  if (saved.kind === 'formControl') {
    try {
      saved.inputElement.setSelectionRange(saved.start, saved.end);
    } catch {
      // Input types such as `email` reject setSelectionRange; the insert
      // still lands, just at the caret the browser chose on focus.
    }
    return;
  }

  const selection = window.getSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(saved.range);
  }
}
