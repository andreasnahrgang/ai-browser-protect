/**
 * Reply narrowing for `sendMessageTyped`.
 *
 * Producers report failures through the typed `{ok: false, error}` envelope.
 * Narrowing also folds a stray top-level `error` on an otherwise well-formed
 * reply and the pipeline error UPDATE_COMPANY_RULES_RESULT embeds in its
 * report, so a consumer cannot silently treat a failed run as a successful
 * empty one.
 *
 * Transport failures are not narrowed: a rejection from chrome.runtime or
 * chrome.tabs propagates unchanged so callers can classify connectivity
 * errors separately from handler errors.
 */

import {
  backgroundOperationError,
  isBackgroundOperationError,
  sendMessageTyped,
  sendRuntimeMessageBestEffort,
  sendTabMessageTyped,
} from '../../../src/shared/protocol/runtime-transport';
import {
  TAB_REQUEST_TYPES,
  type RuntimeRequestType,
} from '../../../src/shared/protocol/message-types';

const sendMessage = chrome.runtime.sendMessage as jest.Mock;
const sendTabMessage = chrome.tabs.sendMessage as jest.Mock;

beforeEach(() => {
  sendMessage.mockReset();
  sendTabMessage.mockReset();
});

const DETECT_REQUEST = {
  type: 'DETECT_PII',
  payload: { text: 'Ada Lovelace', requestId: 'req-1' },
} as const;

const COLLECT_REQUEST = { type: 'COLLECT_SYSTEM_SIGNALS' } as const;

describe('sendMessageTyped reply narrowing', () => {
  test('turns an errored PII_RESULT into the failure envelope', async () => {
    sendMessage.mockResolvedValue({
      type: 'PII_RESULT',
      payload: { requestId: 'req-1', spans: [] },
      error: 'pipeline crashed',
    });

    await expect(sendMessageTyped(DETECT_REQUEST)).resolves.toEqual({
      ok: false,
      error: 'pipeline crashed',
    });
  });

  test('turns an errored SYSTEM_SIGNALS reply into the failure envelope', async () => {
    sendMessage.mockResolvedValue({
      type: 'SYSTEM_SIGNALS',
      payload: { webGpu: 'unknown' },
      error: 'GPU probe failed',
    });

    await expect(sendMessageTyped(COLLECT_REQUEST)).resolves.toEqual({
      ok: false,
      error: 'GPU probe failed',
    });
  });

  test('turns a payload-level error into the failure envelope', async () => {
    sendMessage.mockResolvedValue({
      type: 'UPDATE_COMPANY_RULES_RESULT',
      payload: { accepted: 0, rejected: [], error: 'rule schema mismatch' },
    });

    await expect(
      sendMessageTyped({ type: 'UPDATE_COMPANY_RULES', payload: { rules: [] } }),
    ).resolves.toEqual({ ok: false, error: 'rule schema mismatch' });
  });

  test('passes a healthy discriminated reply through unchanged', async () => {
    const reply = {
      type: 'PII_RESULT',
      payload: { requestId: 'req-1', spans: [] },
    };
    sendMessage.mockResolvedValue(reply);

    await expect(sendMessageTyped(DETECT_REQUEST)).resolves.toEqual(reply);
  });

  test('does not honor an undiscriminated {error} reply', async () => {
    sendMessage.mockResolvedValue({ error: 'listener missing' });

    await expect(sendMessageTyped(COLLECT_REQUEST)).resolves.toEqual({
      ok: false,
      error: 'Unexpected reply to COLLECT_SYSTEM_SIGNALS',
    });
  });

  test('accepts a bare {ok: true} reply only for requests with no declared reply', async () => {
    sendMessage.mockResolvedValue({ ok: true });

    await expect(
      sendMessageTyped({ type: 'SUPPORTED_PAGE_ACTIVITY', payload: { visible: true } }),
    ).resolves.toEqual({ ok: true });
    await expect(sendMessageTyped(COLLECT_REQUEST)).resolves.toEqual({
      ok: false,
      error: 'Unexpected reply to COLLECT_SYSTEM_SIGNALS',
    });
  });

  test('rejects a reply whose discriminant belongs to another request', async () => {
    sendMessage.mockResolvedValue({ type: 'NER_STATUS', payload: { mode: 'off', state: 'idle' } });

    await expect(sendMessageTyped(COLLECT_REQUEST)).resolves.toEqual({
      ok: false,
      error: 'Unexpected reply to COLLECT_SYSTEM_SIGNALS',
    });
  });

  test('propagates a transport rejection instead of masking it as a reply failure', async () => {
    sendMessage.mockRejectedValue(
      new Error('Could not establish connection. Receiving end does not exist.'),
    );

    await expect(sendMessageTyped(COLLECT_REQUEST)).rejects.toThrow(
      'Could not establish connection. Receiving end does not exist.',
    );
  });
});

describe('sendRuntimeMessageBestEffort', () => {
  const message = {
    type: 'SUPPORTED_PAGE_ACTIVITY',
    payload: { visible: true },
  } as const;

  test('swallows synchronous extension-context failures', () => {
    sendMessage.mockImplementationOnce(() => {
      throw new Error('Extension context invalidated.');
    });

    expect(() => sendRuntimeMessageBestEffort(message)).not.toThrow();
  });

  test('swallows asynchronous send failures', async () => {
    sendMessage.mockRejectedValueOnce(new Error('Receiving end does not exist.'));

    sendRuntimeMessageBestEffort(message);
    await Promise.resolve();

    expect(sendMessage).toHaveBeenCalledWith(message);
  });
});

describe('request channel split', () => {
  test('registers page protection state as tab-only, out of the runtime sender types', () => {
    expect(TAB_REQUEST_TYPES).toContain('GET_PAGE_PROTECTION_STATE');
    // @ts-expect-error GET_PAGE_PROTECTION_STATE is answered by a content script, not the runtime
    const runtimeReachable: RuntimeRequestType = 'GET_PAGE_PROTECTION_STATE';
    expect(runtimeReachable).toBe('GET_PAGE_PROTECTION_STATE');
  });
});

describe('sendTabMessageTyped reply narrowing', () => {
  test('sends to the tab and passes through the declared reply', async () => {
    const reply = { type: 'PAGE_PROTECTION_STATE', payload: { composerMatch: 'adapter' } };
    sendTabMessage.mockResolvedValue(reply);

    await expect(sendTabMessageTyped(7, { type: 'GET_PAGE_PROTECTION_STATE' })).resolves.toEqual(
      reply,
    );
    expect(sendTabMessage).toHaveBeenCalledWith(7, { type: 'GET_PAGE_PROTECTION_STATE' });
  });

  test('rejects a reply whose discriminant belongs to another request', async () => {
    sendTabMessage.mockResolvedValue({
      type: 'NER_STATUS',
      payload: { mode: 'off', state: 'idle' },
    });

    await expect(sendTabMessageTyped(7, { type: 'GET_PAGE_PROTECTION_STATE' })).resolves.toEqual({
      ok: false,
      error: 'Unexpected reply to GET_PAGE_PROTECTION_STATE',
    });
  });

  test('propagates a tab transport rejection', async () => {
    sendTabMessage.mockRejectedValue(new Error('No tab with id: 7.'));

    await expect(sendTabMessageTyped(7, { type: 'GET_PAGE_PROTECTION_STATE' })).rejects.toThrow(
      'No tab with id: 7.',
    );
  });
});

describe('background failure envelope', () => {
  test('builds the reply its own reader recognizes', () => {
    const reply = backgroundOperationError(new Error('boom'));

    expect(reply).toEqual({ ok: false, error: 'boom' });
    expect(isBackgroundOperationError(reply)).toBe(true);
  });

  test.each([
    ['a bare string', 'handler refused', 'handler refused'],
    ['a thrown non-Error', { code: 7 }, '[object Object]'],
  ] as const)('folds %s to text the decoder can classify', (_label, value, expected) => {
    expect(backgroundOperationError(value)).toEqual({ ok: false, error: expected });
  });

  test.each([
    ['a non-string error field', { ok: false, error: 7 }],
    ['a stringified flag', { ok: 'false', error: 'boom' }],
    ['a success reply', { ok: true, error: 'boom' }],
    ['null', null],
  ])('does not read %s as the envelope', (_label, reply) => {
    expect(isBackgroundOperationError(reply)).toBe(false);
  });
});
