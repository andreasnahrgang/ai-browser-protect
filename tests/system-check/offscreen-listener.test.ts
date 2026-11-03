// The system-check offscreen document is the only place that answers
// COLLECT_SYSTEM_SIGNALS. It must ignore every other message and must always
// answer, including when passive collection fails — the caller otherwise waits
// on a channel that closes with no reply.

export {};

import { SYSTEM_CHECK_OFFSCREEN_URL } from '../../src/shared/protocol/constants';

jest.mock('../../src/system-check/passive-signals', () => ({
  collectPassiveSystemSignals: jest.fn(),
}));

type Listener = (
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: unknown) => void,
) => boolean | undefined;

const BACKGROUND_SENDER = {
  id: 'test-extension-id',
  url: 'chrome-extension://test/background/service-worker.js',
} as chrome.runtime.MessageSender;

let listener: Listener;
let collectPassiveSystemSignals: jest.Mock;
let warnSpy: jest.SpyInstance;

beforeAll(async () => {
  ({ collectPassiveSystemSignals } =
    (await import('../../src/system-check/passive-signals')) as unknown as {
      collectPassiveSystemSignals: jest.Mock;
    });
  (chrome.runtime.onMessage.addListener as jest.Mock).mockImplementation((registered: Listener) => {
    listener = registered;
  });
  await import('../../src/system-check/system-check-offscreen');
});

beforeEach(() => {
  jest.clearAllMocks();
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  warnSpy.mockRestore();
});

describe('system-check offscreen listener', () => {
  test('ignores messages that are not COLLECT_SYSTEM_SIGNALS', () => {
    const sendResponse = jest.fn();

    expect(listener({ type: 'GET_NER_STATUS', payload: {} }, BACKGROUND_SENDER, sendResponse)).toBe(
      false,
    );
    expect(listener({ type: 'NOT_A_MESSAGE' }, BACKGROUND_SENDER, sendResponse)).toBe(false);
    expect(collectPassiveSystemSignals).not.toHaveBeenCalled();
    expect(sendResponse).not.toHaveBeenCalled();
  });

  test('answers the background readiness ping', () => {
    const sendResponse = jest.fn();

    expect(listener({ type: 'OFFSCREEN_PING' }, BACKGROUND_SENDER, sendResponse)).toBe(false);

    expect(sendResponse).toHaveBeenCalledWith({
      type: 'OFFSCREEN_PONG',
      payload: { url: SYSTEM_CHECK_OFFSCREEN_URL },
    });
    expect(collectPassiveSystemSignals).not.toHaveBeenCalled();
  });

  test('rejects a readiness ping from a content script', () => {
    const sendResponse = jest.fn();

    expect(
      listener(
        { type: 'OFFSCREEN_PING' },
        {
          id: 'test-extension-id',
          tab: { id: 7, url: 'https://chatgpt.com/c/1' },
          url: 'https://chatgpt.com/c/1',
        } as chrome.runtime.MessageSender,
        sendResponse,
      ),
    ).toBe(false);

    expect(sendResponse).toHaveBeenCalledWith({ ok: false, error: 'Unauthorized sender' });
  });

  test('rejects a collection request from a content script', () => {
    const sendResponse = jest.fn();

    expect(
      listener(
        { type: 'COLLECT_SYSTEM_SIGNALS' },
        {
          id: 'test-extension-id',
          tab: { id: 7, url: 'https://chatgpt.com/c/1' },
          url: 'https://chatgpt.com/c/1',
        } as chrome.runtime.MessageSender,
        sendResponse,
      ),
    ).toBe(false);

    expect(collectPassiveSystemSignals).not.toHaveBeenCalled();
    expect(sendResponse).toHaveBeenCalledWith({ ok: false, error: 'Unauthorized sender' });
  });

  test('rejects a collection request from an extension page', () => {
    const sendResponse = jest.fn();

    expect(
      listener(
        { type: 'COLLECT_SYSTEM_SIGNALS' },
        {
          id: 'test-extension-id',
          url: 'chrome-extension://test/options/options.html',
        } as chrome.runtime.MessageSender,
        sendResponse,
      ),
    ).toBe(false);

    expect(collectPassiveSystemSignals).not.toHaveBeenCalled();
    expect(sendResponse).toHaveBeenCalledWith({ ok: false, error: 'Unauthorized sender' });
    expect(warnSpy).toHaveBeenCalledWith(
      '[PG:system-check] Rejected offscreen message from untrusted sender',
      expect.objectContaining({ type: 'COLLECT_SYSTEM_SIGNALS', senderId: 'test-extension-id' }),
    );
  });

  test('answers COLLECT_SYSTEM_SIGNALS with the collected signals', async () => {
    collectPassiveSystemSignals.mockResolvedValue({
      browserMemoryGb: 16,
      webGpu: 'available',
    });
    const sendResponse = jest.fn();
    const responded = new Promise<unknown>((resolve) => {
      sendResponse.mockImplementation(resolve);
    });

    expect(listener({ type: 'COLLECT_SYSTEM_SIGNALS' }, BACKGROUND_SENDER, sendResponse)).toBe(
      true,
    );

    await expect(responded).resolves.toEqual({
      type: 'SYSTEM_SIGNALS',
      payload: { browserMemoryGb: 16, webGpu: 'available' },
    });
  });

  test('reports a failed collection through the failure envelope', async () => {
    collectPassiveSystemSignals.mockRejectedValue(new Error('collector failed'));
    const sendResponse = jest.fn();
    const responded = new Promise<unknown>((resolve) => {
      sendResponse.mockImplementation(resolve);
    });

    expect(listener({ type: 'COLLECT_SYSTEM_SIGNALS' }, BACKGROUND_SENDER, sendResponse)).toBe(
      true,
    );

    await expect(responded).resolves.toEqual({ ok: false, error: 'collector failed' });
  });
});
