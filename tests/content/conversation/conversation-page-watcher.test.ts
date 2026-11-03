/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://chat.test/"}
 */
import { CONVERSATION_URL_POLL_MS, RESPONSE_DEBOUNCE_MS } from '../../../src/content/constants';
import {
  normalizeConversationUrl,
  watchConversationUrl,
  watchTranscript,
} from '../../../src/content/conversation/conversation-page-watcher';

/** Let jsdom deliver a queued MutationObserver batch. */
async function flushMutations(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

/** Absolute form of a path, which is what the watcher reads from location. */
function pageUrl(path: string): string {
  return new URL(path, window.location.origin).href;
}

afterEach(() => {
  jest.useRealTimers();
});

describe('normalizeConversationUrl', () => {
  test('drops the query and hash but keeps the path', () => {
    expect(normalizeConversationUrl('https://chat.test/c/abc?turn=2#reply-9')).toBe(
      'https://chat.test/c/abc',
    );
    expect(normalizeConversationUrl('https://chat.test/c/abc')).toBe('https://chat.test/c/abc');
  });
});

describe('watchConversationUrl', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    window.history.replaceState({}, '', '/c/first');
  });

  test('reports a same-document path change on the next poll', () => {
    const onChange = jest.fn();
    let current = normalizeConversationUrl(window.location.href);
    watchConversationUrl(
      () => current,
      (next) => {
        current = next;
        onChange(next);
      },
    );

    window.history.pushState({}, '', '/c/second');
    jest.advanceTimersByTime(CONVERSATION_URL_POLL_MS);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(pageUrl('/c/second'));
  });

  test('does not report query or hash changes', () => {
    const onChange = jest.fn();
    const current = normalizeConversationUrl(window.location.href);
    watchConversationUrl(() => current, onChange);

    window.history.pushState({}, '', '/c/first?turn=2#reply-9');
    jest.advanceTimersByTime(CONVERSATION_URL_POLL_MS);

    expect(onChange).not.toHaveBeenCalled();
  });

  test('reports back/forward navigation immediately', () => {
    const onChange = jest.fn();
    let current = normalizeConversationUrl(window.location.href);
    watchConversationUrl(
      () => current,
      (next) => {
        current = next;
        onChange(next);
      },
    );

    window.history.pushState({}, '', '/c/second');
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(onChange).toHaveBeenCalledWith(pageUrl('/c/second'));
  });
});

describe('watchTranscript', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    document.body.replaceChildren();
  });

  test('scans once after the initial debounce', () => {
    const scan = jest.fn();
    watchTranscript(scan);

    expect(scan).not.toHaveBeenCalled();
    jest.advanceTimersByTime(RESPONSE_DEBOUNCE_MS);
    expect(scan).toHaveBeenCalledTimes(1);
  });

  test('coalesces a burst of mutations into one scan', async () => {
    const scan = jest.fn();
    watchTranscript(scan);
    jest.advanceTimersByTime(RESPONSE_DEBOUNCE_MS);

    document.body.append(document.createElement('div'));
    await flushMutations();
    document.body.append(document.createElement('span'));
    await flushMutations();
    jest.advanceTimersByTime(RESPONSE_DEBOUNCE_MS);

    expect(scan).toHaveBeenCalledTimes(2);
  });
});
