/**
 * Detection ids are caller-local, so the background must bind each id to the
 * context that minted it before honoring a cancellation.
 */

import {
  forgetDetectionOwner,
  isDetectionOwner,
  rememberDetectionOwner,
} from '../../src/background/detection-ownership';
import { senderDetectionScope } from '../../src/shared/detection/detection-owner-scope';

const EXTENSION_ID = 'test-extension-id';

function tabSender(tabId: number, frameId = 0): chrome.runtime.MessageSender {
  return {
    id: EXTENSION_ID,
    tab: { id: tabId, url: 'https://chatgpt.com/c/1' },
    url: 'https://chatgpt.com/c/1',
    frameId,
  } as chrome.runtime.MessageSender;
}

function extensionPage(path: string): chrome.runtime.MessageSender {
  return {
    id: EXTENSION_ID,
    url: `chrome-extension://${EXTENSION_ID}/${path}`,
  } as chrome.runtime.MessageSender;
}

const POPUP_PAGE = extensionPage('popup.html');
const OPTIONS_PAGE = extensionPage('options/options.html');

afterEach(() => {
  forgetDetectionOwner('req-1', tabSender(7));
  forgetDetectionOwner('req-1', POPUP_PAGE);
  forgetDetectionOwner('req-1', OPTIONS_PAGE);
});

describe('detection ownership', () => {
  test('scopes tab senders by tab and frame, and extension pages by document', () => {
    expect(senderDetectionScope(tabSender(7))).toBe('tab:7:0');
    expect(senderDetectionScope(tabSender(7, 2))).toBe('tab:7:2');
    expect(senderDetectionScope(POPUP_PAGE)).toBe(
      `extension-page:chrome-extension://${EXTENSION_ID}/popup.html`,
    );
    expect(senderDetectionScope(OPTIONS_PAGE)).toBe(
      `extension-page:chrome-extension://${EXTENSION_ID}/options/options.html`,
    );
  });

  test('only the registering context owns the request id', () => {
    rememberDetectionOwner('req-1', tabSender(7));

    expect(isDetectionOwner('req-1', tabSender(7))).toBe(true);
    expect(isDetectionOwner('req-1', tabSender(7, 1))).toBe(false);
    expect(isDetectionOwner('req-1', tabSender(8))).toBe(false);
    expect(isDetectionOwner('req-1', POPUP_PAGE)).toBe(false);
  });

  test('a registration is not overwritten by another context using the same id', () => {
    rememberDetectionOwner('req-1', POPUP_PAGE);
    rememberDetectionOwner('req-1', OPTIONS_PAGE);

    expect(isDetectionOwner('req-1', POPUP_PAGE)).toBe(true);
    expect(isDetectionOwner('req-1', OPTIONS_PAGE)).toBe(true);
    expect(isDetectionOwner('req-1', tabSender(7))).toBe(false);
  });

  test('unknown request ids have no owner', () => {
    expect(isDetectionOwner('never-registered', tabSender(7))).toBe(false);
  });

  test('forgetting the owner releases the id', () => {
    rememberDetectionOwner('req-1', tabSender(7));
    forgetDetectionOwner('req-1', tabSender(7));

    expect(isDetectionOwner('req-1', tabSender(7))).toBe(false);
  });
});
