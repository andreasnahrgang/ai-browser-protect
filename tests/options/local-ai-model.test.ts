import { get } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import {
  SYSTEM_CHECK_STORAGE_KEY,
  buildSystemCheckResult,
  type SystemCheckResult,
} from '../../src/shared/system-check-storage';
import type { Settings, SystemCompatibilityStatus } from '../../src/shared/message-types';

const SETTINGS_KEY = 'pg_settings';

function setupHarness(opts: { systemStatus?: SystemCheckResult } = {}) {
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: { ...DEFAULT_SETTINGS },
  };
  if (opts.systemStatus) store[SYSTEM_CHECK_STORAGE_KEY] = opts.systemStatus;

  const sendMessage = jest.fn(async () => ({}));
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
        set: jest.fn(async (value: Record<string, unknown>) => { Object.assign(store, value); }),
        remove: jest.fn(async (key: string) => { delete store[key]; }),
      },
    },
    runtime: { sendMessage },
    tabs: { query: jest.fn().mockResolvedValue([]), sendMessage: jest.fn() },
  };

  return { store, sendMessage };
}

async function createModel() {
  const { createLocalAiModel } = await import('../../src/options/local-ai-model');
  let currentSettings: Settings | null = null;
  const applied: Settings[] = [];
  const saveAndBroadcast = jest.fn(async () => undefined);
  const kit = createLocalAiModel({
    getSettings: () => currentSettings ?? { ...DEFAULT_SETTINGS },
    applySettings: (settings) => {
      currentSettings = settings;
      applied.push(settings);
    },
    saveAndBroadcast,
  });
  return { kit, applied, saveAndBroadcast };
}

describe('options local AI model — debug system check', () => {
  test('applying a scenario stores the result and its settings patch', async () => {
    const previous = {
      ...buildSystemCheckResult({ browserMemoryGb: 16, webGpu: 'available' }, 100),
      runtimeState: 'ready' as const,
    };
    const h = setupHarness({ systemStatus: previous });
    const { kit, applied } = await createModel();

    await kit.model.applyDebugSystemCheckScenario('critical-auto-disabled');

    expect(h.store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(expect.objectContaining({
      tier: 'critical',
      localAiState: 'off-low-memory-auto',
      criticalModal: 'pending',
      runtimeState: 'ready',
    }));
    expect((h.store[SETTINGS_KEY] as Settings).nerProvider).toBe('off');
    expect(applied.at(-1)?.nerProvider).toBe('off');
    expect(get(kit.model.systemCompatibility)).toEqual(expect.objectContaining({
      tier: 'critical',
      localAiState: 'off-low-memory-auto',
    }));
  });

  test('clearing the scenario removes storage, blanks the store, then reloads status', async () => {
    const h = setupHarness({
      systemStatus: buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, 100),
    });
    const loaded: SystemCompatibilityStatus = {
      ...buildSystemCheckResult({ browserMemoryGb: 8, webGpu: 'available' }, 200),
    };
    h.sendMessage.mockResolvedValue({
      type: 'SYSTEM_COMPATIBILITY_STATUS',
      payload: loaded,
    });
    const { kit } = await createModel();

    await kit.model.clearDebugSystemCheck();

    expect(chrome.storage.local.remove).toHaveBeenCalledWith(SYSTEM_CHECK_STORAGE_KEY);
    expect(h.store[SYSTEM_CHECK_STORAGE_KEY]).toBeUndefined();
    expect(h.sendMessage).toHaveBeenCalledWith({ type: 'GET_SYSTEM_COMPATIBILITY_STATUS' });
    expect(get(kit.model.systemCompatibility)).toEqual(loaded);
  });

  test('writes the local AI settings through the shared save path', async () => {
    setupHarness();
    const { kit, saveAndBroadcast } = await createModel();

    await kit.model.setLocalAiUnloadTimeoutMs(600_000);
    await kit.model.setKeepLocalAiLoadedWhileActive(false);
    await kit.model.setAutoWarmLocalAiOnActiveSupportedPage(false);
    await kit.model.setNerModelChoice('bardsai#q4f16');

    expect(saveAndBroadcast).toHaveBeenCalledWith({ localAiUnloadTimeoutMs: 600_000 });
    expect(saveAndBroadcast).toHaveBeenCalledWith({ keepLocalAiLoadedWhileActive: false });
    expect(saveAndBroadcast).toHaveBeenCalledWith({ autoWarmLocalAiOnActiveSupportedPage: false });
    expect(saveAndBroadcast).toHaveBeenCalledWith(
      expect.objectContaining({ nerModel: expect.any(String) }),
    );
  });

  test('disables Local AI and reloads the effective settings', async () => {
    const h = setupHarness();
    h.sendMessage.mockResolvedValue({
      type: 'SYSTEM_COMPATIBILITY_STATUS',
      payload: buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, 100),
    });
    const { kit, applied } = await createModel();

    await kit.model.setLocalAiDetection(false);

    expect(h.sendMessage).toHaveBeenCalledWith({
      type: 'SET_LOCAL_AI_DETECTION',
      payload: { enabled: false },
    });
    expect(applied.at(-1)).toBeDefined();
  });

  test('reruns the system check and applies a critical recommendation', async () => {
    const h = setupHarness();
    const status = buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, 100);
    h.sendMessage.mockResolvedValueOnce({
      type: 'SYSTEM_COMPATIBILITY_STATUS',
      payload: status,
      pendingCriticalRecommendation: false,
    });
    const { kit } = await createModel();

    await kit.model.rerunSystemCheck();

    expect(get(kit.model.systemCompatibility)).toEqual(status);
  });

});
