import { validateBackgroundMessage } from '../../src/background/message-validation';
import { setCustomContentHostsForTests } from '../../src/background/custom-sites';

const RUNTIME_ID = 'test-extension-id';
const CONTENT_URL = 'https://chatgpt.com/c/123';
const OPTIONS_URL = `chrome-extension://${RUNTIME_ID}/options/options.html`;
const POPUP_URL = `chrome-extension://${RUNTIME_ID}/popup/popup.html`;
const OFFSCREEN_URL = `chrome-extension://${RUNTIME_ID}/offscreen/offscreen.html`;

function sender(overrides: Partial<chrome.runtime.MessageSender> = {}): chrome.runtime.MessageSender {
  return { id: RUNTIME_ID, ...overrides } as chrome.runtime.MessageSender;
}

const contentSender = sender({
  url: CONTENT_URL,
  tab: { id: 1, url: CONTENT_URL } as chrome.tabs.Tab,
});
const optionsSender = sender({ url: OPTIONS_URL });
const popupSender = sender({ url: POPUP_URL });
const offscreenSender = sender({ url: OFFSCREEN_URL });

function validate(message: unknown, from: chrome.runtime.MessageSender) {
  return validateBackgroundMessage(message, from, RUNTIME_ID);
}

describe('background message validation', () => {
  test('accepts a content detection request on a supported origin', () => {
    const result = validate({
      type: 'DETECT_PII',
      payload: { text: 'Alice Example', requestId: 'req-1' },
    }, contentSender);

    expect(result).toMatchObject({ ok: true, context: 'content', type: 'DETECT_PII' });
  });

  test('accepts the same detection request from the popup', () => {
    expect(validate({
      type: 'DETECT_PII',
      payload: { text: 'warmup', requestId: 'warmup-1' },
    }, popupSender)).toMatchObject({ ok: true, context: 'popup' });
  });

  test('accepts an adapter health report from a content script', () => {
    expect(validate({
      type: 'ADAPTER_HEALTH',
      payload: {
        host: 'chatgpt.com',
        adapter: 'ChatGPT',
        status: 'ok',
        inputFound: true,
        responseCount: 1,
        userMessageCount: 0,
        checkedAt: 1000,
      },
    }, contentSender)).toMatchObject({ ok: true, context: 'content' });
  });

  test('accepts a content sender from a granted custom host', () => {
    setCustomContentHostsForTests(['chat.example.com']);
    const customUrl = 'https://chat.example.com/c/1';
    expect(validate({
      type: 'DETECT_PII',
      payload: { text: 'Synthetic text', requestId: 'custom-1' },
    }, sender({ url: customUrl, tab: { id: 2, url: customUrl } as chrome.tabs.Tab }))).toMatchObject({
      ok: true,
      context: 'content',
    });
    setCustomContentHostsForTests([]);
  });

  test('accepts a detection request from the options rule test console', () => {
    expect(validate({
      type: 'DETECT_PII',
      payload: { text: 'Synthetic sample', requestId: 'rule-test-1' },
    }, optionsSender)).toMatchObject({ ok: true, context: 'options' });
  });

  test('rejects a sender with the wrong extension id', () => {
    const result = validate(
      { type: 'GET_SYSTEM_COMPATIBILITY_STATUS' },
      sender({ id: 'other-extension', url: CONTENT_URL, tab: contentSender.tab }),
    );
    expect(result).toMatchObject({ ok: false, reason: 'unknown-sender' });
  });

  test('rejects a content sender on a lookalike or unsupported origin', () => {
    for (const url of [
      'https://chatgpt.com.evil.tld/',
      'https://evil.tld/',
      'http://chatgpt.com/',
      'https://chatgpt.com:8443/',
    ]) {
      const result = validate(
        { type: 'DETECT_PII', payload: { text: 'x', requestId: 'r' } },
        sender({ url, tab: { id: 1, url } as chrome.tabs.Tab }),
      );
      expect(result).toMatchObject({ ok: false, reason: 'unknown-sender' });
    }
  });

  test('rejects a content script for an options-only message', () => {
    expect(validate({ type: 'AUDIT_EXPORT' }, contentSender)).toMatchObject({
      ok: false,
      reason: 'sender-not-allowed',
    });
    expect(validate({ type: 'AUDIT_QUERY' }, popupSender)).toMatchObject({
      ok: false,
      reason: 'sender-not-allowed',
    });
    expect(validate({ type: 'AUDIT_EXPORT' }, optionsSender)).toMatchObject({ ok: true });
  });

  test('rejects the offscreen document for background requests', () => {
    expect(validate({ type: 'AUDIT_VERIFY' }, offscreenSender)).toMatchObject({
      ok: false,
      reason: 'sender-not-allowed',
    });
  });

  test('only the options page may change Local AI or apply a recommendation', () => {
    expect(validate({
      type: 'SET_LOCAL_AI_DETECTION',
      payload: { enabled: false },
    }, contentSender)).toMatchObject({ ok: false, reason: 'sender-not-allowed' });

    expect(validate({
      type: 'SET_LOCAL_AI_DETECTION',
      payload: { enabled: false },
    }, optionsSender)).toMatchObject({ ok: true });

    expect(validate({
      type: 'APPLY_CRITICAL_RECOMMENDATION',
      payload: { accepted: true },
    }, optionsSender)).toMatchObject({ ok: true });
  });

  test('validates payload shapes', () => {
    const invalid: Array<[unknown, chrome.runtime.MessageSender]> = [
      [{ type: 'DETECT_PII', payload: { text: '', requestId: 'r' } }, contentSender],
      [{ type: 'DETECT_PII', payload: { text: 'x' } }, contentSender],
      [{ type: 'CANCEL_DETECTION', payload: {} }, contentSender],
      [{ type: 'OPEN_OPTIONS_PAGE', payload: { url: 'https://evil.tld/' } }, contentSender],
      [{ type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: 'yes' } }, optionsSender],
      [{ type: 'SUPPORTED_PAGE_ACTIVITY', payload: { visible: 'yes' } }, contentSender],
      [{ type: 'APPLY_CRITICAL_RECOMMENDATION', payload: { accepted: 'yes' } }, optionsSender],
      [{ type: 'AUDIT_APPEND', payload: {} }, optionsSender],
      [{ type: 'AUDIT_QUERY', payload: { limit: 'many' } }, optionsSender],
    ];
    for (const [message, sender] of invalid) {
      expect(validate(message, sender)).toMatchObject({
        ok: false,
        reason: 'invalid-payload',
      });
    }
  });

  test('accepts a valid options URL and rejects external URLs', () => {
    expect(validate({
      type: 'OPEN_OPTIONS_PAGE',
      payload: { url: `${OPTIONS_URL}#vault-section` },
    }, contentSender)).toMatchObject({ ok: true });

    expect(validate({
      type: 'OPEN_OPTIONS_PAGE',
      payload: { url: 'https://evil.tld/' },
    }, contentSender)).toMatchObject({ ok: false, reason: 'invalid-payload' });
  });

  test('accepts a valid audit append and rejects a missing type', () => {
    expect(validate({
      type: 'AUDIT_APPEND',
      payload: { type: 'reveal', spanCount: 1 },
    }, contentSender)).toMatchObject({ ok: true });

    expect(validate({ type: 'AUDIT_APPEND', payload: {} }, optionsSender)).toMatchObject({
      ok: false,
      reason: 'invalid-payload',
    });
  });

  test('rejects unknown types and non-object messages', () => {
    expect(validate({ type: 'NOPE' }, contentSender)).toMatchObject({
      ok: false,
      reason: 'unknown-type',
    });
    expect(validate(null, contentSender)).toMatchObject({ ok: false, reason: 'invalid-message' });
    expect(validate('DETECT_PII', contentSender)).toMatchObject({ ok: false, reason: 'invalid-message' });
  });
});
