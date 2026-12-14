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
    // Static template only: every variable part arrives as textContent or a
    // dataset value, so a reason/detail string can never become markup.
    this.shadow.innerHTML = `
      <style>${CHIP_STYLES}</style>
      <div class="pg-chip" role="status" aria-live="polite">
        <div class="pg-chip-header">
          <span class="pg-chip-title"></span>
          <button class="pg-chip-toggle" type="button" data-action="toggle"></button>
        </div>
        <div class="pg-chip-detail"></div>
      </div>
    `;
    const root = this.shadow.querySelector('.pg-chip') as HTMLElement;
    root.dataset.theme = this.theme;
    root.dataset.level = level;
    root.dataset.minimized = this.minimized ? 'true' : 'false';
    root.dataset.reason = this.currentReason;
    (this.shadow.querySelector('.pg-chip-title') as HTMLElement).textContent = title;
    (this.shadow.querySelector('.pg-chip-detail') as HTMLElement).textContent = detail;
    const toggleButton = this.shadow.querySelector('[data-action="toggle"]') as HTMLButtonElement;
    toggleButton.setAttribute('aria-label', this.minimized ? 'Expand status' : 'Minimize status');
    toggleButton.textContent = this.minimized ? '+' : '−';
    toggleButton.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setMinimized(!this.minimized);
    });
    if (this.minimized) {
      root.addEventListener('click', () => this.setMinimized(false));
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

