/**
 * Privacy Guardrail — Page Status Chip (Shadow DOM)
 *
 * Persistent page-level chip surfacing degraded-protection states on
 * supported chat pages. Renders one reason at a time and supports
 * per-session minimization without permanent dismissal.
 */

import type { ThemeSetting } from '../../shared/message-types';
import { chipReasonMessage, type ChipMessage, type ChipReason } from '../../shared/page-status-chip-reason';

import { CHIP_STYLES } from './page-status-chip-styles';

const SESSION_STORAGE_KEY = 'pg_page_status_chip_minimized';

export interface PageStatusChipCallbacks {
  onMinimizeChange?: (minimized: boolean) => void;
}

export class PageStatusChip {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private mounted = false;
  private currentReason: string | null = null;
  private currentMessage: ChipMessage | null = null;
  private minimized: boolean;
  private theme: ThemeSetting;
  private readonly callbacks: PageStatusChipCallbacks;

  constructor(theme: ThemeSetting = 'dark', callbacks: PageStatusChipCallbacks = {}) {
    this.theme = theme;
    this.callbacks = callbacks;
    this.minimized = readSessionMinimized();
    this.host = document.createElement('div');
    this.host.id = 'pg-page-status-chip-host';
    this.shadow = this.host.attachShadow({ mode: 'open' });
  }

  setTheme(theme: ThemeSetting): void {
    this.theme = theme;
    if (this.mounted) this.render();
  }

  /** Update the displayed reason; pass null to remove the chip. */
  update(reason: string | null, message?: ChipMessage): void {
    if (
      reason === this.currentReason
      && (reason === null) === !this.mounted
      && sameMessage(message ?? null, this.currentMessage)
    ) return;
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

  getReason(): string | null {
    return this.currentReason;
  }

  dispose(): void {
    if (!this.mounted) return;
    this.host.remove();
    this.mounted = false;
  }

  private render(): void {
    if (!this.currentReason) return;
    const { title, detail } = this.currentMessage ?? chipReasonMessage(this.currentReason as ChipReason);
    const level = this.currentMessage?.level ?? 'degraded';
    const minimizedAttr = this.minimized ? 'true' : 'false';
    const toggleLabel = this.minimized ? 'Expand status' : 'Minimize status';
    const toggleGlyph = this.minimized ? '+' : '−';
    this.shadow.innerHTML = `
      <style>${CHIP_STYLES}</style>
      <div class="pg-chip" data-theme="${this.theme}" data-level="${level}" data-minimized="${minimizedAttr}" data-reason="${this.currentReason}" role="status" aria-live="polite">
        <div class="pg-chip-header">
          <span class="pg-chip-title">${escapeHtml(title)}</span>
          <button class="pg-chip-toggle" type="button" aria-label="${toggleLabel}" data-action="toggle">${toggleGlyph}</button>
        </div>
        <div class="pg-chip-detail">${escapeHtml(detail)}</div>
      </div>
    `;
    const toggleButton = this.shadow.querySelector('[data-action="toggle"]');
    toggleButton?.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setMinimized(!this.minimized);
    });
    if (this.minimized) {
      const root = this.shadow.querySelector('.pg-chip');
      root?.addEventListener('click', () => this.setMinimized(false));
    }
  }
}

function sameMessage(a: ChipMessage | null, b: ChipMessage | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.title === b.title && a.detail === b.detail && a.level === b.level;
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

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return ch;
    }
  });
}
