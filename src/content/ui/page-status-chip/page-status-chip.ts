/**
 * Privacy Guardrail — Page Status Chip (Shadow DOM)
 *
 * Persistent page-level chip surfacing degraded-protection states on
 * supported chat pages. Renders one reason at a time and supports
 * per-session minimization without permanent dismissal.
 */

import type { ThemeSetting } from '../../../shared/protocol/settings-types';

import { chipReasonMessage, type ChipMessage, type ChipReason } from './page-status-chip-reason';
import { SHADOW_DESIGN_SYSTEM_STYLES } from '../shared/shadow-design-system';
import { createShadowHost } from '../shared/shadow-host';

const CHIP_STYLES = `
  ${SHADOW_DESIGN_SYSTEM_STYLES}

  .pg-chip {
    position: fixed;
    bottom: 16px;
    left: 16px;
    z-index: 2147483645;
    max-width: min(320px, calc(100vw - 32px));
    border-radius: var(--radius-lg);
    font-size: 12px;
    line-height: 1.4;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    pointer-events: auto;
  }

  .pg-chip-header {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .pg-chip-title {
    font-weight: 600;
    flex: 1;
  }

  .pg-chip-toggle {
    appearance: none;
    background: transparent;
    border: 0;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-size: 14px;
    line-height: 1;
    padding: 2px 6px;
    border-radius: 4px;
    opacity: 0.75;
  }

  .pg-chip-toggle:hover { opacity: 1; }

  .pg-chip-toggle:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .pg-chip-detail {
    font-size: 12px;
  }

  .pg-chip[data-minimized="true"] {
    padding: 6px 10px;
    cursor: pointer;
  }

  .pg-chip[data-minimized="true"] .pg-chip-detail {
    display: none;
  }
`;

const SESSION_STORAGE_KEY = 'pg_page_status_chip_minimized';

export interface PageStatusChipCallbacks {
  onMinimizeChange?: (minimized: boolean) => void;
}

export class PageStatusChip {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private styleEl: HTMLStyleElement;
  private mounted = false;
  private currentReason: ChipReason | null = null;
  private currentMessage: ChipMessage | null = null;
  private minimized: boolean;
  private theme: ThemeSetting;
  private readonly callbacks: PageStatusChipCallbacks;

  constructor(theme: ThemeSetting = 'dark', callbacks: PageStatusChipCallbacks = {}) {
    this.theme = theme;
    this.callbacks = callbacks;
    this.minimized = readSessionMinimized();
    const { host, shadow, style } = createShadowHost({
      id: 'pg-page-status-chip-host',
      styles: CHIP_STYLES,
    });
    this.host = host;
    this.shadow = shadow;
    this.styleEl = style;
  }

  setTheme(theme: ThemeSetting): void {
    this.theme = theme;
    if (this.mounted) this.render();
  }

  /** Update the displayed reason; pass null to remove the chip. */
  update(reason: ChipReason | null, message?: ChipMessage): void {
    if (
      reason === this.currentReason &&
      (reason === null) === !this.mounted &&
      sameMessage(message ?? null, this.currentMessage)
    )
      return;
    this.currentReason = reason;
    this.currentMessage = message ?? null;

    if (reason === null) {
      this.dispose();
      return;
    }

    if (!this.mounted) {
      document.body.appendChild(this.host);
      this.mounted = true;
    }
    this.render();
  }

  setMinimized(minimized: boolean): void {
    if (this.minimized === minimized) return;
    this.minimized = minimized;
    writeSessionMinimized(minimized);
    if (this.mounted) this.render();
    this.callbacks.onMinimizeChange?.(minimized);
  }

  isMinimized(): boolean {
    return this.minimized;
  }

  isMounted(): boolean {
    return this.mounted;
  }

  getReason(): ChipReason | null {
    return this.currentReason;
  }

  dispose(): void {
    if (!this.mounted) return;
    this.host.remove();
    this.mounted = false;
  }

  private render(): void {
    if (!this.currentReason) return;
    const { title, detail } = this.currentMessage ?? chipReasonMessage(this.currentReason);

    const root = document.createElement('div');
    root.className = 'pg-chip pg-design-surface';
    root.dataset.theme = this.theme;
    root.dataset.minimized = this.minimized ? 'true' : 'false';
    root.dataset.reason = this.currentReason;
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');

    const header = document.createElement('div');
    header.className = 'pg-chip-header';

    const titleEl = document.createElement('span');
    titleEl.className = 'pg-chip-title';
    titleEl.textContent = title;

    const toggleButton = document.createElement('button');
    toggleButton.className = 'pg-chip-toggle';
    toggleButton.type = 'button';
    toggleButton.dataset.action = 'toggle';
    toggleButton.setAttribute('aria-label', this.minimized ? 'Expand status' : 'Minimize status');
    toggleButton.textContent = this.minimized ? '+' : '−';
    toggleButton.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setMinimized(!this.minimized);
    });

    const detailEl = document.createElement('div');
    detailEl.className = 'pg-chip-detail pg-design-muted';
    detailEl.textContent = detail;

    header.append(titleEl, toggleButton);
    root.append(header, detailEl);
    if (this.minimized) {
      root.addEventListener('click', () => this.setMinimized(false));
    }
    this.shadow.replaceChildren(this.styleEl, root);
  }
}

function sameMessage(a: ChipMessage | null, b: ChipMessage | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.title === b.title && a.detail === b.detail;
}

function readSessionMinimized(): boolean {
  try {
    return window.sessionStorage?.getItem(SESSION_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionMinimized(minimized: boolean): void {
  try {
    if (minimized) {
      window.sessionStorage?.setItem(SESSION_STORAGE_KEY, '1');
    } else {
      window.sessionStorage?.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // sessionStorage may be blocked (e.g. third-party context). The chip
    // simply forgets the preference on the next page load — acceptable per
    // the per-session minimize semantics.
  }
}
