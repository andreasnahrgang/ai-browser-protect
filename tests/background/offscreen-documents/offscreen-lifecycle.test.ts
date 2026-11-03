import {
  DEFAULT_SETTINGS,
  DETECTION_OFFSCREEN_URL,
  SYSTEM_CHECK_OFFSCREEN_URL,
} from '../../../src/shared/protocol/constants';

const SETTINGS_KEY = 'pg_settings';

function deferred<T = void>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

/**
 * Drain pending microtasks. With real timers a macrotask boundary runs only
 * after the queue is empty; with fake timers advancing by zero flushes the
 * same work without firing the unload timer under test. Either way the result
 * does not depend on how many awaits production happens to add.
 */
async function flushAsyncWork(): Promise<void> {
  // Sinon's fake `setTimeout` carries the clock it belongs to; Jest's mock
  // predicate does not recognise it.
  if ((setTimeout as unknown as { clock?: unknown }).clock) {
    await jest.advanceTimersByTimeAsync(0);
    return;
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('offscreen lifecycle idle signal', () => {
  async function loadLifecycle(): Promise<
    typeof import('../../../src/background/offscreen-documents/offscreen-lifecycle')
  > {
    jest.resetModules();
    (globalThis as any).chrome = {
      storage: {
        local: {
          // No unload timeout: the test must not leave an idle timer behind.
          get: jest.fn(async () => ({
            [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, localAiUnloadTimeoutMs: null },
          })),
        },
      },
      runtime: {
        sendMessage: jest.fn(async (message: { type?: string }) =>
          message?.type === 'OFFSCREEN_PING'
            ? { type: 'OFFSCREEN_PONG', payload: { url: DETECTION_OFFSCREEN_URL } }
            : {},
        ),
      },
      offscreen: {
        hasDocument: jest.fn().mockResolvedValue(true),
        createDocument: jest.fn().mockResolvedValue(undefined),
        closeDocument: jest.fn().mockResolvedValue(undefined),
      },
      tabs: { query: jest.fn().mockResolvedValue([]) },
    };
    return import('../../../src/background/offscreen-documents/offscreen-lifecycle');
  }

  test('resolves immediately when no operation is using the document', async () => {
    const lifecycle = await loadLifecycle();

    await expect(lifecycle.waitForOffscreenIdle()).resolves.toBeUndefined();
  });

  test('resolves as soon as the last in-flight operation settles', async () => {
    const lifecycle = await loadLifecycle();
    const operation = deferred();

    const running = lifecycle.withDetectionOperation(() => operation.promise);
    await flushAsyncWork();

    let idle = false;
    const idleWait = lifecycle.waitForOffscreenIdle().then(() => {
      idle = true;
    });
    await flushAsyncWork();
    expect(idle).toBe(false);

    operation.resolve();
    await running;
    await idleWait;
    expect(idle).toBe(true);
  });

  test('stays bounded when an operation never settles', async () => {
    const lifecycle = await loadLifecycle();
    const operation = deferred();
    const running = lifecycle.withDetectionOperation(() => operation.promise);
    await flushAsyncWork();

    // A wedged operation must not block the system check forever.
    await expect(lifecycle.waitForOffscreenIdle(10)).resolves.toBeUndefined();

    operation.resolve();
    await running;
  });

  test('concurrent idle schedules leave exactly one live timer', async () => {
    jest.useFakeTimers();
    try {
      const lifecycle = await loadLifecycle();
      const settingsGate = deferred();
      let settingsRequests = 0;
      (chrome.storage.local.get as jest.Mock).mockImplementation(async () => {
        settingsRequests += 1;
        await settingsGate.promise;
        return {
          [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, localAiUnloadTimeoutMs: 60_000 },
        };
      });

      // The operation's finish schedules the first run and gives the unload
      // computation a fresh activity timestamp. Two more runs start while all
      // three are suspended in loadSettings.
      await lifecycle.withDetectionOperation(async () => undefined);
      const second = lifecycle.scheduleOffscreenIdleUnload();
      const third = lifecycle.scheduleOffscreenIdleUnload();
      await flushAsyncWork();
      expect(settingsRequests).toBe(3);

      settingsGate.resolve();
      await Promise.all([second, third]);
      await flushAsyncWork();

      // Only the newest run may install a timer; the superseded runs must
      // bail instead of overwriting its handle.
      expect(jest.getTimerCount()).toBe(1);
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('an idle run that began before an operation cannot close its document', async () => {
    jest.useFakeTimers();
    try {
      const lifecycle = await loadLifecycle();
      const settingsGate = deferred();
      (chrome.storage.local.get as jest.Mock).mockImplementation(async () => {
        await settingsGate.promise;
        return {
          [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, localAiUnloadTimeoutMs: 60_000 },
        };
      });

      // The long-idle document is due for a close, but the run is suspended.
      const idleRun = lifecycle.scheduleOffscreenIdleUnload();
      await flushAsyncWork();

      const operation = deferred();
      const running = lifecycle.withDetectionOperation(() => operation.promise);
      await flushAsyncWork();

      settingsGate.resolve();
      await idleRun;
      await flushAsyncWork();

      expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();

      operation.resolve();
      await running;
      await flushAsyncWork();
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('a close queued behind a detection cannot tear down its document', async () => {
    jest.useFakeTimers();
    try {
      const lifecycle = await loadLifecycle();
      const firstHasDocument = deferred<boolean>();
      let hasDocumentCalls = 0;
      const hasDocument = (chrome.offscreen as unknown as { hasDocument: jest.Mock }).hasDocument;
      hasDocument.mockImplementation(() =>
        hasDocumentCalls++ === 0 ? firstHasDocument.promise : Promise.resolve(true),
      );
      (chrome.storage.local.get as jest.Mock).mockImplementation(async () => ({
        [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, localAiUnloadTimeoutMs: 60_000 },
      }));

      // The first detection holds the transition lock mid-open, so a second
      // detection and the due-idle close both queue behind it. The idle run
      // captures its generation before the queued detection starts.
      const holderOperation = deferred();
      const holder = lifecycle.withDetectionOperation(() => holderOperation.promise);
      await flushAsyncWork();

      const queued = lifecycle.withDetectionOperation(async () => undefined);
      await flushAsyncWork();

      const idleRun = lifecycle.scheduleOffscreenIdleUnload();
      await flushAsyncWork();

      firstHasDocument.resolve(true);
      await Promise.all([queued, idleRun]);

      expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();

      holderOperation.resolve();
      await holder;
      await flushAsyncWork();
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('forwards a cancellation with the owner scope it was authorized for', async () => {
    const lifecycle = await loadLifecycle();

    await lifecycle.cancelDetectionBestEffort('req-7', 'tab:7:0');

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'CANCEL_DETECTION',
      payload: { requestId: 'req-7', ownerScope: 'tab:7:0' },
    });
  });

  test('a timed-out cancel leaves the document to a detection another tab is running', async () => {
    jest.useFakeTimers();
    try {
      const lifecycle = await loadLifecycle();
      (chrome.runtime.sendMessage as jest.Mock).mockImplementation(
        async (message: { type?: string }) => {
          if (message?.type === 'OFFSCREEN_PING') {
            return { type: 'OFFSCREEN_PONG', payload: { url: DETECTION_OFFSCREEN_URL } };
          }
          // The forwarded cancellation and the detection it belongs to never
          // answer; only the race's 500 ms deadline settles them.
          return new Promise<never>(() => undefined);
        },
      );

      // The cancelled detection and a parallel one from another tab share the
      // document.
      const cancelled = deferred();
      const cancelledOperation = lifecycle.withDetectionOperation(() => cancelled.promise);
      await flushAsyncWork();
      const parallel = deferred();
      const parallelOperation = lifecycle.withDetectionOperation(() => parallel.promise);
      await flushAsyncWork();

      const cancel = lifecycle.cancelDetectionBestEffort('req-7', 'tab:7:0');
      await flushAsyncWork();
      await jest.advanceTimersByTimeAsync(500);
      await cancel;

      expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();

      cancelled.resolve();
      parallel.resolve();
      await Promise.all([cancelledOperation, parallelOperation]);
      await flushAsyncWork();
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('a timed-out cancel closes the document when it served the last detection', async () => {
    jest.useFakeTimers();
    try {
      const lifecycle = await loadLifecycle();
      (chrome.runtime.sendMessage as jest.Mock).mockImplementation(
        async (message: { type?: string }) => {
          if (message?.type === 'OFFSCREEN_PING') {
            return { type: 'OFFSCREEN_PONG', payload: { url: DETECTION_OFFSCREEN_URL } };
          }
          return new Promise<never>(() => undefined);
        },
      );

      const cancelled = deferred();
      const cancelledOperation = lifecycle.withDetectionOperation(() => cancelled.promise);
      await flushAsyncWork();

      const cancel = lifecycle.cancelDetectionBestEffort('req-7', 'tab:7:0');
      await flushAsyncWork();
      await jest.advanceTimersByTimeAsync(500);
      await cancel;

      expect(chrome.offscreen.closeDocument).toHaveBeenCalledTimes(1);

      cancelled.resolve();
      await cancelledOperation;
      await flushAsyncWork();
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });
});

describe('offscreen lifecycle document ownership', () => {
  let openUrl: string | null;
  let createDocument: jest.Mock;
  let closeDocument: jest.Mock;

  /** Chrome's one-document rule, stubbed realistically. */
  async function loadLifecycle(): Promise<
    typeof import('../../../src/background/offscreen-documents/offscreen-lifecycle')
  > {
    jest.resetModules();
    openUrl = null;
    createDocument = jest.fn(async ({ url }: { url: string }) => {
      openUrl = url;
    });
    closeDocument = jest.fn(async () => {
      openUrl = null;
    });
    (globalThis as any).chrome = {
      storage: {
        local: {
          get: jest.fn(async () => ({
            [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, localAiUnloadTimeoutMs: null },
          })),
        },
      },
      runtime: {
        sendMessage: jest.fn(
          async (message: { type?: string; payload?: { rules?: unknown[] } }) => {
            if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
            if (message?.type === 'UPDATE_COMPANY_RULES') {
              return {
                type: 'UPDATE_COMPANY_RULES_RESULT',
                payload: { accepted: message.payload?.rules?.length ?? 0, rejected: [] },
              };
            }
            return {};
          },
        ),
      },
      offscreen: {
        hasDocument: jest.fn(async () => openUrl !== null),
        createDocument,
        closeDocument,
      },
      tabs: { query: jest.fn().mockResolvedValue([]) },
    };
    return import('../../../src/background/offscreen-documents/offscreen-lifecycle');
  }

  test('an exclusive document replaces the detection document and closes again', async () => {
    const lifecycle = await loadLifecycle();
    await lifecycle.withDetectionOperation(async () => undefined);
    expect(openUrl).toBe('offscreen/offscreen.html');

    await lifecycle.withExclusiveOffscreen(
      {
        url: SYSTEM_CHECK_OFFSCREEN_URL,
        justification: 'test',
        closeOnFinish: true,
      },
      async () => {
        expect(openUrl).toBe('system-check/system-check-offscreen.html');
      },
    );

    expect(createDocument).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ url: 'offscreen/offscreen.html' }),
    );
    expect(createDocument).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ url: 'system-check/system-check-offscreen.html' }),
    );
    expect(closeDocument).toHaveBeenCalledTimes(2);
    expect(openUrl).toBeNull();
  });

  test('a detection cannot open the document while an exclusive one owns it', async () => {
    const lifecycle = await loadLifecycle();
    let releaseExclusive: () => void = () => undefined;
    let exclusiveStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      exclusiveStarted = resolve;
    });

    const exclusive = lifecycle.withExclusiveOffscreen(
      {
        url: SYSTEM_CHECK_OFFSCREEN_URL,
        justification: 'test',
        closeOnFinish: true,
      },
      async () => {
        exclusiveStarted();
        await new Promise<void>((resolve) => {
          releaseExclusive = resolve;
        });
      },
    );
    await started;
    expect(openUrl).toBe('system-check/system-check-offscreen.html');

    const detection = lifecycle.withDetectionOperation(async () => undefined);
    await flushAsyncWork();
    expect(openUrl).toBe('system-check/system-check-offscreen.html');
    expect(createDocument).toHaveBeenCalledTimes(1);

    releaseExclusive();
    await exclusive;
    await detection;
    expect(openUrl).toBe('offscreen/offscreen.html');
  });

  test('waits for the created document to answer the readiness ping', async () => {
    jest.useFakeTimers();
    try {
      const lifecycle = await loadLifecycle();
      const events: string[] = [];
      let pingAttempts = 0;
      (chrome.runtime.sendMessage as jest.Mock).mockImplementation(
        async (message: { type?: string }) => {
          if (message?.type !== 'OFFSCREEN_PING') {
            events.push(message?.type ?? 'unknown');
            return {};
          }
          pingAttempts += 1;
          events.push(`ping:${pingAttempts}`);
          if (pingAttempts === 1) {
            // createDocument resolved, but the document's bundle has not
            // attached its onMessage listener yet.
            throw new Error('Could not establish connection. Receiving end does not exist.');
          }
          return { type: 'OFFSCREEN_PONG' };
        },
      );

      const exclusive = lifecycle.withExclusiveOffscreen(
        lifecycle.SYSTEM_CHECK_DOCUMENT,
        async () => {
          events.push('COLLECT_SYSTEM_SIGNALS');
        },
      );
      await flushAsyncWork();
      // The first ping was transient: the operation must not run yet.
      expect(events).toEqual(['ping:1']);

      await jest.advanceTimersByTimeAsync(50);
      await exclusive;

      expect(events).toEqual(['ping:1', 'ping:2', 'COLLECT_SYSTEM_SIGNALS']);
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('does not run the operation when the document never answers the handshake', async () => {
    jest.useFakeTimers();
    try {
      const lifecycle = await loadLifecycle();
      (chrome.runtime.sendMessage as jest.Mock).mockResolvedValue({});
      const operation = jest.fn(async () => undefined);

      const exclusive = lifecycle.withExclusiveOffscreen(
        lifecycle.SYSTEM_CHECK_DOCUMENT,
        operation,
      );
      const rejected = expect(exclusive).rejects.toThrow(/readiness handshake/);
      await flushAsyncWork();
      await jest.advanceTimersByTimeAsync(2_000);
      await rejected;

      expect(operation).not.toHaveBeenCalled();
      // The ephemeral document is still closed on the failure path.
      expect(openUrl).toBeNull();
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('does not adopt an inherited document that answers as the system check', async () => {
    const lifecycle = await loadLifecycle();
    openUrl = SYSTEM_CHECK_OFFSCREEN_URL;
    (chrome.runtime.sendMessage as jest.Mock).mockImplementation(
      async (message: { type?: string }) => {
        if (message?.type !== 'OFFSCREEN_PING') return {};
        return { type: 'OFFSCREEN_PONG', payload: { url: openUrl } };
      },
    );

    await lifecycle.ensureDetectionDocument();

    expect(closeDocument).toHaveBeenCalledTimes(1);
    expect(createDocument).toHaveBeenCalledWith(
      expect.objectContaining({ url: DETECTION_OFFSCREEN_URL }),
    );
    expect(openUrl).toBe(DETECTION_OFFSCREEN_URL);
  });

  test('adopts an inherited detection document that identifies itself', async () => {
    const lifecycle = await loadLifecycle();
    openUrl = DETECTION_OFFSCREEN_URL;
    (chrome.runtime.sendMessage as jest.Mock).mockImplementation(
      async (message: { type?: string }) => {
        if (message?.type !== 'OFFSCREEN_PING') return {};
        return { type: 'OFFSCREEN_PONG', payload: { url: openUrl } };
      },
    );

    await lifecycle.ensureDetectionDocument();

    expect(closeDocument).not.toHaveBeenCalled();
    expect(createDocument).not.toHaveBeenCalled();
    expect(openUrl).toBe(DETECTION_OFFSCREEN_URL);
  });

  test('rejects a pong without an identity when adopting', async () => {
    const lifecycle = await loadLifecycle();
    openUrl = DETECTION_OFFSCREEN_URL;
    (chrome.runtime.sendMessage as jest.Mock).mockImplementation(
      async (message: { type?: string }) =>
        message?.type === 'OFFSCREEN_PING' ? { type: 'OFFSCREEN_PONG' } : {},
    );

    await lifecycle.ensureDetectionDocument();

    // A bare pong cannot prove which document answered, so it is replaced.
    expect(closeDocument).toHaveBeenCalledTimes(1);
    expect(createDocument).toHaveBeenCalledWith(
      expect.objectContaining({ url: DETECTION_OFFSCREEN_URL }),
    );
    expect(openUrl).toBe(DETECTION_OFFSCREEN_URL);
  });

  test('an inherited document that ignores the handshake is replaced', async () => {
    jest.useFakeTimers();
    try {
      const lifecycle = await loadLifecycle();
      openUrl = SYSTEM_CHECK_OFFSCREEN_URL;
      (chrome.runtime.sendMessage as jest.Mock).mockResolvedValue({});

      const ensured = lifecycle.ensureDetectionDocument();
      await flushAsyncWork();
      await jest.advanceTimersByTimeAsync(2_000);
      await ensured;

      expect(closeDocument).toHaveBeenCalledTimes(1);
      expect(createDocument).toHaveBeenCalledWith(
        expect.objectContaining({ url: DETECTION_OFFSCREEN_URL }),
      );
      expect(openUrl).toBe(DETECTION_OFFSCREEN_URL);
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });
});

describe('offscreen lifecycle idle clock', () => {
  const START = new Date('2026-11-02T09:00:00Z').getTime();
  let openUrl: string | null;
  let closeDocument: jest.Mock;

  /**
   * The worker starts with the detection document already open but no
   * in-memory activity timestamp, which is what a service-worker restart
   * inheriting a live document looks like.
   */
  async function loadLifecycle(): Promise<
    typeof import('../../../src/background/offscreen-documents/offscreen-lifecycle')
  > {
    jest.resetModules();
    openUrl = 'offscreen/offscreen.html';
    closeDocument = jest.fn(async () => {
      openUrl = null;
    });
    (globalThis as any).chrome = {
      storage: {
        local: {
          get: jest.fn(async () => ({
            [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, localAiUnloadTimeoutMs: 60_000 },
          })),
        },
      },
      runtime: {
        sendMessage: jest.fn(async (message: { type?: string }) =>
          message?.type === 'OFFSCREEN_PING'
            ? { type: 'OFFSCREEN_PONG', payload: { url: openUrl ?? DETECTION_OFFSCREEN_URL } }
            : {},
        ),
      },
      offscreen: {
        hasDocument: jest.fn(async () => openUrl !== null),
        createDocument: jest.fn(async ({ url }: { url: string }) => {
          openUrl = url;
        }),
        closeDocument,
      },
      tabs: { query: jest.fn().mockResolvedValue([]) },
    };
    return import('../../../src/background/offscreen-documents/offscreen-lifecycle');
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(START);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  test('an inherited document with an unseeded clock gets the full timeout', async () => {
    const lifecycle = await loadLifecycle();

    await lifecycle.scheduleOffscreenIdleUnload();
    await flushAsyncWork();
    expect(closeDocument).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(1);

    await jest.advanceTimersByTimeAsync(59_000);
    expect(closeDocument).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1_000);
    await flushAsyncWork();
    expect(closeDocument).toHaveBeenCalledTimes(1);
  });

  test('adopting an inherited document seeds the clock instead of reaping it', async () => {
    const lifecycle = await loadLifecycle();

    await lifecycle.ensureDetectionDocument();
    await jest.advanceTimersByTimeAsync(30_000);

    await lifecycle.scheduleOffscreenIdleUnload();
    await flushAsyncWork();
    expect(closeDocument).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(1);

    // The full timeout was already half spent before the schedule ran, so the
    // timer must reflect the remaining 30s, not a fresh 60s window.
    await jest.advanceTimersByTimeAsync(29_000);
    expect(closeDocument).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1_000);
    await flushAsyncWork();
    expect(closeDocument).toHaveBeenCalledTimes(1);
  });
});
