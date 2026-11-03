/**
 * Privacy Guardrail — Transient Indicator (Shadow DOM)
 *
 * Non-blocking pill for short-lived status messages such as init progress
 * or init failure. Auto-fades and removes itself; showing a newer message
 * replaces the one already on screen.
 */

import type { ThemeSetting } from '../../shared/protocol/settings-types';

import { SHADOW_DESIGN_SYSTEM_STYLES } from './shared/shadow-design-system';
import { createShadowHost } from './shared/shadow-host';

const FADE_OUT_MS = 300;

const STYLES = `
  ${SHADOW_DESIGN_SYSTEM_STYLES}

  .pg-transient-indicator {
    position: fixed;
    bottom: 80px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483646;
    padding: 8px 16px;
    border-radius: var(--radius-md);
    font-size: 13px;
    pointer-events: none;
    transition: opacity ${FADE_OUT_MS}ms;
  }
`;

export function showTransientIndicator(
  text: string,
  durationMs: number,
  theme: ThemeSetting,
): void {
  document.getElementById('pg-transient-indicator-host')?.remove();

  const { host, shadow } = createShadowHost({
    id: 'pg-transient-indicator-host',
    styles: STYLES,
  });

  const pill = document.createElement('div');
  pill.className = 'pg-transient-indicator pg-design-surface';
  pill.dataset.theme = theme;
  pill.setAttribute('role', 'status');
  pill.setAttribute('aria-live', 'polite');
  pill.textContent = text;

  shadow.append(pill);
  document.body.appendChild(host);

  window.setTimeout(() => {
    pill.style.opacity = '0';
    window.setTimeout(() => host.remove(), FADE_OUT_MS);
  }, durationMs);
}
