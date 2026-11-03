/**
 * Privacy Guardrail — De-anonymization Banner (Shadow DOM)
 *
 * Attaches to a region of a reply that contains resolvable replacement
 * tokens. Provides a toggle to reveal the original values as a
 * non-destructive overlay on the response text.
 *
 * The banner never captures what is resolvable. It is handed a resolver and
 * asks it again on every render and every click, because the conversation
 * scope grows while the page is open — a record finishes loading, the page is
 * scanned, a token is filed. A banner that answered from a snapshot taken
 * when it attached would be wrong for the rest of the page's life, and wrong
 * in the direction of offering the user less than is actually known.
 */

import type { ResolveResult } from '../../shared/detection/placeholder/placeholder-resolver';
import { createLogger } from '../../shared/logging';
import type { ThemeSetting } from '../../shared/protocol/settings-types';

import { collectFormControls, collectResponseText } from './shared/response-text';
import { isInEditableRegion } from './shared/editable-region';
import { revealColorsForEntityType } from './shared/entity-group-style';
import { SHADOW_DESIGN_SYSTEM_STYLES } from './shared/shadow-design-system';
import { createShadowHost } from './shared/shadow-host';

const logger = createLogger('PG:ui');

/** Resolves the tokens currently in scope wherever they occur in `text`. */
export type TokenResolver = (text: string) => ResolveResult;

export interface DeAnonBannerOptions {
  /** Visual theme to render in. Defaults to `dark`. */
  theme?: ThemeSetting;
  /**
   * Read the live `.value` of descendant `<input>` / `<textarea>` controls as
   * part of the reply's text.
   *
   * True only inside a turn the site adapter matched, where the controls are
   * known to be the reply's own artifact card. The generic fallback attaches
   * on markup nobody has vouched for, and reads inert text only: a form
   * control there could be any field on the page, and revealing into one
   * would be writing originals into something the user may send.
   */
  readFormControls?: boolean;
}

/** Handle on an attached banner, so its count can follow the scope. */
export interface AttachedBanner {
  /** The reply region this banner annotates. */
  readonly element: HTMLElement;
  /** Re-resolve and re-render the count. Cheap; safe to call often. */
  refresh(): void;
  /** Hide any revealed originals and take the banner off the page. */
  detach(): void;
}

interface HiddenElementState {
  element: HTMLElement;
  styleAttribute: string | null;
}

interface HiddenTextState {
  placeholder: Comment;
  textNode: Text;
}

/**
 * Create and attach a de-anonymization banner above a reply region.
 *
 * Returns a handle whose `refresh()` re-renders the count against the current
 * scope, or null when nothing was attached — an editable target, a region
 * already carrying a banner, or nothing resolvable in it yet. A null return
 * is not final: the caller may try the same element again once the scope has
 * grown.
 */
export function attachDeAnonBanner(
  responseElement: HTMLElement,
  resolve: TokenResolver,
  options: DeAnonBannerOptions = {},
): AttachedBanner | null {
  const theme = options.theme ?? 'dark';
  const readFormControls = options.readFormControls ?? false;

  if (responseElement.dataset.pgBanner === 'attached') return null;

  // Revealing replaces the region it annotates. Doing that to a message box
  // would write original values into text about to be sent.
  if (isInEditableRegion(responseElement)) return null;

  /** The reply's text as this banner is allowed to read it. */
  const currentText = (): string =>
    readFormControls ? collectResponseText(responseElement) : responseElement.textContent || '';

  const totalRevealable = (): number => resolve(currentText()).matches.length;

  if (totalRevealable() === 0) return null;

  const { host, countEl, revealBtn, copyBtn } = buildBannerChrome(theme);

  let revealed = false;
  let overlayEl: HTMLElement | null = null;
  let hiddenElements: HiddenElementState[] = [];
  let hiddenTextNodes: HiddenTextState[] = [];

  const renderCount = (): void => {
    // While revealed, the region holds originals rather than tokens, so a
    // re-resolve would report zero. The count freezes until it is hidden
    // again, which is also when it can next be wrong.
    if (revealed) return;
    const count = totalRevealable();
    countEl.textContent = `${count} replaced item${count !== 1 ? 's' : ''}`;
  };
  renderCount();

  const hideRevealed = (): void => {
    overlayEl?.remove();
    overlayEl = null;
    restoreOriginalContent(hiddenElements, hiddenTextNodes);
    hiddenElements = [];
    hiddenTextNodes = [];
    revealBtn.textContent = 'Reveal originals';
    revealed = false;
  };

  revealBtn.addEventListener('click', () => {
    if (!revealed) {
      // Resolved here, not at attach time: everything learned about the
      // conversation since then counts towards what this click reveals.
      overlayEl = buildRevealLayer(responseElement, resolve, readFormControls);
      ({ hiddenElements, hiddenTextNodes } = hideOriginalContent(responseElement));
      responseElement.appendChild(overlayEl);

      revealBtn.textContent = 'Hide originals';
      revealed = true;
    } else {
      hideRevealed();
      renderCount();
    }
  });

  wireCopyButton(copyBtn, () => resolve(currentText()).deAnonText);

  // Insert banner before the response element. The claim is rolled back if
  // insertion fails, so a transient DOM change (e.g. the reply being moved by
  // a re-render) cannot leave the element permanently marked as attached —
  // that used to be a dead zone no banner could ever attach to again.
  const parent = responseElement.parentElement;
  if (!parent) return null;
  responseElement.dataset.pgBanner = 'attached';
  try {
    parent.insertBefore(host, responseElement);
  } catch (err) {
    delete responseElement.dataset.pgBanner;
    logger.warn('Failed to insert de-anon banner:', err);
    return null;
  }

  const detach = (): void => {
    if (revealed) hideRevealed();
    host.remove();
    delete responseElement.dataset.pgBanner;
  };

  return { element: responseElement, refresh: renderCount, detach };
}

interface BannerChrome {
  host: HTMLDivElement;
  countEl: HTMLSpanElement;
  revealBtn: HTMLButtonElement;
  copyBtn: HTMLButtonElement;
}

/** Build the banner's closed shadow tree; `attachDeAnonBanner` owns mounting
 *  it and rolling the mount back on failure. */
function buildBannerChrome(theme: ThemeSetting): BannerChrome {
  const { host, shadow } = createShadowHost({
    className: 'pg-deanon-host',
    styles: BANNER_STYLES,
  });

  const banner = document.createElement('div');
  banner.className = 'pg-banner pg-design-surface';
  banner.dataset.theme = theme;
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');

  const iconEl = document.createElement('span');
  iconEl.className = 'pg-banner-icon';
  iconEl.setAttribute('aria-hidden', 'true');

  const countEl = document.createElement('span');
  countEl.className = 'pg-banner-text pg-design-muted';

  const revealBtn = document.createElement('button');
  revealBtn.className = 'pg-banner-btn pg-design-button';
  revealBtn.id = 'pg-reveal-btn';
  revealBtn.textContent = 'Reveal originals';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'pg-banner-btn pg-banner-copy pg-design-button pg-design-button-subtle';
  copyBtn.id = 'pg-copy-btn';
  copyBtn.title = 'Copy restored text';
  copyBtn.textContent = COPY_LABEL;

  banner.append(iconEl, countEl, revealBtn, copyBtn);
  shadow.append(banner);

  return { host, countEl, revealBtn, copyBtn };
}

const COPY_LABEL = 'Copy';
const COPY_FEEDBACK_MS = 1500;

/** Show a transient outcome on the copy button, then restore its idle label. */
function flashLabel(button: HTMLButtonElement, label: string): void {
  button.textContent = label;
  setTimeout(() => {
    button.textContent = COPY_LABEL;
  }, COPY_FEEDBACK_MS);
}

/**
 * Wire the copy button to `readText`, calling it at click time so any user
 * edits to the reply's fields are reflected in what gets copied. The writer
 * is injectable for tests; failures are surfaced on the button because a
 * clipboard write fails silently when the document lost focus or lacks the
 * permission.
 */
function wireCopyButton(
  copyBtn: HTMLButtonElement,
  readText: () => string,
  writeClipboard: (text: string) => Promise<void> = (text) => navigator.clipboard.writeText(text),
): void {
  copyBtn.addEventListener('click', () => {
    writeClipboard(readText())
      .then(() => flashLabel(copyBtn, 'Copied!'))
      .catch((err) => {
        logger.warn('Copy to clipboard failed:', err);
        flashLabel(copyBtn, 'Copy failed');
      });
  });
}

function buildRevealLayer(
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

function buildReplacementFragment(text: string, resolve: TokenResolver): DocumentFragment | null {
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

/**
 * Reveal colours are applied inline because the revealed spans are appended to
 * the reply in the page's own DOM, outside this banner's shadow root, so the
 * banner stylesheet cannot style them. The group table in `entity-group-style`
 * is the only place their colours are defined.
 */
function applyRevealHighlight(element: HTMLElement, entityTypeKey: string): void {
  const colors = revealColorsForEntityType(entityTypeKey);
  element.style.borderRadius = '3px';
  element.style.padding = '1px 3px';
  element.style.fontWeight = '500';
  element.style.background = colors.background;
  element.style.color = colors.color;
}

function hideOriginalContent(responseElement: HTMLElement): {
  hiddenElements: HiddenElementState[];
  hiddenTextNodes: HiddenTextState[];
} {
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

function restoreOriginalContent(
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

const BANNER_STYLES = `
  ${SHADOW_DESIGN_SYSTEM_STYLES}

  .pg-banner {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px;
    margin-bottom: 6px;
    border-radius: var(--radius-md);
    font-size: 12px;
    line-height: 1.4;
  }

  .pg-banner-icon {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--color-success);
    box-shadow: 0 0 0 3px rgb(34 197 94 / 16%);
    flex: 0 0 auto;
  }

  .pg-banner-text { flex: 1; }

  .pg-banner-btn {
    padding: 5px 9px;
    font-size: 11px;
  }

  .pg-revealed-formfield {
    display: block;
    padding: 6px 8px;
    margin: 4px 0;
    border: 1px dashed rgba(148, 163, 184, 0.5);
    border-radius: 4px;
  }
`;
