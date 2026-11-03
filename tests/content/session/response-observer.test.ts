/** @jest-environment jsdom */

import { ResponseObserver } from '../../../src/content/session/response-observer';
import type { SiteAdapter } from '../../../src/content/site-adapters/site-adapter';
import { RESPONSE_DEBOUNCE_MS } from '../../../src/content/constants';

/**
 * MutationObserver notifications are delivered asynchronously. Drain them
 * without advancing the debounce clock, so each test decides exactly when the
 * debounce window expires instead of sleeping past it.
 */
async function flushMutations(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  jest.advanceTimersByTime(0);
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

/** Deliver pending mutations, then let the debounce window expire. */
async function settle(): Promise<void> {
  await flushMutations();
  jest.advanceTimersByTime(RESPONSE_DEBOUNCE_MS);
}

/**
 * Mirrors how a streaming chat page behaves: response elements are appended
 * empty while the model is still generating, then filled in one or more
 * bursts. Langdock in particular pauses between markdown blocks.
 */
function makeAdapter(): SiteAdapter {
  const getEls = () => Array.from(document.querySelectorAll<HTMLElement>('[data-response]'));

  return {
    name: 'streaming-site',
    getInputElement: () => null,
    getResponseElements: getEls,
    observeResponses: (cb) => {
      const seen = new WeakSet<HTMLElement>();
      const observer = new MutationObserver(() => {
        for (const el of getEls()) {
          if (!seen.has(el)) {
            seen.add(el);
            cb(el);
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      return observer;
    },
  };
}

function appendResponse(): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('data-response', '');
  document.body.append(el);
  return el;
}

describe('ResponseObserver streaming behaviour', () => {
  let observer: ResponseObserver | null = null;

  beforeEach(() => {
    jest.useFakeTimers();
    document.body.replaceChildren();
  });

  afterEach(() => {
    observer?.stop();
    observer = null;
    jest.useRealTimers();
  });

  test('reports an element filled in a single burst exactly once', async () => {
    const onResponseWithPlaceholders = jest.fn();
    observer = new ResponseObserver(makeAdapter(), { onResponseWithPlaceholders });
    observer.start();

    const el = appendResponse();
    await flushMutations();

    el.textContent = 'Absatz 1 — [PERSON_1] besucht den Supermarkt';
    await settle();

    // Previously fired twice: once from an unconditional timer in
    // watchElement and again via the debounce path.
    expect(onResponseWithPlaceholders).toHaveBeenCalledTimes(1);
  });

  test('still reports placeholders that stream in after a pause longer than the debounce', async () => {
    const onResponseWithPlaceholders = jest.fn();
    observer = new ResponseObserver(makeAdapter(), { onResponseWithPlaceholders });
    observer.start();

    // Appended empty while the previous block is still generating.
    const el = appendResponse();
    await flushMutations();

    // Heading arrives, then the model pauses past the debounce window. The
    // old one-shot observer disconnected here and never looked again.
    el.textContent = 'Absatz 2 — Kontaktdaten';
    await settle();
    expect(onResponseWithPlaceholders).not.toHaveBeenCalled();

    // The rest of the paragraph, carrying the placeholders.
    el.textContent = 'Absatz 2 — Kontaktdaten [PERSON_1], [EMAIL_3], [PHONE_3]';
    await settle();

    expect(onResponseWithPlaceholders).toHaveBeenCalledTimes(1);
    expect(onResponseWithPlaceholders.mock.calls[0][1]).toContain('[PERSON_1]');
  });

  test('does not re-report an element whose content has not changed', async () => {
    const onResponseWithPlaceholders = jest.fn();
    observer = new ResponseObserver(makeAdapter(), { onResponseWithPlaceholders });
    observer.start();

    const el = appendResponse();
    await flushMutations();
    el.textContent = 'Reply mentioning [PERSON_1]';
    await settle();

    // A child mutation that carries no new text — e.g. the reveal overlay
    // this extension appends itself, or a framework re-render.
    el.append(document.createElement('span'));
    await settle();

    expect(onResponseWithPlaceholders).toHaveBeenCalledTimes(1);
  });

  test('watches an element again after a stop()/start() cycle', async () => {
    const onResponseWithPlaceholders = jest.fn();
    observer = new ResponseObserver(makeAdapter(), { onResponseWithPlaceholders });
    observer.start();

    const el = appendResponse();
    await flushMutations();

    // stop() disconnects the element's observer, so the bookkeeping that
    // records it as watched has to go with it — otherwise the element is
    // never re-observed and its reply stays unrevealable.
    observer.stop();
    observer.start();

    // The restarted observer needs a fresh mutation to notice the element
    // again, exactly as it would on a live page.
    document.body.append(document.createElement('span'));
    await flushMutations();

    el.textContent = 'Reply after restart mentioning [PERSON_1]';
    await settle();

    expect(onResponseWithPlaceholders).toHaveBeenCalledTimes(1);
  });

  test('supports adapters that cannot observe responses', async () => {
    const onResponseWithPlaceholders = jest.fn();
    const existing = document.createElement('div');
    existing.textContent = 'Answer with [PERSON_1]';
    document.body.append(existing);

    const adapter: SiteAdapter = {
      name: 'generic',
      getInputElement: () => null,
      getResponseElements: () => [existing],
    };

    observer = new ResponseObserver(adapter, { onResponseWithPlaceholders });
    observer.start();

    // Existing responses are inspected immediately, without waiting.
    expect(onResponseWithPlaceholders).toHaveBeenCalledWith(existing, 'Answer with [PERSON_1]');

    // Nothing appended later is reported, and nothing throws.
    const late = document.createElement('div');
    late.textContent = 'Late reply with [PERSON_2]';
    document.body.append(late);
    await settle();
    expect(onResponseWithPlaceholders).toHaveBeenCalledTimes(1);
  });

  test('stops watching elements after stop()', async () => {
    const onResponseWithPlaceholders = jest.fn();
    observer = new ResponseObserver(makeAdapter(), { onResponseWithPlaceholders });
    observer.start();

    const el = appendResponse();
    await flushMutations();
    observer.stop();

    el.textContent = 'Late reply with [PERSON_1]';
    await settle();

    expect(onResponseWithPlaceholders).not.toHaveBeenCalled();
  });
});
