/** @jest-environment jsdom */

import { showTransientIndicator } from '../../../src/content/ui/transient-indicator';

function host(): HTMLElement | null {
  return document.getElementById('pg-transient-indicator-host');
}

function pill(): HTMLElement | null {
  return host()?.shadowRoot?.querySelector('.pg-transient-indicator') ?? null;
}

describe('showTransientIndicator', () => {
  const originalAttachShadow = HTMLElement.prototype.attachShadow;

  beforeEach(() => {
    document.body.innerHTML = '';
    jest.useFakeTimers();
    jest.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function attachOpenShadow(
      this: HTMLElement,
      init: ShadowRootInit,
    ): ShadowRoot {
      return originalAttachShadow.call(this, { ...init, mode: 'open' });
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('mounts a closed-shadow design-system surface with the requested theme', () => {
    showTransientIndicator('Scanning…', 1000, 'light');

    const indicator = pill();
    expect(indicator?.classList.contains('pg-design-surface')).toBe(true);
    expect(indicator?.getAttribute('data-theme')).toBe('light');
    expect(indicator?.getAttribute('role')).toBe('status');
    expect(indicator?.textContent).toBe('Scanning…');
  });

  test('a newer message replaces the one already on screen', () => {
    showTransientIndicator('First', 1000, 'dark');
    const firstHost = host();
    showTransientIndicator('Second', 1000, 'dark');

    expect(host()).not.toBe(firstHost);
    expect(document.querySelectorAll('#pg-transient-indicator-host')).toHaveLength(1);
    expect(pill()?.textContent).toBe('Second');
  });

  test('fades out and removes itself when the duration elapses', () => {
    showTransientIndicator('Done', 500, 'dark');
    expect(pill()?.style.opacity).not.toBe('0');

    jest.advanceTimersByTime(500);
    expect(pill()?.style.opacity).toBe('0');

    jest.advanceTimersByTime(300);
    expect(host()).toBeNull();
  });
});
