/**
 * Privacy Guardrail — Scanning Indicator (Shadow DOM)
 *
 * Persistent status toast shown while PII detection is actively running.
 */

import { MS_PER_SECOND } from '../constants';
import type { ThemeSetting } from '../../shared/protocol/settings-types';

import { SHADOW_DESIGN_SYSTEM_STYLES } from './shared/shadow-design-system';
import { createShadowHost } from './shared/shadow-host';

const SCANNING_INDICATOR_STYLES = `
  ${SHADOW_DESIGN_SYSTEM_STYLES}

  .pg-indicator {
    position: fixed;
    bottom: 80px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483646;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px 8px 12px;
    border-radius: var(--radius-md);
    font-size: 13px;
    line-height: 1.4;
    pointer-events: auto;
    white-space: nowrap;
    animation: pg-design-pop-in 160ms ease-out;
  }

  .pg-status-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--color-accent);
    box-shadow: var(--glow-accent);
    flex: 0 0 auto;
  }

  .pg-indicator[data-state="warning"] .pg-status-dot {
    background: var(--color-warning);
    box-shadow: var(--glow-warning);
  }

  .pg-label {
    display: inline;
  }

  .pg-ellipsis {
    display: inline-block;
    min-width: 1.6em;
  }

  .pg-ellipsis::after {
    content: '.';
    display: inline-block;
    text-align: left;
    animation: pg-ellipsis-cycle 1.2s steps(1, end) infinite;
  }

  .pg-cancel {
    margin-left: 4px;
    padding: 5px 9px;
  }

  .pg-counter {
    color: inherit;
  }

  @keyframes pg-ellipsis-cycle {
    0%, 33.333% {
      content: '.';
    }

    33.334%, 66.666% {
      content: '..';
    }

    66.667%, 100% {
      content: '...';
    }
  }

  @media (max-width: 420px) {
    .pg-indicator {
      max-width: calc(100vw - 32px);
      white-space: normal;
    }
  }
`;

export class ScanningIndicator {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private indicatorEl: HTMLDivElement | null = null;
  private labelEl: HTMLSpanElement | null = null;
  private counterEl: HTMLSpanElement | null = null;
  private mounted = false;
  // Every pending escalation and the counter share one registry, so dispose
  // has exactly one place to stop anything the indicator scheduled.
  private readonly timers = new Map<number, 'timeout' | 'interval'>();
  private startTimeMs: number | null = null;
  private cancelInvoked = false;
  private readonly theme: ThemeSetting;
  private readonly onCancel?: () => void;
  private readonly keydownHandler = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.mounted) return;
    event.preventDefault();
    this.invokeCancel();
  };

  constructor(theme: ThemeSetting = 'dark', onCancel?: () => void) {
    this.theme = theme;
    this.onCancel = onCancel;
    const { host, shadow } = createShadowHost({
      id: 'pg-scanning-indicator-host',
      styles: SCANNING_INDICATOR_STYLES,
    });
    this.host = host;
    this.shadow = shadow;
    this.render();
  }

  start(): void {
    if (this.mounted) {
      return;
    }

    this.indicatorEl?.setAttribute('data-state', 'active');
    this.setLabel('Scanning for personal data');
    this.hideCounter();
    document.body.appendChild(this.host);
    this.mounted = true;
    this.cancelInvoked = false;
    this.startTimeMs = Date.now();
    document.addEventListener('keydown', this.keydownHandler, true);
    this.scheduleTierTwoEscalation();
    this.scheduleTierThreeCounter();
    this.scheduleTierFourWarning();
  }

  isMounted(): boolean {
    return this.mounted;
  }

  dispose(): void {
    this.clearTimers();

    if (!this.mounted) {
      return;
    }

    this.host.remove();
    this.mounted = false;
    document.removeEventListener('keydown', this.keydownHandler, true);
  }

  private render(): void {
    const indicator = document.createElement('div');
    indicator.className = 'pg-indicator pg-design-surface';
    indicator.dataset.theme = this.theme;
    indicator.dataset.state = 'active';
    indicator.setAttribute('role', 'status');
    indicator.setAttribute('aria-live', 'polite');
    indicator.setAttribute('aria-atomic', 'true');

    const statusDot = document.createElement('span');
    statusDot.className = 'pg-status-dot';
    statusDot.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.className = 'pg-label pg-design-muted';
    label.textContent = 'Scanning for personal data';

    const counter = document.createElement('span');
    counter.className = 'pg-counter';

    const ellipsis = document.createElement('span');
    ellipsis.className = 'pg-ellipsis';
    ellipsis.setAttribute('aria-hidden', 'true');

    const cancel = document.createElement('button');
    cancel.className = 'pg-cancel pg-design-button pg-design-button-subtle';
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => {
      this.invokeCancel();
    });

    indicator.append(statusDot, label, counter, ellipsis, cancel);
    this.shadow.append(indicator);

    this.indicatorEl = indicator;
    this.labelEl = label;
    this.counterEl = counter;
  }

  private invokeCancel(): void {
    if (this.cancelInvoked) return;
    this.cancelInvoked = true;
    this.onCancel?.();
  }

  private scheduleTierTwoEscalation(): void {
    this.scheduleTimeout(() => {
      this.setLabel('Still scanning');
    }, 2000);
  }

  private scheduleTierThreeCounter(): void {
    this.scheduleTimeout(() => {
      this.setLabel('Still scanning');
      this.updateCounterText();
      const id = window.setInterval(() => {
        this.updateCounterText();
      }, 1000);
      this.timers.set(id, 'interval');
    }, 15000);
  }

  private scheduleTierFourWarning(): void {
    this.scheduleTimeout(() => {
      this.indicatorEl?.setAttribute('data-state', 'warning');
      this.setLabel('This is taking unusually long');
    }, 120000);
  }

  private scheduleTimeout(callback: () => void, delayMs: number): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      callback();
    }, delayMs);
    this.timers.set(id, 'timeout');
  }

  private clearTimers(): void {
    for (const [id, kind] of this.timers) {
      if (kind === 'interval') clearInterval(id);
      else clearTimeout(id);
    }
    this.timers.clear();
    this.startTimeMs = null;
  }

  private setLabel(text: string): void {
    if (this.labelEl) {
      this.labelEl.textContent = text;
    }
  }

  private hideCounter(): void {
    if (this.counterEl) {
      this.counterEl.textContent = '';
    }
  }

  private updateCounterText(): void {
    if (!this.counterEl || this.startTimeMs === null) {
      return;
    }

    const elapsedSeconds = Math.floor((Date.now() - this.startTimeMs) / MS_PER_SECOND);
    this.counterEl.textContent = ` · ${elapsedSeconds}s`;
  }
}
