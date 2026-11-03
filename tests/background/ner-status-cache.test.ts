import type { NerStatus } from '../../src/shared/protocol/message-types';

const STORAGE_KEY = 'pg_ner_status';

const readyStatus: NerStatus = {
  mode: 'transformers',
  state: 'ready',
  model: 'bardsai',
  modelLabel: 'BardsAI eu-pii-anonimization',
  device: 'wasm',
  timings: { totalMs: 1200, loadMs: 900, inferenceMs: 28, chunkCount: 2, wasCold: true },
};

interface FakeSessionArea {
  get: jest.Mock;
  set: jest.Mock;
  remove: jest.Mock;
  stored: () => Record<string, unknown>;
}

function sessionArea(initial: Record<string, unknown> = {}): FakeSessionArea {
  let stored: Record<string, unknown> = { ...initial };
  return {
    get: jest.fn(async (key: string) => ({ [key]: stored[key] })),
    set: jest.fn(async (value: Record<string, unknown>) => {
      stored = { ...stored, ...value };
    }),
    remove: jest.fn(async (key: string) => {
      delete stored[key];
    }),
    stored: () => stored,
  };
}

/** Load a fresh module instance, as a restarted service worker would. */
async function loadCache(): Promise<typeof import('../../src/background/ner-status-cache')> {
  jest.resetModules();
  return import('../../src/background/ner-status-cache');
}

describe('NER status cache', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  test('returns null before any status has been observed', async () => {
    (globalThis as any).chrome = { storage: { session: sessionArea() } };
    const cache = await loadCache();

    await expect(cache.loadNerStatus()).resolves.toBeNull();
  });

  test('records a status in memory and in session storage', async () => {
    const area = sessionArea();
    (globalThis as any).chrome = { storage: { session: area } };
    const cache = await loadCache();

    await cache.recordNerStatus(readyStatus);

    await expect(cache.loadNerStatus()).resolves.toEqual(readyStatus);
    expect(area.set).toHaveBeenCalledWith({ [STORAGE_KEY]: readyStatus });
  });

  test('hydrates a stored status in a fresh worker instance', async () => {
    const area = sessionArea({ [STORAGE_KEY]: readyStatus });
    (globalThis as any).chrome = { storage: { session: area } };
    const cache = await loadCache();

    await expect(cache.loadNerStatus()).resolves.toEqual(readyStatus);
  });

  test('ignores a stored value that is not a NER status', async () => {
    const area = sessionArea({ [STORAGE_KEY]: { mode: 'transformers', state: 'exploded' } });
    (globalThis as any).chrome = { storage: { session: area } };
    const cache = await loadCache();

    await expect(cache.loadNerStatus()).resolves.toBeNull();
  });

  test('clears both the memory and storage records', async () => {
    const area = sessionArea();
    (globalThis as any).chrome = { storage: { session: area } };
    const cache = await loadCache();
    await cache.recordNerStatus(readyStatus);

    await cache.clearNerStatus();

    await expect(cache.loadNerStatus()).resolves.toBeNull();
    expect(area.remove).toHaveBeenCalledWith(STORAGE_KEY);
    expect(area.stored()).toEqual({});
  });

  test('serves a record from memory when the session write fails', async () => {
    const area = sessionArea();
    area.set.mockRejectedValue(new Error('quota exceeded'));
    (globalThis as any).chrome = { storage: { session: area } };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const cache = await loadCache();

    await cache.recordNerStatus(readyStatus);

    await expect(cache.loadNerStatus()).resolves.toEqual(readyStatus);
    expect(warn).toHaveBeenCalled();
  });

  test('serves a record from memory when the browser has no session area', async () => {
    (globalThis as any).chrome = { storage: {} };
    const cache = await loadCache();

    await cache.recordNerStatus(readyStatus);

    await expect(cache.loadNerStatus()).resolves.toEqual(readyStatus);
  });

  test('a record made before hydration settles wins over the stored value', async () => {
    let releaseRead: (value: Record<string, unknown>) => void = () => undefined;
    const area = sessionArea();
    area.get.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseRead = resolve;
        }),
    );
    (globalThis as any).chrome = { storage: { session: area } };
    const cache = await loadCache();

    const loading = cache.loadNerStatus();
    await cache.recordNerStatus(readyStatus);
    releaseRead({ [STORAGE_KEY]: { mode: 'transformers', state: 'idle' } });

    await expect(loading).resolves.toEqual(readyStatus);
    await expect(cache.loadNerStatus()).resolves.toEqual(readyStatus);
  });

  test('a clear during an in-flight hydration is not undone by the read', async () => {
    let releaseRead: (value: Record<string, unknown>) => void = () => undefined;
    const area = sessionArea();
    area.get.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseRead = resolve;
        }),
    );
    (globalThis as any).chrome = { storage: { session: area } };
    const cache = await loadCache();

    const loading = cache.loadNerStatus();
    await cache.clearNerStatus();
    // The read started before the clear and still answers with the old record.
    releaseRead({ [STORAGE_KEY]: readyStatus });

    await expect(loading).resolves.toBeNull();
    await expect(cache.loadNerStatus()).resolves.toBeNull();
  });

  test('retries a failed hydration read instead of latching the failure', async () => {
    const area = sessionArea({ [STORAGE_KEY]: readyStatus });
    area.get.mockRejectedValueOnce(new Error('read failed'));
    (globalThis as any).chrome = { storage: { session: area } };
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const cache = await loadCache();

    await expect(cache.loadNerStatus()).resolves.toBeNull();
    await expect(cache.loadNerStatus()).resolves.toEqual(readyStatus);
    expect(area.get).toHaveBeenCalledTimes(2);
  });
});
