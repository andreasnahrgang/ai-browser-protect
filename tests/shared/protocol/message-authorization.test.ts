/**
 * Caller-authorization matrix for runtime message handlers.
 *
 * Every listener shares one runtime channel with the popup, the options page,
 * offscreen documents, and content scripts injected into arbitrary pages.
 * These tests pin down who may send each request to each handler, and — the
 * part that used to be missing — that a content-script sender cannot reach
 * state-changing handlers just because it can form a valid payload.
 */

import {
  BACKGROUND_REQUEST_TYPES,
  MESSAGE_DISCRIMINANTS,
  type BackgroundRequestType,
  type Message,
} from '../../../src/shared/protocol/message-types';
import {
  BACKGROUND_BROADCAST_TYPES,
  BACKGROUND_CALLER_POLICY,
  HANDLED_MESSAGE_TYPES,
  HANDLER_CALLER_POLICY,
  classifyBackgroundCaller,
  createOffscreenCallerGate,
  denyHandlerCaller,
  handlerAnswersMessage,
  isHandlerCallerAllowed,
  type BackgroundCallerKind,
  type CallerPolicy,
  type MessageHandler,
} from '../../../src/shared/protocol/message-authorization';

const EXTENSION_ID = 'test-extension-id';

function extensionPageSender(): chrome.runtime.MessageSender {
  return {
    id: EXTENSION_ID,
    url: 'chrome-extension://test/popup/popup.html',
  } as chrome.runtime.MessageSender;
}

function contentScriptSender(): chrome.runtime.MessageSender {
  return {
    id: EXTENSION_ID,
    tab: { id: 7, url: 'https://chatgpt.com/c/1' },
    url: 'https://chatgpt.com/c/1',
    frameId: 0,
  } as chrome.runtime.MessageSender;
}

// Tab-hosted extension pages (the options page) do have `sender.tab`, so only
// the URL/origin can distinguish them from a content script.
function optionsPageSender(): chrome.runtime.MessageSender {
  const url = 'chrome-extension://test/options/options.html';
  return {
    id: EXTENSION_ID,
    tab: { id: 3, url },
    url,
    origin: 'chrome-extension://test',
    frameId: 0,
  } as chrome.runtime.MessageSender;
}

function backgroundSender(): chrome.runtime.MessageSender {
  return {
    id: EXTENSION_ID,
    url: 'chrome-extension://test/background/service-worker.js',
  } as chrome.runtime.MessageSender;
}

function offscreenDocumentSender(): chrome.runtime.MessageSender {
  return {
    id: EXTENSION_ID,
    url: 'chrome-extension://test/offscreen/offscreen.html',
  } as chrome.runtime.MessageSender;
}

const SENDERS: Record<BackgroundCallerKind, () => chrome.runtime.MessageSender> = {
  background: backgroundSender,
  'offscreen-document': offscreenDocumentSender,
  'extension-page': extensionPageSender,
  'content-script': contentScriptSender,
};

const CALLER_KINDS: readonly BackgroundCallerKind[] = [
  'background',
  'offscreen-document',
  'extension-page',
  'content-script',
];

beforeEach(() => {
  (chrome.runtime as unknown as { id: string }).id = EXTENSION_ID;
});

describe('classifyBackgroundCaller', () => {
  test('the service worker is its own caller class', () => {
    expect(classifyBackgroundCaller(backgroundSender())).toBe('background');
  });

  test('offscreen documents are their own caller class', () => {
    expect(classifyBackgroundCaller(offscreenDocumentSender())).toBe('offscreen-document');
    expect(
      classifyBackgroundCaller({
        id: EXTENSION_ID,
        url: 'chrome-extension://test/system-check/system-check-offscreen.html',
      } as chrome.runtime.MessageSender),
    ).toBe('offscreen-document');
  });

  test('an extension-page sender has no tab', () => {
    expect(classifyBackgroundCaller(extensionPageSender())).toBe('extension-page');
  });

  test('a tab-hosted page at the worker path is not the service worker', () => {
    // `sender.url` alone would grant the privileged background class to any
    // extension page that loads the worker path in a tab.
    const url = 'chrome-extension://test/background/service-worker.js';
    expect(
      classifyBackgroundCaller({
        id: EXTENSION_ID,
        tab: { id: 4, url },
        url,
        frameId: 0,
      } as chrome.runtime.MessageSender),
    ).toBe('extension-page');
  });

  test('a tab-hosted page at an offscreen path is not an offscreen document', () => {
    const url = 'chrome-extension://test/offscreen/offscreen.html';
    expect(
      classifyBackgroundCaller({
        id: EXTENSION_ID,
        tab: { id: 5, url },
        url,
        frameId: 0,
      } as chrome.runtime.MessageSender),
    ).toBe('extension-page');
  });

  test('a content-script sender is identified by its tab', () => {
    expect(classifyBackgroundCaller(contentScriptSender())).toBe('content-script');
  });

  test('a tab-hosted extension page is an extension page, not a content script', () => {
    expect(classifyBackgroundCaller(optionsPageSender())).toBe('extension-page');
  });

  test('an extension-hosted frame inside a web page is still an extension page', () => {
    // `sender.tab` names the top-level tab, not where the message came from.
    // The extension URL is the authoritative signal.
    expect(
      classifyBackgroundCaller({
        id: EXTENSION_ID,
        tab: { id: 9, url: 'https://chatgpt.com/c/1' },
        url: 'chrome-extension://test/content/frame.html',
        frameId: 2,
      } as chrome.runtime.MessageSender),
    ).toBe('extension-page');
  });

  test('a sender identified only by its extension origin is an extension page', () => {
    expect(
      classifyBackgroundCaller({
        id: EXTENSION_ID,
        origin: 'chrome-extension://test',
      } as chrome.runtime.MessageSender),
    ).toBe('extension-page');
  });

  test('rejects senders that do not carry our extension id', () => {
    expect(
      classifyBackgroundCaller({ id: 'other-extension' } as chrome.runtime.MessageSender),
    ).toBe(null);
    expect(classifyBackgroundCaller({ tab: { id: 7 } } as chrome.runtime.MessageSender)).toBe(null);
  });

  test('rejects a sender that names neither an extension URL nor a tab', () => {
    // Failing closed keeps an unknown context from inheriting the privileged
    // extension-page class just by omitting both identifying fields.
    expect(classifyBackgroundCaller({ id: EXTENSION_ID } as chrome.runtime.MessageSender)).toBe(
      null,
    );
  });

  test('rejects every sender while the runtime id is unavailable', () => {
    (chrome.runtime as unknown as { id?: string }).id = undefined;
    expect(classifyBackgroundCaller(extensionPageSender())).toBe(null);
    expect(classifyBackgroundCaller(contentScriptSender())).toBe(null);
  });
});

describe('denyHandlerCaller', () => {
  test('denies a caller outside the handler policy', () => {
    expect(
      denyHandlerCaller(
        'detection-offscreen',
        'UPDATE_COMPANY_RULES',
        contentScriptSender(),
        () => undefined,
      ),
    ).toEqual({ ok: false, error: 'Unauthorized sender' });
  });

  test('accepts a caller inside the handler policy', () => {
    const warn = jest.fn();
    expect(
      denyHandlerCaller('detection-offscreen', 'UPDATE_COMPANY_RULES', backgroundSender(), warn),
    ).toBeNull();
    expect(
      denyHandlerCaller(
        'system-check-offscreen',
        'COLLECT_SYSTEM_SIGNALS',
        backgroundSender(),
        warn,
      ),
    ).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  test('denies an extension page reaching an offscreen handler', () => {
    expect(
      denyHandlerCaller(
        'detection-offscreen',
        'DETECT_PII',
        extensionPageSender(),
        () => undefined,
      ),
    ).toEqual({ ok: false, error: 'Unauthorized sender' });
  });

  test('denies a message type the handler does not own', () => {
    expect(
      denyHandlerCaller(
        'system-check-offscreen',
        'DETECT_PII',
        extensionPageSender(),
        () => undefined,
      ),
    ).toEqual({ ok: false, error: 'Unauthorized sender' });
  });

  test('logs one rejection with sender context and returns the uniform denial', () => {
    const warn = jest.fn();

    expect(
      denyHandlerCaller('content-script', 'GET_PAGE_PROTECTION_STATE', contentScriptSender(), warn),
    ).toEqual({ ok: false, error: 'Unauthorized sender' });
    expect(warn).toHaveBeenCalledWith('Rejected message from unauthorized caller', {
      type: 'GET_PAGE_PROTECTION_STATE',
      senderId: EXTENSION_ID,
      tabId: 7,
    });
  });

  test('does not log an admitted caller', () => {
    const warn = jest.fn();

    expect(
      denyHandlerCaller('content-script', 'GET_PAGE_PROTECTION_STATE', extensionPageSender(), warn),
    ).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('handlerAnswersMessage', () => {
  test('answers only the types in the handler slice', () => {
    expect(handlerAnswersMessage('detection-offscreen', 'DETECT_PII')).toBe(true);
    expect(handlerAnswersMessage('detection-offscreen', 'COLLECT_SYSTEM_SIGNALS')).toBe(false);
    expect(handlerAnswersMessage('system-check-offscreen', 'COLLECT_SYSTEM_SIGNALS')).toBe(true);
    expect(handlerAnswersMessage('system-check-offscreen', 'DETECT_PII')).toBe(false);
  });
});

describe('createOffscreenCallerGate', () => {
  test('admits the background and logs nothing', () => {
    const warn = jest.fn();
    const gate = createOffscreenCallerGate('detection-offscreen', warn);

    expect(gate('DETECT_PII', backgroundSender())).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  test('returns the uniform denial and logs the rejection', () => {
    const warn = jest.fn();
    const gate = createOffscreenCallerGate('detection-offscreen', warn);

    expect(gate('DETECT_PII', contentScriptSender())).toEqual({
      ok: false,
      error: 'Unauthorized sender',
    });
    expect(warn).toHaveBeenCalledWith('Rejected offscreen message from untrusted sender', {
      type: 'DETECT_PII',
      senderId: EXTENSION_ID,
      tabId: 7,
    });
  });
});

describe('BACKGROUND_CALLER_POLICY', () => {
  test('declares a policy for every background-handled message and nothing else', () => {
    expect(Object.keys(BACKGROUND_CALLER_POLICY).sort()).toEqual(
      [...BACKGROUND_REQUEST_TYPES, ...BACKGROUND_BROADCAST_TYPES].sort(),
    );
  });

  test('only uses known caller kinds', () => {
    for (const accepted of Object.values(BACKGROUND_CALLER_POLICY)) {
      for (const kind of accepted) expect(CALLER_KINDS).toContain(kind);
    }
  });
});

describe('background caller policy matrix', () => {
  const denialFor = (type: BackgroundRequestType, sender: chrome.runtime.MessageSender) =>
    denyHandlerCaller('background', type, sender, () => undefined);

  const cases = BACKGROUND_REQUEST_TYPES.flatMap((type) =>
    CALLER_KINDS.map((caller) => ({
      type,
      caller,
      accepted: (BACKGROUND_CALLER_POLICY[type] as readonly BackgroundCallerKind[]).includes(
        caller,
      ),
    })),
  );

  test.each(cases)('$type from $caller → accepted=$accepted', ({ type, caller, accepted }) => {
    const denial = denialFor(type, SENDERS[caller]());
    if (accepted) {
      expect(denial).toBeNull();
    } else {
      expect(denial).toEqual({ ok: false, error: 'Unauthorized sender' });
    }
  });

  test('state-changing requests are extension-page only', () => {
    for (const type of [
      'SET_LOCAL_AI_DETECTION',
      'WARM_UP_LOCAL_AI',
      'RE_RUN_SYSTEM_CHECK',
      'APPLY_CRITICAL_RECOMMENDATION',
    ] as const) {
      expect(denialFor(type, contentScriptSender())).not.toBeNull();
      expect(denialFor(type, extensionPageSender())).toBeNull();
    }
  });

  test('the options page can still send state-changing requests', () => {
    // The options page is tab-hosted, so the old `sender.tab` heuristic locked
    // the extension's own settings UI out of its own handlers.
    for (const type of [
      'SET_LOCAL_AI_DETECTION',
      'WARM_UP_LOCAL_AI',
      'RE_RUN_SYSTEM_CHECK',
      'APPLY_CRITICAL_RECOMMENDATION',
    ] as const) {
      expect(denialFor(type, optionsPageSender())).toBeNull();
    }
  });

  test('offscreen documents do not inherit extension-page authority', () => {
    // The offscreen document shares the extension origin, but it is an
    // internal backend: it must not toggle Local AI or run state changes.
    for (const type of [
      'SET_LOCAL_AI_DETECTION',
      'WARM_UP_LOCAL_AI',
      'RE_RUN_SYSTEM_CHECK',
      'APPLY_CRITICAL_RECOMMENDATION',
    ] as const) {
      expect(denialFor(type, offscreenDocumentSender())).not.toBeNull();
      expect(denialFor(type, extensionPageSender())).toBeNull();
    }
  });

  test('content-script-only requests are rejected for extension pages', () => {
    for (const type of [
      'SUPPORTED_PAGE_ACTIVITY',
      'UPDATE_CONTENT_SETTINGS',
      'DISMISS_CRITICAL_LOCAL_AI_MODAL',
      'CANCEL_DETECTION',
      'OPEN_OPTIONS_PAGE',
    ] as const) {
      expect(denialFor(type, extensionPageSender())).not.toBeNull();
      expect(denialFor(type, contentScriptSender())).toBeNull();
    }
  });

  test('a foreign sender is rejected for every request type', () => {
    const foreign = { id: 'other-extension', tab: { id: 3 } } as chrome.runtime.MessageSender;
    for (const type of BACKGROUND_REQUEST_TYPES) {
      expect(denialFor(type, foreign)).not.toBeNull();
    }
  });

  test('denials do not reveal why a message was rejected', () => {
    const foreign = denialFor('DETECT_PII', {
      id: 'other-extension',
    } as chrome.runtime.MessageSender);
    const wrongCaller = denialFor('RE_RUN_SYSTEM_CHECK', contentScriptSender());
    expect(foreign).toEqual(wrongCaller);
  });
});

describe('HANDLER_CALLER_POLICY', () => {
  const HANDLERS = Object.keys(HANDLER_CALLER_POLICY) as MessageHandler[];
  const OFFSCREEN_HANDLERS = ['detection-offscreen', 'system-check-offscreen'] as const;

  test('only names known message types and caller kinds', () => {
    for (const handler of HANDLERS) {
      const policy: CallerPolicy = HANDLER_CALLER_POLICY[handler];
      for (const [type, accepted] of Object.entries(policy)) {
        expect(MESSAGE_DISCRIMINANTS).toContain(type);
        for (const kind of accepted) expect(CALLER_KINDS).toContain(kind);
      }
    }
  });

  test('the background handler reuses the exhaustive background policy', () => {
    expect(HANDLER_CALLER_POLICY.background).toBe(BACKGROUND_CALLER_POLICY);
  });

  test('every handler policy covers exactly the types its listener handles', () => {
    for (const handler of HANDLERS) {
      expect(Object.keys(HANDLER_CALLER_POLICY[handler]).sort()).toEqual(
        [...HANDLED_MESSAGE_TYPES[handler]].sort(),
      );
    }
  });

  test('offscreen documents take work only from the background', () => {
    // A popup or options page shares the runtime channel with the background,
    // so accepting extension pages here would handle each forwarded request
    // twice.
    for (const handler of OFFSCREEN_HANDLERS) {
      const policy: CallerPolicy = HANDLER_CALLER_POLICY[handler];
      for (const type of Object.keys(policy) as Message['type'][]) {
        expect(isHandlerCallerAllowed(handler, type, backgroundSender())).toBe(true);
        expect(isHandlerCallerAllowed(handler, type, offscreenDocumentSender())).toBe(false);
        expect(isHandlerCallerAllowed(handler, type, extensionPageSender())).toBe(false);
        expect(isHandlerCallerAllowed(handler, type, contentScriptSender())).toBe(false);
      }
    }
  });

  test('the popup accepts the NER status broadcast from the detection document only', () => {
    // The detection document is what produces NER status, so the popup must
    // accept its broadcast even though every other pushed state stays
    // extension-page-only. An extension page is not a status producer, so it
    // cannot seed the popup's pill either.
    expect(isHandlerCallerAllowed('popup', 'NER_STATUS_CHANGED', offscreenDocumentSender())).toBe(
      true,
    );
    expect(isHandlerCallerAllowed('popup', 'NER_STATUS_CHANGED', extensionPageSender())).toBe(
      false,
    );
    expect(isHandlerCallerAllowed('popup', 'NER_STATUS_CHANGED', optionsPageSender())).toBe(false);
    expect(isHandlerCallerAllowed('popup', 'NER_STATUS_CHANGED', contentScriptSender())).toBe(
      false,
    );
  });

  test('the content script accepts pushed state from extension pages only', () => {
    expect(
      isHandlerCallerAllowed('content-script', 'GET_PAGE_PROTECTION_STATE', optionsPageSender()),
    ).toBe(true);
    expect(
      isHandlerCallerAllowed('content-script', 'GET_PAGE_PROTECTION_STATE', contentScriptSender()),
    ).toBe(false);
  });

  test('a handler denies message types it does not own', () => {
    expect(
      isHandlerCallerAllowed(
        'detection-offscreen',
        'COLLECT_SYSTEM_SIGNALS',
        extensionPageSender(),
      ),
    ).toBe(false);
    expect(
      isHandlerCallerAllowed('system-check-offscreen', 'DETECT_PII', extensionPageSender()),
    ).toBe(false);
    expect(isHandlerCallerAllowed('popup', 'SET_LOCAL_AI_DETECTION', extensionPageSender())).toBe(
      false,
    );
  });

  test('a foreign sender is denied by every handler', () => {
    const foreign = { id: 'other-extension', tab: { id: 3 } } as chrome.runtime.MessageSender;
    for (const handler of HANDLERS) {
      const policy: CallerPolicy = HANDLER_CALLER_POLICY[handler];
      for (const type of Object.keys(policy) as Message['type'][]) {
        expect(isHandlerCallerAllowed(handler, type, foreign)).toBe(false);
      }
    }
  });
});
