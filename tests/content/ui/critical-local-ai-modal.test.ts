/** @jest-environment jsdom */

import { CriticalLocalAiModal } from '../../../src/content/ui/critical-local-ai-modal';

describe('CriticalLocalAiModal', () => {
  const originalAttachShadow = HTMLElement.prototype.attachShadow;

  beforeEach(() => {
    document.body.innerHTML = '';
    jest.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function attachOpenShadow(
      this: HTMLElement,
      init: ShadowRootInit,
    ): ShadowRoot {
      return originalAttachShadow.call(this, { ...init, mode: 'open' });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('shows low-memory auto-disable copy and pattern-only tradeoff', () => {
    const modal = new CriticalLocalAiModal('dark', {
      onDismiss: jest.fn(),
      onOpenSettings: jest.fn(),
    });

    modal.show();

    expect(modal.isMounted()).toBe(true);
    const text = document.getElementById('pg-critical-local-ai-modal-host')?.shadowRoot
      ?.textContent;
    expect(text).toContain('Local AI detection is off');
    expect(text).toContain('browser-reported memory');
    expect(text).toContain('Pattern detection remains active');
    expect(text).toContain('Names, organizations, locations, and context-only PII may be missed');
  });

  test('dismisses once and persists through callback', async () => {
    const onDismiss = jest.fn().mockResolvedValue(undefined);
    const modal = new CriticalLocalAiModal('light', {
      onDismiss,
      onOpenSettings: jest.fn(),
    });

    modal.show();
    await modal.dismiss();
    await modal.dismiss();

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(modal.isMounted()).toBe(false);
  });

  test('settings action opens settings then persists dismissal', async () => {
    const onOpenSettings = jest.fn().mockResolvedValue(undefined);
    const onDismiss = jest.fn().mockResolvedValue(undefined);
    const modal = new CriticalLocalAiModal('dark', { onDismiss, onOpenSettings });

    modal.show();
    await modal.openSettings();

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(modal.isMounted()).toBe(false);
  });

  test('takes the modal down even when the dismiss callback rejects', async () => {
    // Regression: a rejected persistence call left the page-obscuring modal
    // stuck on screen forever (dispose only ran after the awaited callback).
    const onDismiss = jest.fn().mockRejectedValue(new Error('storage unavailable'));
    const modal = new CriticalLocalAiModal('dark', {
      onDismiss,
      onOpenSettings: jest.fn(),
    });

    modal.show();
    await expect(modal.dismiss()).resolves.toBeUndefined();

    expect(modal.isMounted()).toBe(false);
    expect(document.getElementById('pg-critical-local-ai-modal-host')).toBeNull();
  });

  test('takes the modal down even when the settings callback rejects', async () => {
    const onOpenSettings = jest.fn().mockRejectedValue(new Error('no options page'));
    const onDismiss = jest.fn().mockResolvedValue(undefined);
    const modal = new CriticalLocalAiModal('dark', { onDismiss, onOpenSettings });

    modal.show();
    await expect(modal.openSettings()).resolves.toBeUndefined();

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(modal.isMounted()).toBe(false);
  });

  test('Escape dismisses the modal', async () => {
    const onDismiss = jest.fn().mockResolvedValue(undefined);
    const modal = new CriticalLocalAiModal('dark', {
      onDismiss,
      onOpenSettings: jest.fn(),
    });

    modal.show();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await Promise.resolve();

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(modal.isMounted()).toBe(false);
  });

  test('focus moves into the dialog on show and is restored on dispose', () => {
    const outside = document.createElement('button');
    outside.textContent = 'page';
    document.body.appendChild(outside);
    outside.focus();

    const modal = new CriticalLocalAiModal('dark', {
      onDismiss: jest.fn(),
      onOpenSettings: jest.fn(),
    });
    modal.show();

    const shadow = document.getElementById('pg-critical-local-ai-modal-host')!.shadowRoot!;
    expect(shadow.activeElement).not.toBeNull();

    modal.dispose();
    expect(document.activeElement).toBe(outside);

    outside.remove();
  });

  test('Tab cycles focus within the dialog instead of escaping it', () => {
    const modal = new CriticalLocalAiModal('dark', {
      onDismiss: jest.fn(),
      onOpenSettings: jest.fn(),
    });
    modal.show();

    const shadow = document.getElementById('pg-critical-local-ai-modal-host')!.shadowRoot!;
    const buttons = Array.from(shadow.querySelectorAll('button'));

    // Tab from the last button wraps to the first.
    buttons[buttons.length - 1].focus();
    shadow.host.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true }),
    );

    const active = shadow.activeElement;
    expect(buttons).toContain(active);
    expect(active).toBe(buttons[0]);
  });
});
