/** @jest-environment jsdom */

import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { SYSTEM_CHECK_STORAGE_KEY, buildSystemCheckResult } from '../../src/shared/system-check-storage';
import { VAULT_SESSION_KEY } from '../../src/shared/crypto/vault-key-store';
import { createSettingsSync } from '../../src/content/settings-sync';

type Listener = (changes: any, areaName: string) => void;
type MessageListener = (message: any, sender: any, sendResponse: (response: any) => void) => void;

function setup(extra: Record<string, unknown> = {}) {
  let settings = { ...DEFAULT_SETTINGS };
  let messageListener: MessageListener | undefined;
  let storageListener: Listener | undefined;

  const interceptor = {
    setEnabled: jest.fn(),
    setFailClosed: jest.fn(),
    setEnforcementMode: jest.fn(),
  };
  const clipboardInterceptor = {
    setTheme: jest.fn(),
    setEnabled: jest.fn(),
  };
  const chip = { setTheme: jest.fn() };
  const deps = {
    getSettings: jest.fn(() => settings),
    setSettings: jest.fn((next: any) => { settings = next; }),
    interceptor,
    clipboardInterceptor,
    getPageStatusChip: jest.fn(() => chip),
    refreshPageStatusChip: jest.fn(),
    reportSupportedPageActivity: jest.fn(),
    reportVisibility: jest.fn(),
    reloadVaultAndScope: jest.fn(async () => undefined),
    reloadVaultFromStorage: jest.fn(async () => undefined),
    setSystemStatus: jest.fn(),
    loadManagedSettings: jest.fn(async () => ({ ...settings, minConfidence: 0.77 })),
    getComposerMatch: jest.fn(() => 'exact'),
  };

  (globalThis as any).chrome = {
    runtime: {
      onMessage: { addListener: jest.fn((fn: MessageListener) => { messageListener = fn; }) },
    },
    storage: {
      onChanged: { addListener: jest.fn((fn: Listener) => { storageListener = fn; }) },
    },
  };

  const sync = createSettingsSync({ ...deps, ...extra } as any);
  sync.registerMessageListener();
  sync.startStorageListener();

  return {
    sync,
    deps,
    interceptor,
    clipboardInterceptor,
    chip,
    getSettings: () => settings,
    send: (message: any) => new Promise<any>((resolve) => messageListener?.(message, {}, resolve)),
    fire: (message: any) => messageListener?.(message, {}, () => undefined),
    change: (changes: any, area = 'local') => storageListener?.(changes, area),
  };
}

describe('content settings sync', () => {
  test('applies settings to interceptor, clipboard, chip and activity', () => {
    const h = setup();
    const next = { ...DEFAULT_SETTINGS, enabled: false, failClosed: true, theme: 'light' as const };

    h.sync.apply(next);

    expect(h.deps.setSettings).toHaveBeenCalledWith(next);
    expect(h.interceptor.setEnabled).toHaveBeenCalledWith(false);
    expect(h.interceptor.setFailClosed).toHaveBeenCalledWith(true);
    expect(h.interceptor.setEnforcementMode).toHaveBeenCalled();
    expect(h.clipboardInterceptor.setTheme).toHaveBeenCalledWith('light');
    expect(h.clipboardInterceptor.setEnabled).toHaveBeenCalledWith(false);
    expect(h.chip.setTheme).toHaveBeenCalledWith('light');
    expect(h.deps.refreshPageStatusChip).toHaveBeenCalled();
    expect(h.deps.reportSupportedPageActivity).toHaveBeenCalledWith(false, true);
  });

  test('forwards the typing review mode to the send gate', () => {
    const sendGate = { setMode: jest.fn() };
    const h = setup({ sendGate });

    h.sync.apply({ ...DEFAULT_SETTINGS, typingReview: 'warn' });
    expect(sendGate.setMode).toHaveBeenCalledWith('warn');

    h.sync.apply({ ...DEFAULT_SETTINGS, enabled: false, typingReview: 'warn' });
    expect(sendGate.setMode).toHaveBeenLastCalledWith('off');
  });

  test('answers page protection state synchronously', async () => {
    const h = setup();
    const response = await h.send({ type: 'GET_PAGE_PROTECTION_STATE' });
    expect(response).toEqual({ type: 'PAGE_PROTECTION_STATE', payload: { composerMatch: 'exact' } });
  });

  test('applies SETTINGS_UPDATED messages', async () => {
    const h = setup();
    const next = { ...DEFAULT_SETTINGS, minConfidence: 0.9 };
    h.fire({ type: 'SETTINGS_UPDATED', payload: next });
    expect(h.deps.setSettings).toHaveBeenCalledWith(next);
  });

  test('re-reads managed settings on a local settings change', async () => {
    const h = setup();
    h.change({ pg_settings: { oldValue: {}, newValue: { ...DEFAULT_SETTINGS, minConfidence: 0.1 } } });

    await Promise.resolve();
    await Promise.resolve();

    expect(h.deps.loadManagedSettings).toHaveBeenCalled();
    expect(h.getSettings().minConfidence).toBe(0.77);
  });

  test('reloads the encrypted vault on vault and session changes', () => {
    const h = setup();
    h.change({ pg_identity_vault: { newValue: { records: [] } } });
    h.change({ [VAULT_SESSION_KEY]: { newValue: 'key' } }, 'session');

    expect(h.deps.reloadVaultFromStorage).toHaveBeenCalledTimes(2);
  });

  test('updates the chip on system-check storage changes', () => {
    const h = setup();
    const status = buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, 100);
    h.change({ [SYSTEM_CHECK_STORAGE_KEY]: { newValue: status } });

    expect(h.deps.setSystemStatus).toHaveBeenCalledWith(status);
    expect(h.deps.refreshPageStatusChip).toHaveBeenCalled();
  });
});
