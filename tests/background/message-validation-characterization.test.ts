import { validateBackgroundMessage } from '../../src/background/message-validation';

const RUNTIME_ID = 'test-extension-id';
const CONTENT_URL = 'https://chatgpt.com/c/123';
const OPTIONS_URL = `chrome-extension://${RUNTIME_ID}/options/options.html`;

function sender(overrides: Partial<chrome.runtime.MessageSender> = {}): chrome.runtime.MessageSender {
  return { id: RUNTIME_ID, ...overrides } as chrome.runtime.MessageSender;
}

const contentSender = sender({
  url: CONTENT_URL,
  tab: { id: 1, url: CONTENT_URL } as chrome.tabs.Tab,
});
const optionsSender = sender({ url: OPTIONS_URL });

function validate(message: unknown, from: chrome.runtime.MessageSender = optionsSender) {
  return validateBackgroundMessage(message, from, RUNTIME_ID);
}

describe('background message validation payloads', () => {
  test('validates feedback reports from content scripts', () => {
    const payload = {
      text: 'Alice',
      detectedType: null,
      correctedType: 'PERSON',
      context: 'Alice lives here',
      timestamp: 1,
    };

    expect(validate({ type: 'LOG_FEEDBACK', payload }, contentSender)).toEqual({
      ok: true,
      context: 'content',
      type: 'LOG_FEEDBACK',
    });
    expect(validate({ type: 'LOG_FEEDBACK', payload: { ...payload, context: undefined } }, contentSender)).toEqual({
      ok: false,
      context: 'content',
      type: 'LOG_FEEDBACK',
      reason: 'invalid-payload',
    });
  });

  test('requires every adapter health field', () => {
    const payload = {
      host: 'chatgpt.com',
      adapter: 'chatgpt',
      status: 'healthy',
      inputFound: true,
      responseCount: 1,
      userMessageCount: 1,
    };

    expect(validate({ type: 'ADAPTER_HEALTH', payload }, contentSender)).toEqual({
      ok: false,
      context: 'content',
      type: 'ADAPTER_HEALTH',
      reason: 'invalid-payload',
    });
  });

  test('accepts any defined dev company rule bundle', () => {
    expect(validate({ type: 'APPLY_DEV_COMPANY_RULES', payload: { bundle: {} } })).toMatchObject({ ok: true });
    expect(validate({ type: 'APPLY_DEV_COMPANY_RULES', payload: { bundle: null } })).toMatchObject({ ok: true });
    expect(validate({ type: 'APPLY_DEV_COMPANY_RULES', payload: {} })).toEqual({
      ok: false,
      context: 'options',
      type: 'APPLY_DEV_COMPANY_RULES',
      reason: 'invalid-payload',
    });
  });

  test('treats NER status and local AI warm-up payloads as optional', () => {
    expect(validate({ type: 'GET_NER_STATUS' }, contentSender)).toMatchObject({ ok: true });
    expect(validate({ type: 'WARM_UP_LOCAL_AI', payload: {} })).toMatchObject({ ok: true });
    expect(validate({ type: 'WARM_UP_LOCAL_AI', payload: 'now' })).toEqual({
      ok: false,
      context: 'options',
      type: 'WARM_UP_LOCAL_AI',
      reason: 'invalid-payload',
    });
  });

  test('rejects a non-object detection config', () => {
    const base = { text: 'Alice', requestId: 'req-1' };

    expect(validate({ type: 'DETECT_PII', payload: { ...base, config: 'fast' } }, contentSender)).toEqual({
      ok: false,
      context: 'content',
      type: 'DETECT_PII',
      reason: 'invalid-payload',
    });
    expect(validate({ type: 'DETECT_PII', payload: { ...base, config: { nerEnabled: true } } }, contentSender)).toMatchObject({ ok: true });
  });

  test('only opens options URLs of this extension', () => {
    const url = `chrome-extension://${RUNTIME_ID}/options/options.html`;

    expect(validate({ type: 'OPEN_OPTIONS_PAGE', payload: { url } }, contentSender)).toMatchObject({ ok: true });
    expect(
      validate(
        { type: 'OPEN_OPTIONS_PAGE', payload: { url: 'chrome-extension://other-extension/options/options.html' } },
        contentSender,
      ),
    ).toEqual({
      ok: false,
      context: 'content',
      type: 'OPEN_OPTIONS_PAGE',
      reason: 'invalid-payload',
    });
  });

  test('treats a tab sender with an unparseable URL as unknown', () => {
    const weird = sender({ url: 'not a url', tab: {} as chrome.tabs.Tab });

    expect(validate({ type: 'DETECT_PII', payload: { text: 'x', requestId: 'r' } }, weird)).toEqual({
      ok: false,
      context: 'unknown',
      type: 'DETECT_PII',
      reason: 'unknown-sender',
    });
  });

  test('validates the audit query limit', () => {
    expect(validate({ type: 'AUDIT_QUERY' })).toMatchObject({ ok: true });
    expect(validate({ type: 'AUDIT_QUERY', payload: { limit: 10 } })).toMatchObject({ ok: true });
    expect(validate({ type: 'AUDIT_QUERY', payload: { limit: 'ten' } })).toEqual({
      ok: false,
      context: 'options',
      type: 'AUDIT_QUERY',
      reason: 'invalid-payload',
    });
  });
});
