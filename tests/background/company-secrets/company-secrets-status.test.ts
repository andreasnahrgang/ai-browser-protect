import {
  getCompanySecretsStatus,
  readCompanySecretsStatus,
  resetCompanySecretsStatus,
  restoreCompanySecretsStatus,
  setCompanySecretsStatus,
} from '../../../src/background/company-secrets/company-secrets-status';
import { COMPANY_SECRET_STORAGE_KEYS } from '../../../src/shared/protocol/company-secrets';
import type { CompanySecretsStatus } from '../../../src/shared/company-secrets/status';

function status(overrides: Partial<CompanySecretsStatus> = {}): CompanySecretsStatus {
  return {
    hostState: 'reachable',
    source: 'native',
    packId: 'fixture-pack',
    packVersion: '1.0.0',
    signatureState: 'verified',
    activeRuleCount: 10,
    rejectedRules: [],
    lastSyncAt: 1_700_000_000_000,
    lastError: null,
    lastErrorCode: null,
    cacheAgeHours: null,
    ...overrides,
  };
}

describe('company secrets status store', () => {
  beforeEach(() => {
    (chrome.storage.local.get as jest.Mock).mockReset().mockResolvedValue({});
    (chrome.storage.local.set as jest.Mock).mockReset().mockResolvedValue(undefined);
    (chrome.storage.local.remove as jest.Mock).mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    resetCompanySecretsStatus();
  });

  test('starts empty: no sync has completed', () => {
    expect(getCompanySecretsStatus()).toBeNull();
  });

  test('stores a complete status and returns the normalized copy', () => {
    const next = status();
    expect(setCompanySecretsStatus(next)).toBe(true);
    expect(getCompanySecretsStatus()).toEqual(next);
    expect(getCompanySecretsStatus()).not.toBe(next);
  });

  test('ignores a malformed status instead of replacing the known-good one', () => {
    const known = status();
    setCompanySecretsStatus(known);

    expect(setCompanySecretsStatus({ hostState: 'reachable' })).toBe(false);
    expect(getCompanySecretsStatus()).toEqual(known);
  });

  test('reset forgets the status', () => {
    setCompanySecretsStatus(status());
    resetCompanySecretsStatus();
    expect(getCompanySecretsStatus()).toBeNull();
  });

  test('restore returns the in-memory status without reading storage', async () => {
    setCompanySecretsStatus(status());
    (chrome.storage.local.get as jest.Mock).mockClear();

    await expect(restoreCompanySecretsStatus()).resolves.toEqual(status());
    expect(chrome.storage.local.get).not.toHaveBeenCalled();
  });

  test('works without a storage API instead of throwing', async () => {
    const chromeGlobal = (globalThis as { chrome?: unknown }).chrome;
    delete (globalThis as { chrome?: unknown }).chrome;
    try {
      expect(setCompanySecretsStatus(status())).toBe(true);
      resetCompanySecretsStatus();
      await expect(restoreCompanySecretsStatus()).resolves.toBeNull();
    } finally {
      (globalThis as { chrome?: unknown }).chrome = chromeGlobal;
    }
  });

  test('persists the normalized status and clears it on reset', () => {
    const next = status();
    setCompanySecretsStatus(next);

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      [COMPANY_SECRET_STORAGE_KEYS.STATUS]: next,
    });

    resetCompanySecretsStatus();
    expect(chrome.storage.local.remove).toHaveBeenCalledWith(COMPANY_SECRET_STORAGE_KEYS.STATUS);
  });

  test('restores the persisted status after a worker restart', async () => {
    const stored = status({ source: 'cache', cacheAgeHours: 3 });
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      [COMPANY_SECRET_STORAGE_KEYS.STATUS]: stored,
    });

    await expect(restoreCompanySecretsStatus()).resolves.toEqual(stored);
    expect(getCompanySecretsStatus()).toEqual(stored);
  });

  test('discards a malformed stored record instead of rendering it', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      [COMPANY_SECRET_STORAGE_KEYS.STATUS]: { hostState: 'reachable' },
    });
    await expect(restoreCompanySecretsStatus()).resolves.toBeNull();
    expect(getCompanySecretsStatus()).toBeNull();
  });

  test('read prefers memory and only reads storage when empty', async () => {
    const next = status();
    setCompanySecretsStatus(next);

    await expect(readCompanySecretsStatus()).resolves.toEqual(next);
    expect(chrome.storage.local.get).not.toHaveBeenCalled();

    resetCompanySecretsStatus();
    (chrome.storage.local.get as jest.Mock).mockClear();
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      [COMPANY_SECRET_STORAGE_KEYS.STATUS]: next,
    });

    await expect(readCompanySecretsStatus()).resolves.toEqual(next);
    expect(chrome.storage.local.get).toHaveBeenCalledWith(COMPANY_SECRET_STORAGE_KEYS.STATUS);
  });

  test('keeps the last in-memory status when a restore read rejects', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(
        new Error('storage unavailable'),
      );

      await expect(restoreCompanySecretsStatus()).resolves.toBeNull();
      expect(warn).toHaveBeenCalledWith(
        '[PG:background] Reading company secrets status failed:',
        expect.any(Error),
      );
    } finally {
      warn.mockRestore();
    }
  });
});
