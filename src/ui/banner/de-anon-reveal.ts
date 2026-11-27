/**
 * Privacy Guardrail — De-anonymization reveal layer
 *
 * Builds the non-destructive overlay that shows originals in place of the
 * reply's tokens, and the hide/restore bookkeeping that lets the banner
 * return the region to its original markup.
 */

import type { TokenResolver } from './de-anon-banner';

export type FormControl = HTMLInputElement | HTMLTextAreaElement;

export interface HiddenElementState {
  element: HTMLElement;
  styleAttribute: string | null;
}

export interface HiddenTextState {
  placeholder: Comment;
  textNode: Text;
}

/** Collect descendant `<input>` and `<textarea>` controls in document
 *  order. Used to surface artifact-card content that lives on the
 *  `.value` property and is invisible to `Node.textContent`. */
export function collectFormControls(root: HTMLElement): FormControl[] {
  return Array.from(root.querySelectorAll<FormControl>('input, textarea'));
}

export function buildRevealLayer(
  responseElement: HTMLElement,
  resolve: TokenResolver,
  readFormControls: boolean,
): HTMLElement {
  const overlayEl = document.createElement('div');
  overlayEl.className = 'pg-deanon-overlay-container';
  overlayEl.style.display = 'contents';

  // Snapshot live form-control values BEFORE cloning. Form controls hold
  // their current value on the `.value` property; cloneNode(true) only
  // copies the markup-level default, so artifact-card text would be lost
  // in the clone for any React-controlled control.
  const originalControls = readFormControls ? collectFormControls(responseElement) : [];
  const liveValues = originalControls.map((c) => c.value);

  for (const child of Array.from(responseElement.childNodes)) {
    overlayEl.appendChild(child.cloneNode(true));
  }

  replacePlaceholdersInSubtree(overlayEl, resolve);
  if (readFormControls) replaceFormControlsInSubtree(overlayEl, liveValues, resolve);

  return overlayEl;
}

/**
 * Replace cloned `<input>` / `<textarea>` elements in the reveal overlay
 * with static, de-anonymised renditions. Form controls don't pick up
 * text-node mutations the way prose does, so the regular text-walk pass
 * can't surface placeholders that live inside their `.value`.
 */
function replaceFormControlsInSubtree(
  overlayEl: HTMLElement,
  liveValues: string[],
  resolve: TokenResolver,
): void {
  const overlayControls = collectFormControls(overlayEl);
  // Order matches because `collectFormControls` returns document order
  // and the overlay was cloned from the same subtree.
  const limit = Math.min(overlayControls.length, liveValues.length);
  for (let i = 0; i < limit; i++) {
    const control = overlayControls[i];
    const value = liveValues[i];
    const isMultiline = control.tagName === 'TEXTAREA';
    const replacement = document.createElement(isMultiline ? 'pre' : 'span');
    replacement.className = 'pg-revealed-formfield';
    if (isMultiline) {
      replacement.style.whiteSpace = 'pre-wrap';
      replacement.style.fontFamily = 'inherit';
      replacement.style.margin = '0';
    }
    const fragment = buildReplacementFragment(value, resolve);
    if (fragment) {
      replacement.appendChild(fragment);
    } else {
      replacement.textContent = value;
    }
    control.replaceWith(replacement);
  }
}

function replacePlaceholdersInSubtree(root: ParentNode, resolve: TokenResolver): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];

  let node: Node | null;
  while ((node = walker.nextNode())) {
    textNodes.push(node as Text);
  }

  for (const textNode of textNodes) {
    const fragment = buildReplacementFragment(textNode.textContent || '', resolve);
    if (fragment) {
      textNode.parentNode?.replaceChild(fragment, textNode);
    }
  }
}

function buildReplacementFragment(
  text: string,
  resolve: TokenResolver,
): DocumentFragment | null {
  const { matches } = resolve(text);
  if (matches.length === 0) return null;

  const fragment = document.createDocumentFragment();
  let cursor = 0;

  for (const match of matches) {
    if (match.start > cursor) {
      fragment.appendChild(document.createTextNode(text.slice(cursor, match.start)));
    }

    const span = document.createElement('span');
    span.className = `pg-revealed pg-revealed-${match.styleKey}`;
    span.title = `Was: ${match.matchText}`;
    span.textContent = match.originalText;
    applyRevealHighlight(span, match.styleKey);
    fragment.appendChild(span);

    cursor = match.end;
  }

  if (cursor < text.length) {
    fragment.appendChild(document.createTextNode(text.slice(cursor)));
  }

  return fragment;
}

function applyRevealHighlight(element: HTMLElement, typeClass: string): void {
  const palette: Record<string, { background: string; color: string }> = {
    person: { background: 'rgba(153, 27, 27, 0.85)', color: '#fef2f2' },
    email: { background: 'rgba(30, 64, 175, 0.85)', color: '#eff6ff' },
    phone: { background: 'rgba(133, 77, 14, 0.9)', color: '#fffbeb' },
    credit_card: { background: 'rgba(107, 33, 168, 0.85)', color: '#f5f3ff' },
    ssn: { background: 'rgba(157, 23, 77, 0.85)', color: '#fdf2f8' },
    iban: { background: 'rgba(107, 33, 168, 0.85)', color: '#f5f3ff' },
    ip_address: { background: 'rgba(17, 94, 89, 0.85)', color: '#f0fdfa' },
    location: { background: 'rgba(22, 101, 52, 0.85)', color: '#f0fdf4' },
    organization: { background: 'rgba(154, 52, 18, 0.88)', color: '#fff7ed' },
    date: { background: 'rgba(55, 48, 163, 0.85)', color: '#eef2ff' },
    misc: { background: 'rgba(71, 85, 105, 0.88)', color: '#f8fafc' },
  };

  const colors = palette[typeClass] || palette.misc;
  element.style.borderRadius = '3px';
  element.style.padding = '1px 3px';
  element.style.fontWeight = '500';
  element.style.background = colors.background;
  element.style.color = colors.color;
}

export function hideOriginalContent(
  responseElement: HTMLElement,
): { hiddenElements: HiddenElementState[]; hiddenTextNodes: HiddenTextState[] } {
  const hiddenElements: HiddenElementState[] = [];
  const hiddenTextNodes: HiddenTextState[] = [];

  for (const child of Array.from(responseElement.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const element = child as HTMLElement;
      hiddenElements.push({
        element,
        styleAttribute: element.getAttribute('style'),
      });
      element.style.display = 'none';
      continue;
    }

    if (child.nodeType === Node.TEXT_NODE) {
      const textNode = child as Text;
      const placeholder = document.createComment('pg-hidden-text');
      responseElement.replaceChild(placeholder, textNode);
      hiddenTextNodes.push({ placeholder, textNode });
    }
  }

  return { hiddenElements, hiddenTextNodes };
}

export function restoreOriginalContent(
  hiddenElements: HiddenElementState[],
  hiddenTextNodes: HiddenTextState[],
): void {
  for (const { element, styleAttribute } of hiddenElements) {
    if (styleAttribute === null) {
      element.removeAttribute('style');
    } else {
      element.setAttribute('style', styleAttribute);
    }
  }

  for (const { placeholder, textNode } of hiddenTextNodes) {
    placeholder.parentNode?.replaceChild(textNode, placeholder);
  }
}
