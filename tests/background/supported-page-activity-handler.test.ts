import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';

jest.mock('../../src/shared/persistence/storage', () => ({
  loadSettings: jest.fn(),
}));

jest.mock('../../src/background/offscreen-documents/offscreen-lifecycle', () => ({
  scheduleOffscreenIdleUnload: jest.fn(),
}));

const mockIsSupportedPageUrl = jest.fn();

jest.mock('../../src/background/supported-page', () => ({
  isSupportedPageUrl: (...args: unknown[]) => mockIsSupportedPageUrl(...args),
}));

jest.mock('../../src/background/system-check-runtime', () => ({
  ensureSystemCheckResult: jest.fn(async () => ({ ok: true, value: {} })),
}));

jest.mock('../../src/background/local-ai-runtime', () => ({
  isLocalAiWarmupInFlight: jest.fn(() => false),
  startLocalAiWarmup: jest.fn(async () => ({ mode: 'transformers', state: 'ready' })),
}));

jest.mock('../../src/shared/local-ai/warmup-gate', () => ({
  shouldAutoWarmLocalAi: jest.fn(() => true),
}));

import * as lifecycle from '../../src/background/offscreen-documents/offscreen-lifecycle';
import * as runtime from '../../src/background/local-ai-runtime';
import * as systemCheck from '../../src/background/system-check-runtime';
import * as warmupGate from '../../src/shared/local-ai/warmup-gate';
import * as storage from '../../src/shared/persistence/storage';
import {
  clearSupportedPageVisibility,
  ensureSupportedPageVisibilityLoaded,
  noteSupportedPageVisibility,
} from '../../src/background/supported-page-activity';
import { recordSupportedPageVisibility } from '../../src/background/supported-page-activity-handler';

const mockedLifecycle = lifecycle as jest.Mocked<typeof lifecycle>;
const mockedRuntime = runtime as jest.Mocked<typeof runtime>;
const mockedSystemCheck = systemCheck as jest.Mocked<typeof systemCheck>;
const mockedWarmupGate = warmupGate as jest.Mocked<typeof warmupGate>;
const mockedStorage = storage as jest.Mocked<typeof storage>;

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const SENDER = {
  id: 'test-extension-id',
  tab: { id: 3, url: 'https://chatgpt.com/c/1' },
} as chrome.runtime.MessageSender;

beforeEach(() => {
  jest.clearAllMocks();
  (globalThis as { chrome?: unknown }).chrome = {
    storage: {
      session: {
        get: jest.fn().mockResolvedValue({}),
        set: jest.fn().mockResolvedValue(undefined),
        remove: jest.fn().mockResolvedValue(undefined),
      },
    },
    tabs: { query: jest.fn().mockResolvedValue([{ id: 3, url: 'https://chatgpt.com/c/1' }]) },
  };
  clearSupportedPageVisibility();

  mockedStorage.loadSettings.mockResolvedValue({ ...DEFAULT_SETTINGS });
  mockIsSupportedPageUrl.mockReturnValue(true);
  mockedLifecycle.scheduleOffscreenIdleUnload.mockResolvedValue(undefined);
});

describe('recordSupportedPageVisibility', () => {
  test('ignores senders without a tab id', async () => {
    await recordSupportedPageVisibility({} as chrome.runtime.MessageSender, true);

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBeNull();
  });

  test('forgets a tab that went hidden and re-evaluates the idle deadline', async () => {
    noteSupportedPageVisibility(3);

    await recordSupportedPageVisibility(SENDER, false);
    await flush();

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBeNull();
    expect(mockedLifecycle.scheduleOffscreenIdleUnload).toHaveBeenCalled();
    expect(mockedRuntime.startLocalAiWarmup).not.toHaveBeenCalled();
  });

  test('ignores pages that are not supported', async () => {
    mockIsSupportedPageUrl.mockReturnValue(false);

    await recordSupportedPageVisibility(SENDER, true);

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBeNull();
    expect(mockedRuntime.startLocalAiWarmup).not.toHaveBeenCalled();
  });

  test('ignores a disabled extension before recording the page', async () => {
    mockedStorage.loadSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, enabled: false });

    await recordSupportedPageVisibility(SENDER, true);

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBeNull();
  });

  test('ignores a page while the NER provider is off', async () => {
    mockedStorage.loadSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, nerProvider: 'off' });

    await recordSupportedPageVisibility(SENDER, true);
    await flush();

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBeNull();
    expect(mockedRuntime.startLocalAiWarmup).not.toHaveBeenCalled();
  });

  test('records the tab but skips the warm-up when the system check fails', async () => {
    mockedSystemCheck.ensureSystemCheckResult.mockResolvedValueOnce({
      ok: false,
      error: 'system check unavailable',
    });

    await recordSupportedPageVisibility(SENDER, true);
    await flush();

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBe(3);
    expect(mockedRuntime.startLocalAiWarmup).not.toHaveBeenCalled();
  });

  test('records the tab and warms Local AI when it is the foreground supported page', async () => {
    await recordSupportedPageVisibility(SENDER, true);
    await flush();

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBe(3);
    expect(mockedLifecycle.scheduleOffscreenIdleUnload).toHaveBeenCalled();
    expect(mockedRuntime.startLocalAiWarmup).toHaveBeenCalledTimes(1);
  });

  test('does not record or warm when the reporting tab is not the active one', async () => {
    (chrome.tabs.query as jest.Mock).mockResolvedValue([{ id: 9 }]);

    await recordSupportedPageVisibility(SENDER, true);

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBeNull();
    expect(mockedRuntime.startLocalAiWarmup).not.toHaveBeenCalled();
  });

  test('skips the warm-up when the user turned activity warm-up off', async () => {
    mockedStorage.loadSettings.mockResolvedValue({
      ...DEFAULT_SETTINGS,
      autoWarmLocalAiOnActiveSupportedPage: false,
    });

    await recordSupportedPageVisibility(SENDER, true);
    await flush();

    expect((await ensureSupportedPageVisibilityLoaded()).tabId).toBe(3);
    expect(mockedSystemCheck.ensureSystemCheckResult).not.toHaveBeenCalled();
    expect(mockedRuntime.startLocalAiWarmup).not.toHaveBeenCalled();
  });

  test('skips the warm-up while another load is already in flight', async () => {
    mockedRuntime.isLocalAiWarmupInFlight.mockReturnValueOnce(true);

    await recordSupportedPageVisibility(SENDER, true);
    await flush();

    expect(mockedRuntime.startLocalAiWarmup).not.toHaveBeenCalled();
  });

  test('respects the resource gate when the system check disallows warming', async () => {
    mockedWarmupGate.shouldAutoWarmLocalAi.mockReturnValueOnce(false);

    await recordSupportedPageVisibility(SENDER, true);
    await flush();

    expect(mockedSystemCheck.ensureSystemCheckResult).toHaveBeenCalled();
    expect(mockedRuntime.startLocalAiWarmup).not.toHaveBeenCalled();
  });
});
