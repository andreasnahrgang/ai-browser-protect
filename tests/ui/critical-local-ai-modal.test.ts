/** @jest-environment jsdom */

import { CriticalLocalAiModal } from '../../src/ui/critical-local-ai-modal/critical-local-ai-modal';

describe('CriticalLocalAiModal', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  test('shows low-memory auto-disable copy and pattern-only tradeoff', () => {
    const modal = new CriticalLocalAiModal('dark', {
      onDismiss: jest.fn(),
      onOpenSettings: jest.fn(),
    });

    modal.show();

    expect(modal.isMounted()).toBe(true);
    const text = document.getElementById('pg-critical-local-ai-modal-host')?.shadowRoot?.textContent;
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
  test('treats a markup payload as a theme value, never as markup', () => {
    const payload = '<img src=x onerror="alert(1)">';
    const modal = new CriticalLocalAiModal(payload as 'dark', {
      onDismiss: jest.fn(),
      onOpenSettings: jest.fn(),
    });
    modal.show();

    const shadow = document.getElementById('pg-critical-local-ai-modal-host')?.shadowRoot as ShadowRoot;
    expect(shadow.querySelector('img')).toBeNull();
    expect(shadow.querySelector('.pg-critical-modal')?.getAttribute('data-theme')).toBe(payload);
  });

});
