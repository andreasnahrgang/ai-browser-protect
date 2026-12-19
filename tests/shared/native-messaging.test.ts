import { sendNativeMessage } from '../../src/shared/native-messaging';

describe('native-messaging boundary', () => {
  const originalChrome = (globalThis as { chrome?: unknown }).chrome;

  afterEach(() => {
    (globalThis as { chrome?: unknown }).chrome = originalChrome;
    jest.restoreAllMocks();
  });

  it('is unavailable without a chrome runtime', async () => {
    (globalThis as { chrome?: unknown }).chrome = undefined;
    await expect(sendNativeMessage({ type: 'PING' })).resolves.toEqual({ kind: 'unavailable' });
  });

  it('is unavailable when native messaging is not declared', async () => {
    (globalThis as { chrome?: unknown }).chrome = { runtime: {} };
    await expect(sendNativeMessage({ type: 'PING' })).resolves.toEqual({ kind: 'unavailable' });
  });

  it('passes the request through verbatim and returns the response', async () => {
    const sendNativeMessageMock = jest.fn().mockResolvedValue({ success: true, rules: [] });
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { sendNativeMessage: sendNativeMessageMock },
    };
    const request = { type: 'GET_RULES' };
    await expect(sendNativeMessage(request)).resolves.toEqual({
      kind: 'ok',
      response: { success: true, rules: [] },
    });
    expect(sendNativeMessageMock).toHaveBeenCalledWith('com.privacyguardrail.secrets', request);
  });

  it('normalizes an empty response to an empty object', async () => {
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { sendNativeMessage: jest.fn().mockResolvedValue(undefined) },
    };
    await expect(sendNativeMessage({ type: 'PING' })).resolves.toEqual({ kind: 'ok', response: {} });
  });

  it('maps a rejected call to an error result', async () => {
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { sendNativeMessage: jest.fn().mockRejectedValue(new Error('no host')) },
    };
    await expect(sendNativeMessage({ type: 'PING' })).resolves.toEqual({
      kind: 'error',
      error: 'no host',
    });
  });

  it('maps a thrown non-Error to an error result', async () => {
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { sendNativeMessage: jest.fn().mockRejectedValue('boom') },
    };
    await expect(sendNativeMessage({ type: 'PING' })).resolves.toEqual({
      kind: 'error',
      error: 'boom',
    });
  });
});
