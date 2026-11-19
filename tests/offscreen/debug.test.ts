/**
 * The offscreen debug flag starts its asynchronous settings read on first use
 * and is idempotent. Entry points await `waitForDebugFlag()` so the first
 * breadcrumbs of the first request are not dropped.
 */

describe('offscreen debug flag', () => {
  afterEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
  });

  test('waitForDebugFlag holds until the initial settings read lands', async () => {
    let releaseRead: (value: unknown) => void = () => undefined;
    const get = jest.fn(
      () =>
        new Promise((resolve) => {
          releaseRead = resolve;
        }),
    );
    Object.assign(globalThis, {
      chrome: {
        storage: {
          local: { get },
          onChanged: { addListener: jest.fn() },
        },
      },
    });
    const log = jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    const { isDebugEnabled, waitForDebugFlag } = await import('../../src/offscreen/debug');
    const { createDebugLogger } = await import('../../src/shared/logging');
    const logger = createDebugLogger('PG:offscreen', isDebugEnabled);

    // The first log attempt starts the read; the flag is still false.
    logger.debug('early');
    expect(log).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledTimes(1);

    let ready = false;
    const pending = waitForDebugFlag().then(() => {
      ready = true;
    });
    releaseRead({ pg_settings: { debug: true } });
    await pending;

    expect(ready).toBe(true);
    logger.debug('after');
    expect(log).toHaveBeenCalledWith('[PG:offscreen] after');
    // `waitForDebugFlag` joined the read started by the logger instead of
    // triggering a second one.
    expect(get).toHaveBeenCalledTimes(1);
  });

  test('waitForDebugFlag resolves when the settings read rejects', async () => {
    Object.assign(globalThis, {
      chrome: {
        storage: {
          local: { get: jest.fn().mockRejectedValue(new Error('storage unavailable')) },
          onChanged: { addListener: jest.fn() },
        },
      },
    });
    const { waitForDebugFlag } = await import('../../src/offscreen/debug');

    await expect(waitForDebugFlag()).resolves.toBeUndefined();
  });

  test('a failed settings read is retried on the next use', async () => {
    const get = jest
      .fn()
      .mockRejectedValueOnce(new Error('storage unavailable'))
      .mockResolvedValueOnce({ pg_settings: { debug: true } });
    Object.assign(globalThis, {
      chrome: {
        storage: {
          local: { get },
          onChanged: { addListener: jest.fn() },
        },
      },
    });
    const { isDebugEnabled, waitForDebugFlag } = await import('../../src/offscreen/debug');

    await waitForDebugFlag();
    expect(isDebugEnabled()).toBe(false);

    await waitForDebugFlag();
    expect(get).toHaveBeenCalledTimes(2);
    expect(isDebugEnabled()).toBe(true);
    // The retry must not install a second settings subscription.
    expect(chrome.storage.onChanged.addListener).toHaveBeenCalledTimes(1);
  });

  test('a settings change during the initial read wins over the read', async () => {
    let releaseRead: (value: unknown) => void = () => undefined;
    const get = jest.fn(
      () =>
        new Promise((resolve) => {
          releaseRead = resolve;
        }),
    );
    const listeners: Array<
      (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void
    > = [];
    Object.assign(globalThis, {
      chrome: {
        storage: {
          local: { get },
          onChanged: {
            addListener: jest.fn((listener: (typeof listeners)[number]) => {
              listeners.push(listener);
            }),
          },
        },
      },
    });
    const { isDebugEnabled, waitForDebugFlag } = await import('../../src/offscreen/debug');

    isDebugEnabled();
    listeners[0]({ pg_settings: { newValue: { debug: true } } }, 'local');
    releaseRead({ pg_settings: { debug: false } });
    await waitForDebugFlag();

    // The older read must not restore the pre-change snapshot over the change.
    expect(isDebugEnabled()).toBe(true);
  });

  test('both settings arms read the flag through the shared parser', async () => {
    const listeners: Array<
      (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void
    > = [];
    const get = jest.fn().mockResolvedValue({ pg_settings: { debug: 'yes' } });
    Object.assign(globalThis, {
      chrome: {
        storage: {
          local: { get },
          onChanged: {
            addListener: jest.fn((listener: (typeof listeners)[number]) => {
              listeners.push(listener);
            }),
          },
        },
      },
    });
    const { isDebugEnabled, waitForDebugFlag } = await import('../../src/offscreen/debug');

    await waitForDebugFlag();
    // An off-contract stored value falls back to the default instead of
    // reading as whatever truthiness the raw blob has.
    expect(isDebugEnabled()).toBe(false);

    listeners[0]({ pg_settings: { newValue: { debug: true } } }, 'local');
    expect(isDebugEnabled()).toBe(true);

    // An explicit false turns breadcrumbs off; it is a value, not an absence.
    listeners[0]({ pg_settings: { newValue: { debug: false } } }, 'local');
    expect(isDebugEnabled()).toBe(false);
  });
});
