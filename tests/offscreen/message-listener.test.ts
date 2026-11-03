// The offscreen listener is the only place tenant company rules enter the
// WASM pipeline. A content script shares the extension id, so the listener
// must reject anything carrying sender.tab or a foreign sender id.

export {};

jest.mock('../../src/offscreen/debug', () => ({
  isDebugEnabled: jest.fn(() => false),
  waitForDebugFlag: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../src/offscreen/detection', () => ({
  detectWithExternalNer: jest.fn(),
  getNerStatus: jest.fn(),
}));
jest.mock('../../src/offscreen/wasm-bridge', () => ({
  isWasmLoaded: jest.fn(() => false),
  updateCompanyRules: jest.fn(),
}));

type Listener = (
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: unknown) => void,
) => boolean | undefined;

const EXTENSION_ID = 'test-extension-id';

const UPDATE_RULES = {
  type: 'UPDATE_COMPANY_RULES',
  payload: {
    rules: [
      {
        pattern: 'PG-\\d{4}',
        entity_type: 'PROJECT_CODE',
        replacement: '[PROJECT]',
        priority: 10,
        source: 'company-secret',
      },
    ],
  },
};

let listener: Listener;
let updateCompanyRules: jest.Mock;
let isWasmLoaded: jest.Mock;
let detectWithExternalNer: jest.Mock;
let warnSpy: jest.SpyInstance;

beforeAll(async () => {
  ({ updateCompanyRules, isWasmLoaded } =
    (await import('../../src/offscreen/wasm-bridge')) as unknown as {
      updateCompanyRules: jest.Mock;
      isWasmLoaded: jest.Mock;
    });
  ({ detectWithExternalNer } = (await import('../../src/offscreen/detection')) as unknown as {
    detectWithExternalNer: jest.Mock;
  });
  (chrome.runtime as unknown as { id: string }).id = EXTENSION_ID;
  (chrome.runtime.onMessage.addListener as jest.Mock).mockImplementation((registered: Listener) => {
    listener = registered;
  });
  await import('../../src/offscreen/offscreen');
});

beforeEach(() => {
  jest.clearAllMocks();
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  warnSpy.mockRestore();
});

function sender(
  overrides: Partial<chrome.runtime.MessageSender> = {},
): chrome.runtime.MessageSender {
  // The offscreen document takes work only from the service worker; a sender
  // that also has a tab but no extension URL is a content script.
  const url = overrides.tab ? undefined : 'chrome-extension://test/background/service-worker.js';
  return { id: EXTENSION_ID, url, ...overrides } as chrome.runtime.MessageSender;
}

describe('offscreen UPDATE_COMPANY_RULES authorization', () => {
  test('rejects an update sent by a content script without replying', () => {
    const sendResponse = jest.fn();

    const keepChannelOpen = listener(
      UPDATE_RULES,
      sender({ tab: { id: 7 } as chrome.runtime.MessageSender['tab'] }),
      sendResponse,
    );

    expect(keepChannelOpen).toBe(false);
    expect(updateCompanyRules).not.toHaveBeenCalled();
    // Rejections on this channel are silent: the background is the only sender
    // this document serves, so no reply keeps the document from acknowledging
    // a probe.
    expect(sendResponse).not.toHaveBeenCalled();
  });

  test('rejects an update carrying another sender id without replying', () => {
    const sendResponse = jest.fn();

    listener(UPDATE_RULES, sender({ id: 'someone-else' }), sendResponse);

    expect(updateCompanyRules).not.toHaveBeenCalled();
    expect(sendResponse).not.toHaveBeenCalled();
  });

  test('accepts an update from the extension background', async () => {
    updateCompanyRules.mockResolvedValue({ accepted: 1, rejected: [] });
    const sendResponse = jest.fn();
    const responded = new Promise<void>((resolve) => {
      sendResponse.mockImplementation(() => resolve());
    });

    const keepChannelOpen = listener(UPDATE_RULES, sender(), sendResponse);
    await responded;

    expect(keepChannelOpen).toBe(true);
    expect(updateCompanyRules).toHaveBeenCalledWith(UPDATE_RULES.payload.rules);
    expect(sendResponse).toHaveBeenCalledWith({
      type: 'UPDATE_COMPANY_RULES_RESULT',
      payload: { accepted: 1, rejected: [] },
    });
  });

  test('maps a bridge failure to the company-rules error response', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    updateCompanyRules.mockRejectedValue(
      new Error('WASM returned a malformed company-rules report'),
    );
    const sendResponse = jest.fn();
    const responded = new Promise<void>((resolve) => {
      sendResponse.mockImplementation(() => resolve());
    });

    expect(listener(UPDATE_RULES, sender(), sendResponse)).toBe(true);
    await responded;

    expect(sendResponse).toHaveBeenCalledWith({
      type: 'UPDATE_COMPANY_RULES_RESULT',
      payload: {
        accepted: 0,
        rejected: [],
        error: 'WASM returned a malformed company-rules report',
      },
    });
    errorSpy.mockRestore();
  });
});

describe('offscreen WASM status', () => {
  test('reports the engine readiness without running a detection', () => {
    isWasmLoaded.mockReturnValue(true);
    const sendResponse = jest.fn();

    expect(listener({ type: 'GET_WASM_STATUS' }, sender(), sendResponse)).toBe(false);

    expect(sendResponse).toHaveBeenCalledWith({ type: 'WASM_STATUS', payload: { loaded: true } });
    expect(detectWithExternalNer).not.toHaveBeenCalled();
  });
});

describe('offscreen caller authorization', () => {
  const contentScript = sender({
    tab: { id: 7, url: 'https://chatgpt.com/c/1' } as chrome.runtime.MessageSender['tab'],
    url: 'https://chatgpt.com/c/1',
    frameId: 0,
  });

  test.each([
    ['DETECT_PII', { text: 'hello', requestId: 'denied' }],
    ['CANCEL_DETECTION', { requestId: 'denied' }],
    ['GET_NER_STATUS', {}],
    ['GET_WASM_STATUS', undefined],
  ] as const)('rejects %s from a content script without replying', (type, payload) => {
    const sendResponse = jest.fn();

    expect(listener({ type, payload }, contentScript, sendResponse)).toBe(false);

    expect(sendResponse).not.toHaveBeenCalled();
    expect(detectWithExternalNer).not.toHaveBeenCalled();
  });

  test('rejects a ping from a content script without replying', () => {
    const sendResponse = jest.fn();

    expect(listener({ type: 'OFFSCREEN_PING' }, contentScript, sendResponse)).toBe(false);

    expect(sendResponse).not.toHaveBeenCalled();
  });

  test('rejects a detection sent directly by an extension page without replying', () => {
    // The popup's probe must travel through the background, which owns the
    // settings resolution and forwarding. Accepting it here would run the
    // pipeline twice for one request.
    const sendResponse = jest.fn();
    const popupSender = sender({ url: 'chrome-extension://test/popup/popup.html' });

    expect(
      listener(
        { type: 'DETECT_PII', payload: { text: 'hello', requestId: 'popup-direct' } },
        popupSender,
        sendResponse,
      ),
    ).toBe(false);

    expect(sendResponse).not.toHaveBeenCalled();
    expect(detectWithExternalNer).not.toHaveBeenCalled();
  });

  test('leaves the single reply for a content-script detection to the background', () => {
    // Both listeners receive the same runtime broadcast. The detection document
    // must stay silent so the background's PII_RESULT (or denial) is the only
    // response the content script can observe.
    const offscreenReply = jest.fn();

    expect(
      listener(
        { type: 'DETECT_PII', payload: { text: 'hello', requestId: 'shared' } },
        contentScript,
        offscreenReply,
      ),
    ).toBe(false);

    expect(offscreenReply).not.toHaveBeenCalled();
  });

  test('rejects a detection without an owner scope', () => {
    // The background always sets the scope when forwarding; a request without
    // one cannot be matched against a later cancellation.
    const sendResponse = jest.fn();

    expect(
      listener(
        { type: 'DETECT_PII', payload: { text: 'hello', requestId: 'unscoped' } },
        sender(),
        sendResponse,
      ),
    ).toBe(false);

    expect(sendResponse).toHaveBeenCalledWith({ ok: false, error: 'Unauthorized sender' });
    expect(detectWithExternalNer).not.toHaveBeenCalled();
  });
});

describe('offscreen DETECT_PII cancellation and failure', () => {
  function abortError(): Error {
    return Object.assign(new Error('aborted'), { name: 'AbortError' });
  }

  test('answers a DETECT_PII that was canceled before it arrived', () => {
    // A late-cancel tombstone arms a five-minute cleanup timer; fake timers
    // keep that timer from outliving the test run.
    jest.useFakeTimers();
    try {
      const cancelResponse = jest.fn();
      expect(
        listener(
          {
            type: 'CANCEL_DETECTION',
            payload: { requestId: 'early-cancel', ownerScope: 'extension-page' },
          },
          sender(),
          cancelResponse,
        ),
      ).toBe(false);
      expect(cancelResponse).toHaveBeenCalledWith({
        type: 'DETECTION_CANCELED',
        payload: { requestId: 'early-cancel' },
      });

      const sendResponse = jest.fn();
      expect(
        listener(
          {
            type: 'DETECT_PII',
            payload: {
              text: 'hello',
              requestId: 'early-cancel',
              ownerScope: 'extension-page:test-background',
            },
          },
          sender(),
          sendResponse,
        ),
      ).toBe(false);
      expect(detectWithExternalNer).not.toHaveBeenCalled();
      expect(sendResponse).toHaveBeenCalledWith({
        type: 'DETECTION_CANCELED',
        payload: { requestId: 'early-cancel' },
      });
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('aborts an in-flight detection when a cancel arrives', async () => {
    detectWithExternalNer.mockImplementation((_text, _config, signal: AbortSignal) => {
      if (signal.aborted) return Promise.reject(abortError());
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(abortError()));
      });
    });

    const sendResponse = jest.fn();
    const responded = new Promise<unknown>((resolve) => {
      sendResponse.mockImplementation(resolve);
    });

    expect(
      listener(
        {
          type: 'DETECT_PII',
          payload: { text: 'hello', requestId: 'inflight', ownerScope: 'extension-page' },
        },
        sender(),
        sendResponse,
      ),
    ).toBe(true);
    // Let waitForDebugFlag settle so detection is actually running.
    await Promise.resolve();

    const cancelResponse = jest.fn();
    listener(
      {
        type: 'CANCEL_DETECTION',
        payload: { requestId: 'inflight', ownerScope: 'extension-page' },
      },
      sender(),
      cancelResponse,
    );

    await expect(responded).resolves.toEqual({
      type: 'DETECTION_CANCELED',
      payload: { requestId: 'inflight' },
    });
    expect(cancelResponse).toHaveBeenCalledWith({
      type: 'DETECTION_CANCELED',
      payload: { requestId: 'inflight' },
    });
  });

  test('refuses a cancellation that does not name the detection owner', () => {
    const sendResponse = jest.fn();

    listener(
      { type: 'CANCEL_DETECTION', payload: { requestId: 'unattributed' } },
      sender(),
      sendResponse,
    );

    expect(sendResponse).toHaveBeenCalledWith({ ok: false, error: 'Unauthorized sender' });
  });

  test('refuses a cancellation whose owner scope differs from the active detection', async () => {
    let release: (value: unknown) => void = () => undefined;
    detectWithExternalNer.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    const detectionResponse = jest.fn();
    const detected = new Promise<unknown>((resolve) => {
      detectionResponse.mockImplementation(resolve);
    });

    expect(
      listener(
        {
          type: 'DETECT_PII',
          payload: { text: 'hello', requestId: 'scoped', ownerScope: 'tab:7:0' },
        },
        sender(),
        detectionResponse,
      ),
    ).toBe(true);

    const cancelResponse = jest.fn();
    listener(
      {
        type: 'CANCEL_DETECTION',
        payload: { requestId: 'scoped', ownerScope: 'tab:8:0' },
      },
      sender(),
      cancelResponse,
    );

    expect(cancelResponse).toHaveBeenCalledWith({ ok: false, error: 'Unauthorized sender' });

    // The listener starts detection on a later microtask; wait until the mock
    // is actually pending before releasing it.
    while (detectWithExternalNer.mock.calls.length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    release({ spans: [], nerMs: 0 });
    await expect(detected).resolves.toMatchObject({
      type: 'PII_RESULT',
      payload: { requestId: 'scoped', spans: [] },
    });
  });

  test('treats an AbortError rejection as a cancellation without a cancel message', async () => {
    detectWithExternalNer.mockRejectedValue(abortError());

    const sendResponse = jest.fn();
    const responded = new Promise<unknown>((resolve) => {
      sendResponse.mockImplementation(resolve);
    });

    expect(
      listener(
        {
          type: 'DETECT_PII',
          payload: {
            text: 'hello',
            requestId: 'abort-only',
            ownerScope: 'extension-page:test-background',
          },
        },
        sender(),
        sendResponse,
      ),
    ).toBe(true);

    await expect(responded).resolves.toEqual({
      type: 'DETECTION_CANCELED',
      payload: { requestId: 'abort-only' },
    });
  });

  test('forwards a degraded NER outcome in the PII_RESULT', async () => {
    const nerFailure = { state: 'failed' as const, message: 'model exploded' };
    detectWithExternalNer.mockResolvedValue({ spans: [], nerMs: 4, nerFailure });

    const sendResponse = jest.fn();
    const responded = new Promise<unknown>((resolve) => {
      sendResponse.mockImplementation(resolve);
    });

    expect(
      listener(
        {
          type: 'DETECT_PII',
          payload: {
            text: 'hello',
            requestId: 'degraded',
            ownerScope: 'extension-page:test-background',
          },
        },
        sender(),
        sendResponse,
      ),
    ).toBe(true);

    await expect(responded).resolves.toEqual({
      type: 'PII_RESULT',
      payload: {
        requestId: 'degraded',
        spans: [],
        timings: { totalMs: expect.any(Number), nerMs: 4 },
        nerFailure,
      },
    });
  });

  test('replies with the failure envelope when detection fails', async () => {
    detectWithExternalNer.mockRejectedValue(new Error('model exploded'));

    const sendResponse = jest.fn();
    const responded = new Promise<unknown>((resolve) => {
      sendResponse.mockImplementation(resolve);
    });

    expect(
      listener(
        {
          type: 'DETECT_PII',
          payload: {
            text: 'hello',
            requestId: 'failure',
            ownerScope: 'extension-page:test-background',
          },
        },
        sender(),
        sendResponse,
      ),
    ).toBe(true);

    await expect(responded).resolves.toEqual({ ok: false, error: 'model exploded' });
  });
});
