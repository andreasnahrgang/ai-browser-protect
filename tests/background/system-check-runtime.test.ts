import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import { Settings } from '../../src/shared/protocol/settings-types';

import {
  SYSTEM_CHECK_STORAGE_KEY,
  buildSystemCheckResult,
  loadSystemCheckResult,
} from '../../src/shared/persistence/system-check-storage';

jest.mock('../../src/shared/persistence/storage', () => ({
  loadSettings: jest.fn(),
  saveSettings: jest.fn(),
}));

jest.mock('../../src/background/offscreen-documents/offscreen-lifecycle', () => ({
  SYSTEM_CHECK_DOCUMENT: {
    url: 'system-check/system-check-offscreen.html',
    justification: 'test',
    closeOnFinish: true,
  },
  closeOffscreenBestEffort: jest.fn(),
  scheduleOffscreenIdleUnload: jest.fn(),
  withExclusiveOffscreen: jest.fn(),
  withDetectionOperation: jest.fn(),
}));

jest.mock('../../src/background/supported-page-activity', () => ({
  ensureSupportedPageVisibilityLoaded: jest.fn(async () => ({ tabId: null, at: 0 })),
  hasRecentForegroundSupportedPageVisibility: jest.fn(),
}));

jest.mock('../../src/shared/protocol/runtime-transport', () => ({
  ...jest.requireActual('../../src/shared/protocol/runtime-transport'),
  sendMessageTyped: jest.fn(),
}));

import * as lifecycle from '../../src/background/offscreen-documents/offscreen-lifecycle';
import * as systemCheckStorage from '../../src/shared/persistence/system-check-storage';
import * as supportedPage from '../../src/background/supported-page-activity';
import * as storage from '../../src/shared/persistence/storage';
import { sendMessageTyped } from '../../src/shared/protocol/runtime-transport';
import * as orchestrator from '../../src/background/system-check-runtime';

const mockedLifecycle = lifecycle as jest.Mocked<typeof lifecycle>;
const mockedSupportedPage = supportedPage as jest.Mocked<typeof supportedPage>;
const mockedStorage = storage as jest.Mocked<typeof storage>;
const mockedSendMessage = sendMessageTyped as jest.MockedFunction<typeof sendMessageTyped>;

describe('system check runtime', () => {
  let store: Record<string, unknown>;
  let settings: Settings;
  let signals: { browserMemoryGb?: number; webGpu: 'available' | 'unavailable' | 'unknown' };

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    store = {};
    settings = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };
    signals = { browserMemoryGb: 8, webGpu: 'available' };

    (globalThis as any).chrome = {
      storage: {
        local: {
          get: jest.fn(async (key: string) => ({ [key]: store[key] })),
          set: jest.fn(async (value: Record<string, unknown>) => {
            store = { ...store, ...value };
          }),
        },
      },
      tabs: { query: jest.fn().mockResolvedValue([]) },
    };

    mockedLifecycle.closeOffscreenBestEffort.mockResolvedValue(undefined);
    mockedSupportedPage.hasRecentForegroundSupportedPageVisibility.mockResolvedValue(false);
    mockedLifecycle.withDetectionOperation.mockImplementation(async (operation) => operation());
    mockedLifecycle.withExclusiveOffscreen.mockImplementation((async (
      _document: unknown,
      operation: () => Promise<unknown>,
    ) => operation()) as never);

    mockedStorage.loadSettings.mockImplementation(async () => settings);
    mockedStorage.saveSettings.mockImplementation(async (patch) => {
      settings = { ...settings, ...patch };
    });

    mockedSendMessage.mockImplementation((async (request: { type: string }) => {
      if (request.type === 'COLLECT_SYSTEM_SIGNALS') {
        return { type: 'SYSTEM_SIGNALS', payload: signals };
      }
      return { ok: true };
    }) as never);
  });

  async function seedResult(overrides: Partial<ReturnType<typeof buildSystemCheckResult>> = {}) {
    const seeded = {
      // Stored results are normalized on load, which recomputes the tier from
      // the memory signal — seed memory so the tier survives that round trip.
      ...buildSystemCheckResult({
        browserMemoryGb: overrides.browserMemoryGb ?? 8,
        webGpu: 'available',
      }),
      ...overrides,
    };
    store[SYSTEM_CHECK_STORAGE_KEY] = seeded;
    return seeded;
  }

  type SeededResult = Awaited<ReturnType<typeof seedResult>>;

  async function flush(rounds = 10): Promise<void> {
    for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  }

  describe('ensureSystemCheckResult', () => {
    test('returns the stored result without re-collecting signals', async () => {
      const seeded = await seedResult({
        localAiState: 'enabled-low-memory-override',
        lowMemoryOverride: true,
      });

      const outcome = await orchestrator.ensureSystemCheckResult();

      expect(outcome).toEqual({ ok: true, value: seeded });
      expect(mockedLifecycle.withExclusiveOffscreen).not.toHaveBeenCalled();
      expect(mockedSendMessage).not.toHaveBeenCalled();
    });

    test('collects passive signals through an exclusive system-check document', async () => {
      const outcome = await orchestrator.ensureSystemCheckResult();

      expect(mockedLifecycle.withExclusiveOffscreen).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'system-check/system-check-offscreen.html',
          closeOnFinish: true,
        }),
        expect.any(Function),
      );
      expect(mockedSendMessage).toHaveBeenCalledWith({ type: 'COLLECT_SYSTEM_SIGNALS' });
      expect(outcome).toEqual({
        ok: true,
        value: expect.objectContaining({ tier: 'ok', recommendation: 'none' }),
      });
      expect(await loadSystemCheckResult()).toEqual(
        expect.objectContaining({ tier: 'ok', localAiState: 'enabled' }),
      );
    });

    test('concurrent callers share a single passive collection', async () => {
      const pendingCollections: Array<(value: unknown) => void> = [];
      mockedSendMessage.mockImplementation((async (request: { type: string }) => {
        if (request.type === 'COLLECT_SYSTEM_SIGNALS') {
          return new Promise((resolve) => {
            pendingCollections.push(resolve);
          });
        }
        return { ok: true };
      }) as never);

      const first = orchestrator.ensureSystemCheckResult();
      const second = orchestrator.ensureSystemCheckResult();
      await flush(30);

      const collections = mockedSendMessage.mock.calls.filter(
        ([request]) => (request as { type?: string }).type === 'COLLECT_SYSTEM_SIGNALS',
      );
      expect(collections).toHaveLength(1);
      expect(mockedLifecycle.withExclusiveOffscreen).toHaveBeenCalledTimes(1);

      for (const release of pendingCollections) {
        release({ type: 'SYSTEM_SIGNALS', payload: signals });
      }
      const [a, b] = await Promise.all([first, second]);
      expect(a).toEqual(b);
    });

    test('returns a failed outcome instead of persisting fallback signals', async () => {
      mockedSendMessage.mockResolvedValue({ ok: false, error: 'GPU probe failed' });

      await expect(orchestrator.ensureSystemCheckResult()).resolves.toEqual({
        ok: false,
        error: 'GPU probe failed',
      });
      expect(await loadSystemCheckResult()).toBeNull();
    });

    test('resolves a storage read rejection to an outcome instead of rejecting', async () => {
      (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(
        new Error('storage unavailable'),
      );

      await expect(orchestrator.ensureSystemCheckResult()).resolves.toEqual({
        ok: false,
        error: 'storage unavailable',
      });
    });

    test('auto-disables Local AI for a critical result and flags the pending modal', async () => {
      signals = { browserMemoryGb: 2, webGpu: 'available' };

      const outcome = await orchestrator.ensureSystemCheckResult();

      expect(mockedStorage.saveSettings).toHaveBeenCalledWith({ nerProvider: 'off' });
      expect(outcome).toEqual({
        ok: true,
        value: expect.objectContaining({
          tier: 'critical',
          recommendation: 'auto-disable-local-ai',
          localAiState: 'off-low-memory-auto',
          criticalModal: 'pending',
        }),
      });
      expect(mockedLifecycle.closeOffscreenBestEffort).toHaveBeenCalled();
    });

    test('restores Local AI when a stale auto-disable no longer applies', async () => {
      await seedResult({
        browserMemoryGb: 4,
        tier: 'warning',
        recommendation: 'warn',
        localAiState: 'off-low-memory-auto',
        criticalModal: 'dismissed',
      });
      settings = { ...settings, nerProvider: 'off' };

      const outcome = await orchestrator.ensureSystemCheckResult();

      expect(mockedStorage.saveSettings).toHaveBeenCalledWith({ nerProvider: 'transformers' });
      expect(outcome).toEqual({
        ok: true,
        value: expect.objectContaining({
          localAiState: 'enabled',
          criticalModal: 'none',
          lowMemoryOverride: false,
        }),
      });
    });

    test('keeps the auto-disable while the system tier is still critical', async () => {
      const seeded = await seedResult({
        browserMemoryGb: 2,
        tier: 'critical',
        recommendation: 'auto-disable-local-ai',
        localAiState: 'off-low-memory-auto',
      });
      settings = { ...settings, nerProvider: 'off' };

      const outcome = await orchestrator.ensureSystemCheckResult();

      expect(mockedStorage.saveSettings).not.toHaveBeenCalled();
      expect(outcome).toEqual({ ok: true, value: seeded });
    });
  });

  describe('rerunSystemCheck', () => {
    test('rebuilds the result and requests the critical recommendation', async () => {
      await seedResult({ tier: 'ok', recommendation: 'none' });
      signals = { browserMemoryGb: 2, webGpu: 'available' };

      const outcome = await orchestrator.rerunSystemCheck();

      expect(outcome).toEqual({
        ok: true,
        value: {
          status: expect.objectContaining({
            tier: 'critical',
            recommendation: 'auto-disable-local-ai',
          }),
          pendingCriticalRecommendation: true,
        },
      });
    });

    test('does not request the recommendation for a non-critical rerun', async () => {
      await seedResult();

      const outcome = await orchestrator.rerunSystemCheck();

      expect(outcome).toEqual({
        ok: true,
        value: expect.objectContaining({ pendingCriticalRecommendation: false }),
      });
    });

    test('returns a failed signal collection as an outcome', async () => {
      mockedSendMessage.mockResolvedValue({ ok: false, error: 'GPU probe failed' });

      await expect(orchestrator.rerunSystemCheck()).resolves.toEqual({
        ok: false,
        error: 'GPU probe failed',
      });
    });

    test('resolves a storage rejection to an outcome instead of rejecting', async () => {
      await seedResult();
      (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(
        new Error('storage unavailable'),
      );

      await expect(orchestrator.rerunSystemCheck()).resolves.toEqual({
        ok: false,
        error: 'storage unavailable',
      });
    });
  });

  describe('applyCriticalRecommendation', () => {
    test('fails when no system check has been stored', async () => {
      const outcome = await orchestrator.applyCriticalRecommendation(true);

      expect(outcome).toEqual({ ok: false, error: 'No stored system check result' });
    });

    test('accepting turns Local AI off and records the auto-disable', async () => {
      await seedResult({
        browserMemoryGb: 2,
        tier: 'critical',
        recommendation: 'auto-disable-local-ai',
        criticalModal: 'pending',
      });

      const outcome = await orchestrator.applyCriticalRecommendation(true);

      expect(mockedStorage.saveSettings).toHaveBeenCalledWith({ nerProvider: 'off' });
      expect(mockedLifecycle.closeOffscreenBestEffort).toHaveBeenCalled();
      expect(outcome).toEqual({
        ok: true,
        value: expect.objectContaining({
          localAiState: 'off-low-memory-auto',
          criticalModal: 'pending',
        }),
      });
    });

    test('declining records the decline without changing the provider', async () => {
      await seedResult({
        browserMemoryGb: 2,
        tier: 'critical',
        recommendation: 'auto-disable-local-ai',
      });

      const outcome = await orchestrator.applyCriticalRecommendation(false);

      expect(mockedStorage.saveSettings).not.toHaveBeenCalled();
      expect(outcome.ok).toBe(true);
      const status: SeededResult | null = outcome.ok ? outcome.value : null;
      expect(status?.recommendationDeclinedAt).toEqual(expect.any(Number));
    });

    test('fails when the record disappears before the decline is written', async () => {
      await seedResult({
        browserMemoryGb: 2,
        tier: 'critical',
        recommendation: 'auto-disable-local-ai',
      });
      jest.spyOn(systemCheckStorage, 'recordRecommendationDeclined').mockResolvedValue(null);

      await expect(orchestrator.applyCriticalRecommendation(false)).resolves.toEqual({
        ok: false,
        error: 'No stored system check result',
      });
    });

    test('resolves a storage rejection to an outcome instead of rejecting', async () => {
      await seedResult();
      mockedStorage.loadSettings.mockRejectedValueOnce(new Error('storage unavailable'));

      await expect(orchestrator.applyCriticalRecommendation(true)).resolves.toEqual({
        ok: false,
        error: 'storage unavailable',
      });
    });
  });

  describe('setLocalAiDetection', () => {
    test('enabling on a critical tier records a low-memory override', async () => {
      await seedResult({
        browserMemoryGb: 2,
        tier: 'critical',
        recommendation: 'auto-disable-local-ai',
      });
      settings = { ...settings, nerProvider: 'off' };

      const outcome = await orchestrator.setLocalAiDetection(true);

      expect(mockedStorage.saveSettings).toHaveBeenCalledWith({ nerProvider: 'transformers' });
      expect(outcome).toEqual({
        ok: true,
        value: expect.objectContaining({
          localAiState: 'enabled-low-memory-override',
          lowMemoryOverride: true,
        }),
      });
    });

    test('enabling on an ok tier records a plain enable', async () => {
      await seedResult({ tier: 'ok', recommendation: 'none', localAiState: 'off-user-choice' });

      const outcome = await orchestrator.setLocalAiDetection(true);

      expect(outcome).toEqual({
        ok: true,
        value: expect.objectContaining({ localAiState: 'enabled' }),
      });
    });

    test('disabling records the user choice and closes the runtime', async () => {
      await seedResult();

      const outcome = await orchestrator.setLocalAiDetection(false);

      expect(mockedStorage.saveSettings).toHaveBeenCalledWith({ nerProvider: 'off' });
      expect(mockedLifecycle.closeOffscreenBestEffort).toHaveBeenCalled();
      expect(outcome).toEqual({
        ok: true,
        value: expect.objectContaining({ localAiState: 'off-user-choice' }),
      });
    });

    test('fails when the record disappears before the enable is written', async () => {
      await seedResult({ tier: 'ok', recommendation: 'none', localAiState: 'off-user-choice' });
      jest.spyOn(systemCheckStorage, 'recordLocalAiEnabled').mockResolvedValue(null);

      await expect(orchestrator.setLocalAiDetection(true)).resolves.toEqual({
        ok: false,
        error: 'No stored system check result',
      });
    });

    test('resolves a settings write rejection to an outcome instead of rejecting', async () => {
      await seedResult({ tier: 'ok', recommendation: 'none', localAiState: 'off-user-choice' });
      mockedStorage.saveSettings.mockRejectedValueOnce(new Error('settings write failed'));

      await expect(orchestrator.setLocalAiDetection(true)).resolves.toEqual({
        ok: false,
        error: 'settings write failed',
      });
    });
  });

  describe('dismissCriticalLocalAiModal', () => {
    test('fails when no system check has been stored', async () => {
      await expect(orchestrator.dismissCriticalLocalAiModal()).resolves.toEqual({
        ok: false,
        error: 'No stored system check result',
      });
    });

    test('marks the one-time modal dismissed', async () => {
      await seedResult({ criticalModal: 'pending' });

      const outcome = await orchestrator.dismissCriticalLocalAiModal();

      expect(outcome).toEqual({
        ok: true,
        value: expect.objectContaining({ criticalModal: 'dismissed' }),
      });
    });

    test('resolves a storage rejection to an outcome instead of rejecting', async () => {
      await seedResult({ criticalModal: 'pending' });
      (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(
        new Error('storage unavailable'),
      );

      await expect(orchestrator.dismissCriticalLocalAiModal()).resolves.toEqual({
        ok: false,
        error: 'storage unavailable',
      });
    });
  });
});
