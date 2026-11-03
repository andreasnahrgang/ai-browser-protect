/** @jest-environment jsdom */

import { CLIPBOARD_INTERCEPT_SOURCE } from '../../../src/shared/protocol/clipboard-intercept';

// The page-world clipboard patch runs as a boot-time IIFE. Every test resets
// the module registry, installs a fake clipboard on the jsdom navigator, and
// re-imports the script so the patch captures that fake's pristine methods.

type WriteText = (text: string | unknown) => Promise<void>;

class ClipboardFixture {
  readonly originalWriteText = jest.fn<Promise<void>, [string]>(() => Promise.resolve());
  readonly originalWrite = jest.fn<Promise<void>, [ClipboardItem[]]>(() => Promise.resolve());

  writeText(text: string): Promise<void> {
    return this.originalWriteText(text);
  }

  write(items: ClipboardItem[]): Promise<void> {
    return this.originalWrite(items);
  }
}

/**
 * A fresh subclass per call keeps each patch on its own prototype: the script
 * patches `Object.getPrototypeOf(clipboard)`, so sharing one class would let
 * one test's wrapper forward into the next test's clipboard.
 */
function makeClipboard(): ClipboardFixture {
  return new (class extends ClipboardFixture {})();
}

const PAGE_SCRIPT = '../../../src/content/interception/clipboard-interceptor-page';

interface Installed {
  postMessage: jest.Mock;
}

function defineWindowPostMessage(): jest.Mock {
  const postMessage = jest.fn();
  Object.defineProperty(window, 'postMessage', {
    value: postMessage,
    configurable: true,
    writable: true,
  });
  return postMessage;
}

async function installPatch(clipboard: unknown): Promise<Installed> {
  Object.defineProperty(navigator, 'clipboard', {
    value: clipboard,
    configurable: true,
  });
  const postMessage = defineWindowPostMessage();
  jest.resetModules();
  require(PAGE_SCRIPT);
  return { postMessage };
}

function clipboardItem(text: string | null, types: string[] = ['text/plain']): ClipboardItem {
  return {
    types,
    getType: jest.fn().mockResolvedValue(
      text === null
        ? null
        : {
            text: () => Promise.resolve(text),
          },
    ),
  } as unknown as ClipboardItem;
}

describe('clipboard interceptor page patch', () => {
  beforeEach(() => {
    jest.spyOn(console, 'debug').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('forwards the write once and posts exactly one intercepted message', async () => {
    const clipboard = makeClipboard();
    const { postMessage } = await installPatch(clipboard);

    await clipboard.writeText('hello');

    expect(clipboard.originalWriteText).toHaveBeenCalledTimes(1);
    expect(clipboard.originalWriteText).toHaveBeenCalledWith('hello');
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith(
      {
        source: CLIPBOARD_INTERCEPT_SOURCE,
        kind: 'WRITE_INTERCEPTED',
        text: 'hello',
        requestId: expect.stringMatching(/^pg-\d+-\d+$/),
      },
      '*',
    );
  });

  test('gives each intercepted write its own request id', async () => {
    const clipboard = makeClipboard();
    const { postMessage } = await installPatch(clipboard);

    await clipboard.writeText('first');
    await clipboard.writeText('second');

    const ids = postMessage.mock.calls.map(([message]) => message.requestId);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  test('never notifies for empty or non-string writes', async () => {
    const clipboard = makeClipboard();
    const { postMessage } = await installPatch(clipboard);

    await clipboard.writeText('');
    await (clipboard.writeText as WriteText)(null);
    await (clipboard.writeText as WriteText)(undefined);

    expect(clipboard.originalWriteText).toHaveBeenCalledTimes(3);
    expect(postMessage).not.toHaveBeenCalled();
  });

  test('still resolves the clipboard write when postMessage throws', async () => {
    const clipboard = makeClipboard();
    const { postMessage } = await installPatch(clipboard);
    postMessage.mockImplementation(() => {
      throw new Error('postMessage blocked');
    });

    await expect(clipboard.writeText('hello')).resolves.toBeUndefined();

    expect(clipboard.originalWriteText).toHaveBeenCalledWith('hello');
    expect(postMessage).toHaveBeenCalledTimes(1);
  });

  test('patches the clipboard prototype as well as the instance', async () => {
    const clipboard = makeClipboard();
    const { postMessage } = await installPatch(clipboard);

    const prototype = Object.getPrototypeOf(clipboard) as ClipboardFixture;
    await prototype.writeText('via-prototype');

    expect(clipboard.originalWriteText).toHaveBeenCalledWith('via-prototype');
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'via-prototype' }),
      '*',
    );
  });

  test('extracts text/plain from ClipboardItem writes and notifies once', async () => {
    const clipboard = makeClipboard();
    const { postMessage } = await installPatch(clipboard);
    const item = clipboardItem('rich text');

    await clipboard.write([item]);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(clipboard.originalWrite).toHaveBeenCalledTimes(1);
    expect(clipboard.originalWrite).toHaveBeenCalledWith([item]);
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ text: 'rich text' }), '*');
  });

  test('ignores ClipboardItem writes without a text/plain payload', async () => {
    const clipboard = makeClipboard();
    const { postMessage } = await installPatch(clipboard);
    const htmlOnly = clipboardItem(null, ['text/html']);
    const malformed = { types: ['text/plain'] } as unknown as ClipboardItem;

    await clipboard.write([htmlOnly, malformed]);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(clipboard.originalWrite).toHaveBeenCalledTimes(1);
    expect(postMessage).not.toHaveBeenCalled();
  });

  test('does nothing when the clipboard API is absent', async () => {
    const { postMessage } = await installPatch(undefined);

    expect(() => require(PAGE_SCRIPT)).not.toThrow();
    expect(postMessage).not.toHaveBeenCalled();
  });

  test('does nothing when writeText is not a function', async () => {
    const { postMessage } = await installPatch({ writeText: 'nope' });

    expect(postMessage).not.toHaveBeenCalled();
  });
});
