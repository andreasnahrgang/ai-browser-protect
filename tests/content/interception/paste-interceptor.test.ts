/** @jest-environment jsdom */

import {
  PasteInterceptor,
  type PasteInterceptorCallbacks,
} from '../../../src/content/interception/paste-interceptor';
import type { SiteAdapter } from '../../../src/content/site-adapters/site-adapter';
import type { PiiSpan } from '../../../src/shared/protocol/message-types';
import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';

describe('PasteInterceptor', () => {
  const adapter: SiteAdapter = {
    name: 'test',
    getInputElement: () => null,
    getResponseElements: () => [],
    observeResponses: jest.fn() as unknown as SiteAdapter['observeResponses'],
  };

  const makeCallbacks = (): PasteInterceptorCallbacks & Record<string, jest.Mock> => ({
    onAnalyzing: jest.fn(),
    onNoPii: jest.fn(),
    onPiiDetected: jest.fn(),
    onError: jest.fn(),
    onCanceled: jest.fn(),
    onPasteBlocked: jest.fn(),
    onComposerLookup: jest.fn(),
  });

  async function flushAsyncWork(rounds = 10): Promise<void> {
    for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  }

  /** A paste event carrying `text` as its clipboard payload. Composed, as a
   *  real one is, so it crosses a shadow boundary the way the browser's does. */
  const pasteEvent = (text: string): ClipboardEvent => {
    const event = new Event('paste', {
      bubbles: true,
      cancelable: true,
      composed: true,
    }) as ClipboardEvent;
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => text },
    });
    return event;
  };

  beforeEach(() => {
    jest.resetAllMocks();
    document.body.replaceChildren();
    window.getSelection()?.removeAllRanges();
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({
      pg_settings: DEFAULT_SETTINGS,
    });
  });

  test('holds a qualifying paste before an existing ChatGPT capture listener can receive it', async () => {
    const input = document.createElement('div');
    input.contentEditable = 'true';
    document.body.append(input);

    const chatGptAdapter: SiteAdapter = {
      ...adapter,
      getInputElement: () => input,
    };
    const callbacks = makeCallbacks();
    const interceptor = new PasteInterceptor(chatGptAdapter, callbacks);
    const chatGptCaptureListener = jest.fn();

    document.addEventListener('paste', chatGptCaptureListener, true);
    interceptor.start();

    const paste = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(paste, 'clipboardData', {
      value: {
        getData: () => 'Synthetic private text that needs a review before it can be pasted.',
      },
    });
    input.dispatchEvent(paste);

    expect(paste.defaultPrevented).toBe(true);
    expect(chatGptCaptureListener).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(callbacks.onAnalyzing).toHaveBeenCalledTimes(1);

    interceptor.stop();
    document.removeEventListener('paste', chatGptCaptureListener, true);
  });

  test('registers the paste guard before settings initialization completes', async () => {
    const input = document.createElement('div');
    input.contentEditable = 'true';
    document.body.append(input);

    let finishInitialization: () => void = () => undefined;
    const initialization = new Promise<void>((resolve) => {
      finishInitialization = resolve;
    });
    const callbacks = makeCallbacks();
    const interceptor = new PasteInterceptor(
      { ...adapter, getInputElement: () => input },
      callbacks,
      { waitForReady: () => initialization },
    );
    const pageCaptureListener = jest.fn();

    document.addEventListener('paste', pageCaptureListener, true);
    interceptor.start();

    const paste = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(paste, 'clipboardData', {
      value: { getData: () => 'Synthetic private text that is held while settings initialize.' },
    });
    input.dispatchEvent(paste);

    expect(paste.defaultPrevented).toBe(true);
    expect(pageCaptureListener).not.toHaveBeenCalled();
    expect(callbacks.onAnalyzing).not.toHaveBeenCalled();

    finishInitialization();
    await Promise.resolve();
    expect(callbacks.onAnalyzing).toHaveBeenCalledTimes(1);

    interceptor.stop();
    document.removeEventListener('paste', pageCaptureListener, true);
  });

  test('restores an initial paste when content initialization fails', async () => {
    const input = document.createElement('div');
    input.contentEditable = 'true';
    document.body.append(input);
    const callbacks = makeCallbacks();
    const failingAdapter: SiteAdapter = {
      ...adapter,
      getInputElement: () => input,
    };
    const interceptor = new PasteInterceptor(failingAdapter, callbacks, {
      waitForReady: async () => {
        throw new Error('Initial state could not be restored');
      },
    });
    interceptor.start();

    const paste = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(paste, 'clipboardData', {
      value: { getData: () => 'Synthetic private text that must not be silently lost.' },
    });
    input.dispatchEvent(paste);

    await Promise.resolve();
    await Promise.resolve();

    expect(callbacks.onError).toHaveBeenCalledWith('Initial state could not be restored');
    expect(input.textContent).toBe('Synthetic private text that must not be silently lost.');

    interceptor.stop();
  });

  test('sends detection text only and leaves option resolution to the background', async () => {
    const callbacks = makeCallbacks();
    const interceptor = new PasteInterceptor(adapter, callbacks) as any;
    (chrome.runtime.sendMessage as jest.Mock).mockResolvedValueOnce({
      type: 'PII_RESULT',
      payload: { requestId: 'test', spans: [] },
    });

    await interceptor.analyze('secret text');

    expect(chrome.storage.local.get).not.toHaveBeenCalled();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'DETECT_PII',
      payload: expect.objectContaining({ text: 'secret text' }),
    });
    const [[sent]] = (chrome.runtime.sendMessage as jest.Mock).mock.calls;
    expect(sent.payload).not.toHaveProperty('config');
  });

  test('carries a degraded NER outcome to the no-PII handler', async () => {
    const nerFailure = { state: 'unavailable' as const, message: 'Missing transformer NER assets' };
    const callbacks = makeCallbacks();
    const interceptor = new PasteInterceptor(adapter, callbacks) as any;
    (chrome.runtime.sendMessage as jest.Mock).mockResolvedValueOnce({
      type: 'PII_RESULT',
      payload: { requestId: 'test', spans: [], nerFailure },
    });

    await interceptor.analyze('secret text');

    expect(callbacks.onNoPii).toHaveBeenCalledWith('secret text', nerFailure);
  });

  test('carries a degraded NER outcome to the review handler', async () => {
    const nerFailure = { state: 'failed' as const, message: 'model exploded' };
    const span: PiiSpan = {
      start: 0,
      end: 6,
      entity_type: 'PERSON',
      score: 1,
      text: 'secret',
      source: 'regex',
    };
    const callbacks = makeCallbacks();
    const interceptor = new PasteInterceptor(adapter, callbacks) as any;
    (chrome.runtime.sendMessage as jest.Mock).mockResolvedValueOnce({
      type: 'PII_RESULT',
      payload: { requestId: 'test', spans: [span], timings: { totalMs: 7 }, nerFailure },
    });

    await interceptor.analyze('secret text');

    expect(callbacks.onPiiDetected).toHaveBeenCalledWith(
      'secret text',
      [span],
      { totalMs: 7 },
      nerFailure,
    );
  });

  test('does not paste original text when the extension context was invalidated', async () => {
    const callbacks = makeCallbacks();
    const interceptor = new PasteInterceptor(adapter, callbacks) as any;

    interceptor.insertIntoComposer = jest.fn();
    (chrome.runtime.sendMessage as jest.Mock).mockRejectedValueOnce(
      new Error('Extension context invalidated.'),
    );

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await interceptor.analyze('secret text');

    expect(callbacks.onError).toHaveBeenCalledWith(
      'Extension reloaded. Refresh this page and paste again.',
    );
    expect(interceptor.insertIntoComposer).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();

    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  test('still pastes the original text for other detection errors', async () => {
    const callbacks = makeCallbacks();
    const interceptor = new PasteInterceptor(adapter, callbacks) as any;

    interceptor.insertIntoComposer = jest.fn();
    (chrome.runtime.sendMessage as jest.Mock).mockRejectedValueOnce(
      new Error('Unexpected detection failure'),
    );

    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await interceptor.analyze('secret text');

    expect(callbacks.onError).toHaveBeenCalledWith('Unexpected detection failure');
    expect(interceptor.insertIntoComposer).toHaveBeenCalledWith('secret text');
    expect(errorSpy).toHaveBeenCalled();

    errorSpy.mockRestore();
  });

  test('sends a cancellation request and does not paste when the user cancels detection without a paste decision handler', async () => {
    const callbacks = makeCallbacks();
    const interceptor = new PasteInterceptor(adapter, callbacks) as any;

    (chrome.runtime.sendMessage as jest.Mock).mockImplementation((message) => {
      if (message.type === 'DETECT_PII') {
        return new Promise(() => undefined);
      }
      return Promise.resolve({
        type: 'DETECTION_CANCELED',
        payload: { requestId: message.payload.requestId },
      });
    });

    interceptor.insertIntoComposer = jest.fn();
    const detection = interceptor.analyze('secret text');
    await Promise.resolve();

    interceptor.cancelActiveDetection();

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'CANCEL_DETECTION',
        payload: expect.objectContaining({ requestId: expect.stringMatching(/^pg_/) }),
      }),
    );
    expect(callbacks.onCanceled).toHaveBeenCalledWith(true);
    expect(callbacks.onCanceled).toHaveBeenCalledTimes(1);
    expect(interceptor.insertIntoComposer).not.toHaveBeenCalled();

    void detection;
  });

  test('pastes original text when explicit cancellation decision chooses paste without checking', async () => {
    const callbacks = makeCallbacks();
    callbacks.onExplicitCancelDecision = jest.fn().mockResolvedValue('paste-original');
    const interceptor = new PasteInterceptor(adapter, callbacks) as any;

    (chrome.runtime.sendMessage as jest.Mock).mockImplementation((message) => {
      if (message.type === 'DETECT_PII') return new Promise(() => undefined);
      return Promise.resolve({
        type: 'DETECTION_CANCELED',
        payload: { requestId: message.payload.requestId },
      });
    });

    interceptor.insertIntoComposer = jest.fn();
    const detection = interceptor.analyze('secret text');
    await Promise.resolve();

    interceptor.cancelActiveDetection();
    await Promise.resolve();

    expect(callbacks.onExplicitCancelDecision).toHaveBeenCalledWith('secret text');
    expect(interceptor.insertIntoComposer).toHaveBeenCalledWith('secret text');
    void detection;
  });

  test('drops original text when explicit cancellation decision chooses don’t paste', async () => {
    const callbacks = makeCallbacks();
    callbacks.onExplicitCancelDecision = jest.fn().mockResolvedValue('drop');
    const interceptor = new PasteInterceptor(adapter, callbacks) as any;

    (chrome.runtime.sendMessage as jest.Mock).mockImplementation((message) => {
      if (message.type === 'DETECT_PII') return new Promise(() => undefined);
      return Promise.resolve({
        type: 'DETECTION_CANCELED',
        payload: { requestId: message.payload.requestId },
      });
    });

    interceptor.insertIntoComposer = jest.fn();
    const detection = interceptor.analyze('secret text');
    await Promise.resolve();

    interceptor.cancelActiveDetection();
    await Promise.resolve();

    expect(callbacks.onExplicitCancelDecision).toHaveBeenCalledWith('secret text');
    expect(interceptor.insertIntoComposer).not.toHaveBeenCalled();
    void detection;
  });

  test('ignores late detection results after explicit user cancellation wins the race', async () => {
    const callbacks = makeCallbacks();
    callbacks.onExplicitCancelDecision = jest.fn().mockResolvedValue('drop');
    const interceptor = new PasteInterceptor(adapter, callbacks) as any;
    let resolveDetection: (value: unknown) => void = () => undefined;

    (chrome.runtime.sendMessage as jest.Mock).mockImplementation((message) => {
      if (message.type === 'DETECT_PII') {
        return new Promise((resolve) => {
          resolveDetection = resolve;
        });
      }
      return Promise.resolve({
        type: 'DETECTION_CANCELED',
        payload: { requestId: message.payload.requestId },
      });
    });

    const detection = interceptor.analyze('secret text');
    await Promise.resolve();
    interceptor.cancelActiveDetection();
    await Promise.resolve();

    resolveDetection({
      type: 'PII_RESULT',
      payload: {
        requestId: 'late',
        spans: [
          { start: 0, end: 6, entity_type: 'PERSON', score: 1, text: 'secret', source: 'manual' },
        ],
      },
    });
    await detection;

    expect(callbacks.onPiiDetected).not.toHaveBeenCalled();
    expect(callbacks.onNoPii).not.toHaveBeenCalled();
  });

  describe('paste serialization', () => {
    const LONG_ENOUGH = 'Synthetic private text that should have been reviewed.';
    const REDACTED = 'Redacted [PERSON_1] text.';

    const deferred = <T>() => {
      let resolve: (value: T) => void = () => undefined;
      const promise = new Promise<T>((settle) => {
        resolve = settle;
      });
      return { promise, resolve };
    };

    const countDetectionRequests = (): number =>
      (chrome.runtime.sendMessage as jest.Mock).mock.calls.filter(
        ([message]) => message.type === 'DETECT_PII',
      ).length;

    test('keeps the first paste’s target when another paste arrives during detection', async () => {
      // The review is asynchronous. A second paste that overwrote the saved
      // target would make the first review insert somewhere it was never
      // taken from, so it is held rather than silently accepted.
      const composer = document.createElement('textarea');
      const decoy = document.createElement('div');
      decoy.setAttribute('contenteditable', 'true');
      document.body.append(composer, decoy);

      const callbacks = makeCallbacks();
      let resolved: HTMLElement | null = composer;
      const interceptor = new PasteInterceptor(
        { ...adapter, getInputElement: () => resolved },
        callbacks,
      );
      interceptor.start();

      const detection = deferred<unknown>();
      (chrome.runtime.sendMessage as jest.Mock).mockImplementation((message) => {
        if (message.type === 'DETECT_PII') return detection.promise;
        return Promise.resolve({
          type: 'DETECTION_CANCELED',
          payload: { requestId: message.payload.requestId },
        });
      });

      composer.dispatchEvent(pasteEvent(LONG_ENOUGH));
      await flushAsyncWork();
      expect(callbacks.onAnalyzing).toHaveBeenCalledTimes(1);

      // The site rebuilds while detection runs and the adapter now matches
      // something else entirely.
      resolved = decoy;
      const secondPaste = pasteEvent('A second synthetic paste that must wait its turn.');
      decoy.dispatchEvent(secondPaste);

      expect(secondPaste.defaultPrevented).toBe(true);
      expect(callbacks.onPasteBlocked).toHaveBeenCalledTimes(1);
      expect(countDetectionRequests()).toBe(1);

      detection.resolve({
        type: 'PII_RESULT',
        payload: {
          requestId: 'first',
          spans: [
            {
              start: 0,
              end: 9,
              entity_type: 'PERSON',
              score: 1,
              text: 'Synthetic',
              source: 'manual',
            },
          ],
        },
      });
      await flushAsyncWork();
      expect(callbacks.onPiiDetected).toHaveBeenCalledTimes(1);

      interceptor.insertIntoComposer(REDACTED);

      expect(composer.value).toBe(REDACTED);
      expect(decoy.textContent).toBe('');

      interceptor.stop();
    });

    test('accepts a new paste once the reviewed text has been inserted', async () => {
      const composer = document.createElement('textarea');
      document.body.append(composer);

      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(
        { ...adapter, getInputElement: () => composer },
        callbacks,
      );
      interceptor.start();

      const responses = [
        {
          type: 'PII_RESULT',
          payload: {
            requestId: 'first',
            spans: [
              {
                start: 0,
                end: 9,
                entity_type: 'PERSON',
                score: 1,
                text: 'Synthetic',
                source: 'manual',
              },
            ],
          },
        },
        { type: 'PII_RESULT', payload: { requestId: 'second', spans: [] } },
      ];
      (chrome.runtime.sendMessage as jest.Mock).mockImplementation((message) => {
        if (message.type === 'DETECT_PII') return Promise.resolve(responses.shift());
        return Promise.resolve({
          type: 'DETECTION_CANCELED',
          payload: { requestId: message.payload.requestId },
        });
      });

      composer.dispatchEvent(pasteEvent(LONG_ENOUGH));
      await flushAsyncWork();
      expect(callbacks.onPiiDetected).toHaveBeenCalledTimes(1);

      const blockedPaste = pasteEvent('A second synthetic paste during review.');
      composer.dispatchEvent(blockedPaste);
      await flushAsyncWork();
      expect(blockedPaste.defaultPrevented).toBe(true);
      expect(callbacks.onPasteBlocked).toHaveBeenCalledTimes(1);
      expect(countDetectionRequests()).toBe(1);

      interceptor.insertIntoComposer(REDACTED);
      expect(composer.value).toBe(REDACTED);

      // The review is over; the next paste is its own request.
      composer.dispatchEvent(pasteEvent('A third synthetic paste that is reviewed on its own.'));
      await flushAsyncWork();

      expect(callbacks.onPasteBlocked).toHaveBeenCalledTimes(1);
      expect(countDetectionRequests()).toBe(2);
      expect(callbacks.onNoPii).toHaveBeenCalledWith(
        'A third synthetic paste that is reviewed on its own.',
        undefined,
      );

      interceptor.stop();
    });

    test('keeps the first paste’s target while its cancel decision is pending', async () => {
      const composer = document.createElement('textarea');
      const decoy = document.createElement('div');
      decoy.setAttribute('contenteditable', 'true');
      document.body.append(composer, decoy);

      const decision = deferred<'paste-original' | 'drop'>();
      const callbacks = makeCallbacks();
      callbacks.onExplicitCancelDecision = jest.fn(() => decision.promise);
      let resolved: HTMLElement | null = composer;
      const interceptor = new PasteInterceptor(
        { ...adapter, getInputElement: () => resolved },
        callbacks,
      );
      interceptor.start();

      (chrome.runtime.sendMessage as jest.Mock).mockImplementation((message) => {
        if (message.type === 'DETECT_PII') return new Promise(() => undefined);
        return Promise.resolve({
          type: 'DETECTION_CANCELED',
          payload: { requestId: message.payload.requestId },
        });
      });

      composer.dispatchEvent(pasteEvent(LONG_ENOUGH));
      await flushAsyncWork();

      interceptor.cancelActiveDetection();
      await flushAsyncWork();
      expect(callbacks.onExplicitCancelDecision).toHaveBeenCalledWith(LONG_ENOUGH);

      // The dialog is still open; a second paste must not take over the slot
      // the decision will resolve against.
      resolved = decoy;
      const blockedPaste = pasteEvent('A second synthetic paste while the dialog is open.');
      decoy.dispatchEvent(blockedPaste);
      expect(blockedPaste.defaultPrevented).toBe(true);
      expect(callbacks.onPasteBlocked).toHaveBeenCalledTimes(1);

      decision.resolve('paste-original');
      await flushAsyncWork();

      expect(composer.value).toBe(LONG_ENOUGH);
      expect(decoy.textContent).toBe('');

      interceptor.stop();
    });
  });

  describe('message box lookup reporting', () => {
    const LONG_ENOUGH = 'Synthetic private text that should have been reviewed.';

    test('still reviews a qualifying paste the adapter does not recognize', () => {
      // The signed-out ChatGPT case (#32): a real composer wearing markup the
      // adapter knows nothing about. Protection used to end here; now the
      // paste target itself is taken as the message box, and the guess is
      // reported rather than passed off as a healthy match.
      const composer = document.createElement('textarea');
      document.body.append(composer);
      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(adapter, callbacks);
      interceptor.start();

      const paste = pasteEvent(LONG_ENOUGH);
      composer.dispatchEvent(paste);

      expect(paste.defaultPrevented).toBe(true);
      expect(callbacks.onComposerLookup).toHaveBeenCalledWith('generic');
      expect(callbacks.onComposerLookup).not.toHaveBeenCalledWith('none');

      interceptor.stop();
    });

    test('reviews a paste dispatched at a node inside a contenteditable composer', () => {
      const composer = document.createElement('div');
      composer.setAttribute('contenteditable', 'true');
      const paragraph = document.createElement('p');
      composer.append(paragraph);
      document.body.append(composer);
      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(adapter, callbacks);
      interceptor.start();

      // Browsers dispatch at the deepest editable node, not at the host.
      const paste = pasteEvent(LONG_ENOUGH);
      paragraph.dispatchEvent(paste);

      expect(paste.defaultPrevented).toBe(true);
      expect(callbacks.onComposerLookup).toHaveBeenCalledWith('generic');

      interceptor.stop();
    });

    test('reviews a paste into a composer inside a shadow root', () => {
      // `event.target` is retargeted at the shadow host, which used to read
      // as a missing message box. The composed path names the real target.
      const host = document.createElement('div');
      document.body.append(host);
      const shadow = host.attachShadow({ mode: 'open' });
      const composer = document.createElement('textarea');
      shadow.append(composer);

      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(adapter, callbacks);
      interceptor.start();

      const paste = pasteEvent(LONG_ENOUGH);
      composer.dispatchEvent(paste);

      expect(paste.defaultPrevented).toBe(true);
      expect(callbacks.onComposerLookup).toHaveBeenCalledWith('generic');

      interceptor.stop();
    });

    test('stays quiet for a paste too short to have been reviewed', () => {
      const composer = document.createElement('textarea');
      document.body.append(composer);
      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(adapter, callbacks);
      interceptor.start();

      composer.dispatchEvent(pasteEvent('short'));

      expect(callbacks.onComposerLookup).not.toHaveBeenCalled();

      interceptor.stop();
    });

    test('neither reviews nor reports a paste into a single-line field that is no composer', () => {
      // A search or settings field on a supported host. No site's message box
      // is an <input>, so this says nothing about whether the adapter still
      // matches — and a warning here would be a false alarm the user cannot
      // clear.
      const searchField = document.createElement('input');
      searchField.type = 'text';
      document.body.append(searchField);
      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(adapter, callbacks);
      interceptor.start();

      const paste = pasteEvent(LONG_ENOUGH);
      searchField.dispatchEvent(paste);

      expect(paste.defaultPrevented).toBe(false);
      expect(callbacks.onComposerLookup).not.toHaveBeenCalled();

      interceptor.stop();
    });

    test('stays quiet for a paste at a target that could not have accepted text', () => {
      // Chrome delivers Ctrl+V here with nothing focused. It is not evidence
      // that the adapter stopped matching, and it must not raise a warning.
      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(adapter, callbacks);
      interceptor.start();

      document.body.dispatchEvent(pasteEvent(LONG_ENOUGH));

      expect(callbacks.onComposerLookup).not.toHaveBeenCalled();

      interceptor.stop();
    });

    test('stays quiet while interception is disabled', () => {
      const composer = document.createElement('textarea');
      document.body.append(composer);
      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(adapter, callbacks);
      interceptor.setEnabled(false);
      interceptor.start();

      composer.dispatchEvent(pasteEvent(LONG_ENOUGH));

      expect(callbacks.onComposerLookup).not.toHaveBeenCalled();

      interceptor.stop();
    });

    test('reports a resolved message box so a stale warning clears', () => {
      const input = document.createElement('div');
      input.setAttribute('contenteditable', 'true');
      document.body.append(input);
      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(
        { ...adapter, getInputElement: () => input },
        callbacks,
      );
      interceptor.start();

      input.dispatchEvent(pasteEvent(LONG_ENOUGH));

      expect(callbacks.onComposerLookup).toHaveBeenCalledWith('adapter');
      expect(callbacks.onComposerLookup).not.toHaveBeenCalledWith('generic');
      expect(callbacks.onComposerLookup).not.toHaveBeenCalledWith('none');

      interceptor.stop();
    });

    test('reports a lookup that succeeds for a paste aimed elsewhere on the page', () => {
      // A paste into a search field proves the adapter still matches, even
      // though this paste is none of the interceptor's business.
      const input = document.createElement('div');
      input.setAttribute('contenteditable', 'true');
      const elsewhere = document.createElement('input');
      document.body.append(input, elsewhere);
      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(
        { ...adapter, getInputElement: () => input },
        callbacks,
      );
      interceptor.start();

      const paste = pasteEvent(LONG_ENOUGH);
      elsewhere.dispatchEvent(paste);

      expect(callbacks.onComposerLookup).toHaveBeenCalledWith('adapter');
      expect(paste.defaultPrevented).toBe(false);

      interceptor.stop();
    });

    test('reports the missing message box when reviewed text has nowhere to land', () => {
      // The composer went away between the paste and the insert: review ran,
      // and its result would otherwise vanish without a word.
      const callbacks = makeCallbacks();
      const interceptor = new PasteInterceptor(adapter, callbacks);

      interceptor.insertIntoComposer('Redacted [PERSON_1] text.');

      expect(callbacks.onComposerLookup).toHaveBeenCalledWith('none');
      expect(document.body.textContent).toBe('');
    });

    test('inserts and reports success when the message box is still there', () => {
      const input = document.createElement('div');
      input.setAttribute('contenteditable', 'true');
      document.body.append(input);
      const callbacks = makeCallbacks();
      const insertingAdapter: SiteAdapter = {
        ...adapter,
        getInputElement: () => input,
      };
      const interceptor = new PasteInterceptor(insertingAdapter, callbacks);

      interceptor.insertIntoComposer('Redacted [PERSON_1] text.');

      expect(input.textContent).toBe('Redacted [PERSON_1] text.');
      expect(callbacks.onComposerLookup).not.toHaveBeenCalledWith('none');
    });

    test('inserts back into the composer the paste came from, not a fresh lookup', () => {
      // Review is asynchronous. Asking the adapter again afterwards means the
      // reviewed text can land somewhere other than where it was taken from —
      // or nowhere, if the adapter has stopped matching in the meantime.
      const composer = document.createElement('textarea');
      const decoy = document.createElement('div');
      decoy.setAttribute('contenteditable', 'true');
      document.body.append(composer, decoy);

      const callbacks = makeCallbacks();
      let resolved: HTMLElement | null = null;
      const interceptor = new PasteInterceptor(
        { ...adapter, getInputElement: () => resolved },
        callbacks,
      );
      interceptor.start();

      composer.dispatchEvent(pasteEvent(LONG_ENOUGH));

      // The site rebuilds while detection runs and the adapter now matches
      // something else entirely.
      resolved = decoy;
      interceptor.insertIntoComposer('Redacted [PERSON_1] text.');

      expect(composer.value).toBe('Redacted [PERSON_1] text.');
      expect(decoy.textContent).toBe('');

      interceptor.stop();
    });
  });
});
