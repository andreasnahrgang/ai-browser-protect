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

import type { ResolveResult } from '../../shared/placeholder-resolver';
import { isInEditableRegion } from '../shared/editable-region';
import { SHADOW_DESIGN_SYSTEM_STYLES } from '../shared/shadow-design-system';
import {
  buildRevealLayer,
  collectFormControls,
  hideOriginalContent,
  restoreOriginalContent,
  type FormControl,
  type HiddenElementState,
  type HiddenTextState,
} from './de-anon-reveal';

/** Resolves the tokens currently in scope wherever they occur in `text`. */
export type TokenResolver = (text: string) => ResolveResult;

export interface DeAnonBannerOptions {
  /** Visual theme to render in. Defaults to `dark`. */
  theme?: 'dark' | 'light';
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
  /** Called when the user reveals or copies originals. Count only, never the values. */
  onReveal?: (count: number) => void;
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

/** Concatenate the response's textContent with the current `.value` of
 *  every descendant form control. Newline-separated so placeholders
 *  embedded in different fields cannot fuse into spurious tokens. */
function buildCombinedText(
  root: HTMLElement,
  controls: FormControl[],
): string {
  const parts: string[] = [root.textContent || ''];
  for (const control of controls) {
    if (control.value) parts.push(control.value);
  }
  return parts.join('\n');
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

  // Don't attach twice
  if (responseElement.dataset.pgBanner === 'attached') return null;

  // Revealing replaces the region it annotates. Doing that to a message box
  // would write original values into text about to be sent.
  if (isInEditableRegion(responseElement)) return null;

  /** The reply's text as this banner is allowed to read it. */
  const currentText = (): string =>
    readFormControls
      ? buildCombinedText(responseElement, collectFormControls(responseElement))
      : responseElement.textContent || '';

  const totalRevealable = (): number => resolve(currentText()).matches.length;

  if (totalRevealable() === 0) return null;

  // Claim the element only once a banner is actually going to be rendered.
  // Marking it before the bail-out above would permanently suppress the
  // banner for any element first inspected while its content was still
  // streaming and had nothing resolvable yet.
  responseElement.dataset.pgBanner = 'attached';

  // Create banner host with Shadow DOM
  const host = document.createElement('div');
  host.className = 'pg-deanon-host';
  const shadow = host.attachShadow({ mode: 'closed' });

  let revealed = false;
  let overlayEl: HTMLElement | null = null;
  let hiddenElements: HiddenElementState[] = [];
  let hiddenTextNodes: HiddenTextState[] = [];

  shadow.innerHTML = `
    <style>${BANNER_STYLES}</style>
    <div class="pg-banner pg-design-surface" role="status" aria-live="polite">
      <span class="pg-banner-icon" aria-hidden="true"></span>
      <span class="pg-banner-text pg-design-muted"></span>
      <button class="pg-banner-btn pg-design-button" id="pg-reveal-btn">Reveal originals</button>
      <button class="pg-banner-btn pg-banner-copy pg-design-button pg-design-button-subtle" id="pg-copy-btn" title="Copy restored text">Copy</button>
    </div>
  `;

  (shadow.querySelector('.pg-banner') as HTMLElement).dataset.theme = theme;

  const countEl = shadow.querySelector('.pg-banner-text') as HTMLElement;
  const revealBtn = shadow.getElementById('pg-reveal-btn')!;
  const copyBtn = shadow.getElementById('pg-copy-btn')!;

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
      options.onReveal?.(resolve(currentText()).matches.length);
    } else {
      hideRevealed();
      renderCount();
    }
  });

  copyBtn.addEventListener('click', () => {
    // Re-collect at click time so any user edits to artifact text fields
    // are reflected in what gets copied.
    const resolved = resolve(currentText());
    const deAnon = resolved.deAnonText;
    options.onReveal?.(resolved.matches.length);
    navigator.clipboard.writeText(deAnon).then(() => {
      copyBtn.textContent = 'Copied!';
      setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1500);
    });
  });

  // Insert banner before the response element
  responseElement.parentElement?.insertBefore(host, responseElement);

  const detach = (): void => {
    if (revealed) hideRevealed();
    host.remove();
    delete responseElement.dataset.pgBanner;
  };

  return { element: responseElement, refresh: renderCount, detach };
}

const BANNER_STYLES = `
  ${SHADOW_DESIGN_SYSTEM_STYLES}

  .pg-banner {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px;
    margin-bottom: 6px;
    border-radius: var(--pg-radius-md);
    font-size: 12px;
    line-height: 1.4;
  }

  .pg-banner-icon {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--pg-color-success);
    box-shadow: 0 0 0 3px rgb(34 197 94 / 16%);
    flex: 0 0 auto;
  }

  .pg-banner-text { flex: 1; }

  .pg-banner-btn {
    padding: 5px 9px;
    font-size: 11px;
  }

  .pg-revealed {
    border-radius: 3px;
    padding: 1px 3px;
    font-weight: 500;
  }

  .pg-revealed-formfield {
    display: block;
    padding: 6px 8px;
    margin: 4px 0;
    border: 1px dashed rgba(148, 163, 184, 0.5);
    border-radius: 4px;
  }
  .pg-revealed-person { background: rgba(239, 68, 68, 0.2); color: #fca5a5; }
  .pg-revealed-email { background: rgba(59, 130, 246, 0.2); color: #93c5fd; }
  .pg-revealed-phone { background: rgba(234, 179, 8, 0.2); color: #fde047; }
  .pg-revealed-credit_card { background: rgba(168, 85, 247, 0.2); color: #c4b5fd; }
  .pg-revealed-ssn { background: rgba(236, 72, 153, 0.2); color: #f9a8d4; }
  .pg-revealed-iban { background: rgba(168, 85, 247, 0.2); color: #c4b5fd; }
  .pg-revealed-ip_address { background: rgba(20, 184, 166, 0.2); color: #5eead4; }
  .pg-revealed-location { background: rgba(34, 197, 94, 0.2); color: #86efac; }
  .pg-revealed-organization { background: rgba(249, 115, 22, 0.2); color: #fdba74; }
  .pg-revealed-date { background: rgba(99, 102, 241, 0.2); color: #a5b4fc; }
  .pg-revealed-misc { background: rgba(148, 163, 184, 0.2); color: #cbd5e1; }
`;
