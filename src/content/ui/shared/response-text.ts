/**
 * Reading a reply region's text for scanning and reveal.
 *
 * Both the response observer (which decides whether a reply mentions a
 * placeholder) and the de-anonymization banner (which resolves them) have to
 * see the same text. Deriving it in two places previously let the two drift.
 */

export type FormControl = HTMLInputElement | HTMLTextAreaElement;

/** Descendant `<input>` / `<textarea>` controls, in document order. */
export function collectFormControls(root: HTMLElement): FormControl[] {
  return Array.from(root.querySelectorAll<FormControl>('input, textarea'));
}

/**
 * Concatenate the region's visible text with the current `.value` of any
 * descendant form controls. Artifact-style replies (e.g. Claude's "open in
 * mail" card) render their content into `<input>` / `<textarea>`, whose
 * current value lives on the `.value` property and is not surfaced via
 * `Node.textContent` for controlled React components.
 *
 * Newline-separated so placeholders embedded in different fields cannot fuse
 * into a spurious token.
 *
 * Pass `controls` when the caller has already collected them, so it can reuse
 * the same list for a later step.
 */
export function collectResponseText(
  element: HTMLElement,
  controls: readonly FormControl[] = collectFormControls(element),
): string {
  const parts: string[] = [element.textContent || ''];
  for (const control of controls) {
    if (control.value) parts.push(control.value);
  }
  return parts.join('\n');
}
