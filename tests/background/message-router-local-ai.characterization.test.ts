import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { SYSTEM_CHECK_STORAGE_KEY, buildSystemCheckResult } from '../../src/shared/system-check-storage';

jest.mock('../../src/background/offscreen-lifecycle', () => ({
  cancelOffscreenBestEffort: jest.fn(),
  canceledResponse: jest.fn(),
  closeOffscreenBestEffort: jest.fn(),
  consumeCanceledDetection: jest.fn(),
  ensureOffscreen: jest.fn(),
  rememberCanceledDetection: jest.fn(),
  withOffscreenOperation: jest.fn(),
}));
jest.mock('../../src/background/system-check-orchestrator', () => ({
  collectPassiveSignals: jest.fn(),
  ensureSystemCheckResult: jest.fn(),
}));

type MessageListener = (message: any, sender: any, sendResponse: (response: any) => void) => boolean;

const SETTINGS_KEY = 'pg_settings';
const RUNTIME_ID = 'test-extension-id';
const NO_RESPONSE = Symbol('no-response');
const OPTIONS_SENDER = {
  id: RUNTIME_ID,
  url: `chrome-extension://${RUNTIME_ID}/options/options.html`,
};
const CONTENT_SENDER = {
  id: RUNTIME_ID,
  url: 'https://chatgpt.com/c/1',
  tab: { id: 7, url: 'https://chatgpt.com/c/1' },
};

const okResult = (overrides: Record<string, unknown> = {}) => ({
  ...buildSystemCheckResult({ browserMemoryGb: 16, webGpu: 'available' }, 100),
  ...overrides,
});
const criticalResult = (overrides: Record<string, unknown> = {}) => ({
  ...buildSystemCheckResult({ browserMemoryGb: 2, webGpu: 'available' }, 100),
  ...overrides,
});

interface Harness {
  send: (message: any, sender?: any) => Promise<any>;
  store: Record<string, unknown>;
  getMock: jest.Mock;
  setMock: jest.Mock;
  ensureSystemCheckResult: jest.Mock;
  closeOffscreenBestEffort: jest.Mock;
}

async function setupHarness(opts: {
  settings?: Record<string, unknown>;
  stored?: Record<string, unknown>;
  ensureResponse?: any;
} = {}): Promise<Harness> {
  jest.resetModules();
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...opts.settings },
    ...opts.stored,
  };
  let listener: MessageListener | undefined;

  const ensureSystemCheckResult = jest.requireMock('../../src/background/system-check-orchestrator')
    .ensureSystemCheckResult as jest.Mock;
  const closeOffscreenBestEffort = jest.requireMock('../../src/background/offscreen-lifecycle')
    .closeOffscreenBestEffort as jest.Mock;
  ensureSystemCheckResult.mockReset();
  if (opts.ensureResponse !== undefined) {
    ensureSystemCheckResult.mockResolvedValue(opts.ensureResponse);
  }
  closeOffscreenBestEffort.mockReset().mockResolvedValue(undefined);

  const getMock = jest.fn(async (keys: string | string[]) => (
    Array.isArray(keys)
      ? Object.fromEntries(keys.map((key) => [key, store[key]]))
      : { [keys]: store[keys] }
  ));
  const setMock = jest.fn(async (value: Record<string, unknown>) => {
    Object.assign(store, value);
  });
  const removeMock = jest.fn(async (keys: string | string[]) => {
    for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
  });

  (globalThis as any).chrome = {
    storage: {
      local: { get: getMock, set: setMock, remove: removeMock },
      onChanged: { addListener: jest.fn() },
    },
    runtime: {
      id: RUNTIME_ID,
      onMessage: { addListener: jest.fn((fn: MessageListener) => { listener = fn; }) },
      sendMessage: jest.fn().mockResolvedValue({}),
      getURL: jest.fn((path: string) => `chrome-extension://${RUNTIME_ID}/${path}`),
    },
    tabs: {
      create: jest.fn(),
      query: jest.fn().mockResolvedValue([]),
      sendMessage: jest.fn(),
    },
  };

  const { registerBackgroundMessageRouter } = await import('../../src/background/message-router');
  registerBackgroundMessageRouter();

  return {
    send: (message: any, sender: any = OPTIONS_SENDER) => new Promise<any>((resolve) => {
      const keep = listener?.(message, sender, resolve);
      if (keep === false) resolve(NO_RESPONSE);
    }),
    store,
    getMock,
    setMock,
    ensureSystemCheckResult,
    closeOffscreenBestEffort,
  };
}

describe('SET_LOCAL_AI_DETECTION', () => {
  test('enabling on a non-critical system saves transformers and records local AI enabled', async () => {
    const current = okResult({ localAiState: 'off-user-choice' });
    const h = await setupHarness({
      settings: { nerProvider: 'off' },
      stored: { [SYSTEM_CHECK_STORAGE_KEY]: current },
      ensureResponse: { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: current },
    });

    const response = await h.send({ type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: true } });

    const expected = { ...current, localAiState: 'enabled', loadFailure: undefined };
    expect(response).toEqual({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: expected });
    expect(h.store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(h.store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(expected);
    expect(h.setMock.mock.calls.map(([value]) => Object.keys(value))).toEqual([
      [SETTINGS_KEY],
      [SYSTEM_CHECK_STORAGE_KEY],
    ]);
    expect(h.setMock).toHaveBeenCalledWith({
      [SETTINGS_KEY]: expect.objectContaining({ nerProvider: 'transformers' }),
    });
    expect(h.closeOffscreenBestEffort).not.toHaveBeenCalled();
  });

  test('enabling on a critical system records low-memory override instead of enabled', async () => {
    const current = criticalResult({
      localAiState: 'off-low-memory-auto',
      criticalModal: 'pending',
      lowMemoryOverride: false,
      recommendationDeclinedAt: 42,
    });
    const h = await setupHarness({
      settings: { nerProvider: 'off' },
      stored: { [SYSTEM_CHECK_STORAGE_KEY]: current },
      ensureResponse: { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: current },
    });

    const response = await h.send({ type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: true } });

    const expected = {
      ...current,
      localAiState: 'enabled-low-memory-override',
      lowMemoryOverride: true,
      loadFailure: undefined,
    };
    expect(response).toEqual({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: expected });
    expect(h.store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
    expect(h.store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(expected);
    expect(h.setMock.mock.calls.map(([value]) => Object.keys(value))).toEqual([
      [SETTINGS_KEY],
      [SYSTEM_CHECK_STORAGE_KEY],
    ]);
    expect(h.setMock).toHaveBeenCalledWith({
      [SETTINGS_KEY]: expect.objectContaining({ nerProvider: 'transformers' }),
    });
    expect(h.closeOffscreenBestEffort).not.toHaveBeenCalled();
  });

  test('disabling saves off, closes offscreen before recording user off choice', async () => {
    const current = okResult();
    const h = await setupHarness({
      settings: { nerProvider: 'transformers' },
      stored: { [SYSTEM_CHECK_STORAGE_KEY]: current },
      ensureResponse: { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: current },
    });

    const response = await h.send({ type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: false } });

    const expected = { ...current, localAiState: 'off-user-choice' };
    expect(response).toEqual({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: expected });
    expect(h.store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'off' }));
    expect(h.store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(expected);
    expect(h.setMock.mock.calls.map(([value]) => Object.keys(value))).toEqual([
      [SETTINGS_KEY],
      [SYSTEM_CHECK_STORAGE_KEY],
    ]);
    expect(h.setMock).toHaveBeenCalledWith({
      [SETTINGS_KEY]: expect.objectContaining({ nerProvider: 'off' }),
    });
    expect(h.closeOffscreenBestEffort).toHaveBeenCalledTimes(1);
    expect(h.setMock.mock.invocationCallOrder[0])
      .toBeLessThan(h.closeOffscreenBestEffort.mock.invocationCallOrder[0]);
    expect(h.closeOffscreenBestEffort.mock.invocationCallOrder[0])
      .toBeLessThan(h.setMock.mock.invocationCallOrder[1]);
  });

  // BUG(pinned): Ohne gespeichertes System-Check-Result wird response.payload unveraendert zurueckgegeben,
  // obwohl settings.nerProvider bereits auf 'off' steht; localAiState kann dadurch weiterhin 'enabled' melden.
  test('disabling without a stored system check result passes the ensured payload through unchanged', async () => {
    const ensuredPayload = okResult({ localAiState: 'enabled' });
    const h = await setupHarness({
      settings: { nerProvider: 'transformers' },
      ensureResponse: { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: ensuredPayload },
    });

    const response = await h.send({ type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: false } });

    expect(response).toEqual({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: ensuredPayload });
    expect(response.payload).toBe(ensuredPayload);
    expect(h.store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'off' }));
    expect(h.store[SYSTEM_CHECK_STORAGE_KEY]).toBeUndefined();
    expect(h.setMock.mock.calls.map(([value]) => Object.keys(value))).toEqual([[SETTINGS_KEY]]);
    expect(h.setMock).toHaveBeenCalledWith({
      [SETTINGS_KEY]: expect.objectContaining({ nerProvider: 'off' }),
    });
    expect(h.closeOffscreenBestEffort).toHaveBeenCalledTimes(1);
  });
});

describe('APPLY_CRITICAL_RECOMMENDATION', () => {
  test('accepting disables transformers, closes offscreen and records low-memory auto-disable', async () => {
    const current = criticalResult({
      localAiState: 'enabled',
      criticalModal: 'dismissed',
      recommendationDeclinedAt: 42,
    });
    const h = await setupHarness({
      settings: { nerProvider: 'transformers' },
      stored: { [SYSTEM_CHECK_STORAGE_KEY]: current },
    });

    const response = await h.send({
      type: 'APPLY_CRITICAL_RECOMMENDATION',
      payload: { accepted: true },
    });

    const expected = {
      ...current,
      localAiState: 'off-low-memory-auto',
      criticalModal: 'pending',
      lowMemoryOverride: false,
      recommendationDeclinedAt: undefined,
    };
    expect(response).toEqual({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: expected });
    expect(h.store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'off' }));
    expect(h.store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(expected);
    expect(h.setMock.mock.calls.map(([value]) => Object.keys(value))).toEqual([
      [SETTINGS_KEY],
      [SYSTEM_CHECK_STORAGE_KEY],
    ]);
    expect(h.setMock).toHaveBeenCalledWith({
      [SETTINGS_KEY]: expect.objectContaining({ nerProvider: 'off' }),
    });
    expect(h.closeOffscreenBestEffort).toHaveBeenCalledTimes(1);
    expect(h.setMock.mock.invocationCallOrder[0])
      .toBeLessThan(h.closeOffscreenBestEffort.mock.invocationCallOrder[0]);
  });

  // BUG(pinned): accepted=true schreibt localAiState='off-low-memory-auto', auch wenn settings.nerProvider
  // nicht 'transformers' ist; ein 'fixture'-Provider bleibt aktiv, waehrend der Status Auto-Disable meldet.
  test('accepting with a non-transformers provider records auto-disable without touching settings', async () => {
    const current = criticalResult({ localAiState: 'enabled' });
    const h = await setupHarness({
      settings: { nerProvider: 'fixture' },
      stored: { [SYSTEM_CHECK_STORAGE_KEY]: current },
    });

    const response = await h.send({
      type: 'APPLY_CRITICAL_RECOMMENDATION',
      payload: { accepted: true },
    });

    const expected = {
      ...current,
      localAiState: 'off-low-memory-auto',
      criticalModal: 'pending',
      lowMemoryOverride: false,
      recommendationDeclinedAt: undefined,
    };
    expect(response).toEqual({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: expected });
    expect(h.store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'fixture' }));
    expect(h.store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(expected);
    expect(h.setMock.mock.calls.map(([value]) => Object.keys(value))).toEqual([
      [SYSTEM_CHECK_STORAGE_KEY],
    ]);
    expect(h.closeOffscreenBestEffort).toHaveBeenCalledTimes(1);
  });

  test('declining records the decline timestamp and returns the updated result', async () => {
    const current = criticalResult({ localAiState: 'enabled' });
    const h = await setupHarness({
      settings: { nerProvider: 'transformers' },
      stored: { [SYSTEM_CHECK_STORAGE_KEY]: current },
    });
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_234_567);
    try {
      const response = await h.send({
        type: 'APPLY_CRITICAL_RECOMMENDATION',
        payload: { accepted: false },
      });

      const expected = { ...current, recommendationDeclinedAt: 1_234_567 };
      expect(response).toEqual({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: expected });
      expect(h.store[SETTINGS_KEY]).toEqual(expect.objectContaining({ nerProvider: 'transformers' }));
      expect(h.store[SYSTEM_CHECK_STORAGE_KEY]).toEqual(expected);
      expect(h.setMock.mock.calls.map(([value]) => Object.keys(value))).toEqual([
        [SYSTEM_CHECK_STORAGE_KEY],
      ]);
      expect(h.closeOffscreenBestEffort).not.toHaveBeenCalled();
    } finally {
      nowSpy.mockRestore();
    }
  });

  test('declining falls back to the initially loaded result when the update returns null', async () => {
    const stored = criticalResult({ localAiState: 'enabled' });
    const h = await setupHarness({
      settings: { nerProvider: 'transformers' },
      stored: { [SYSTEM_CHECK_STORAGE_KEY]: stored },
    });
    let systemCheckReads = 0;
    h.getMock.mockImplementation(async (key: string | string[]) => {
      if (key === SYSTEM_CHECK_STORAGE_KEY) {
        systemCheckReads += 1;
        if (systemCheckReads > 1) return {};
      }
      return Array.isArray(key)
        ? Object.fromEntries(key.map((entry) => [entry, h.store[entry]]))
        : { [key]: h.store[key] };
    });

    const response = await h.send({
      type: 'APPLY_CRITICAL_RECOMMENDATION',
      payload: { accepted: false },
    });

    expect(response).toEqual({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: { ...stored } });
    expect(systemCheckReads).toBe(2);
    expect(h.setMock).not.toHaveBeenCalled();
    expect(h.closeOffscreenBestEffort).not.toHaveBeenCalled();
  });

  test('returns an error envelope without side effects when no system check result is stored', async () => {
    for (const accepted of [true, false]) {
      const h = await setupHarness({ settings: { nerProvider: 'transformers' } });

      const response = await h.send({
        type: 'APPLY_CRITICAL_RECOMMENDATION',
        payload: { accepted },
      });

      expect(response).toEqual({ error: 'No stored system check result' });
      expect(h.setMock).not.toHaveBeenCalled();
      expect(h.closeOffscreenBestEffort).not.toHaveBeenCalled();
      expect(h.ensureSystemCheckResult).not.toHaveBeenCalled();
    }
  });

  test('rejects non-options senders and invalid payloads without side effects', async () => {
    const current = criticalResult();
    const h = await setupHarness({
      settings: { nerProvider: 'transformers' },
      stored: { [SYSTEM_CHECK_STORAGE_KEY]: current },
      ensureResponse: { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: current },
    });

    expect(await h.send(
      { type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: true } },
      CONTENT_SENDER,
    )).toBe(NO_RESPONSE);
    expect(await h.send(
      { type: 'APPLY_CRITICAL_RECOMMENDATION', payload: { accepted: true } },
      CONTENT_SENDER,
    )).toBe(NO_RESPONSE);
    expect(await h.send(
      { type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: 'yes' } },
      OPTIONS_SENDER,
    )).toBe(NO_RESPONSE);
    expect(await h.send(
      { type: 'APPLY_CRITICAL_RECOMMENDATION', payload: { accepted: 'yes' } },
      OPTIONS_SENDER,
    )).toBe(NO_RESPONSE);
    expect(h.setMock).not.toHaveBeenCalled();
    expect(h.closeOffscreenBestEffort).not.toHaveBeenCalled();
    expect(h.ensureSystemCheckResult).not.toHaveBeenCalled();
  });
});
