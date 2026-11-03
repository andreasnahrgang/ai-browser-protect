/** @jest-environment jsdom */

import { dialogKeydownHandler } from '../../../../src/content/ui/shared/dialog-focus';

describe('dialogKeydownHandler', () => {
  let host: HTMLDivElement;
  let shadow: ShadowRoot;
  const onEscape = jest.fn();
  const registered: Array<(event: KeyboardEvent) => void> = [];

  beforeEach(() => {
    document.body.innerHTML = '';
    onEscape.mockReset();
    host = document.createElement('div');
    document.body.appendChild(host);
    shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML =
      '<button id="first">first</button><button id="disabled" disabled>disabled</button><button id="last">last</button>';
  });

  afterEach(() => {
    for (const handler of registered.splice(0)) {
      document.removeEventListener('keydown', handler, true);
    }
  });

  function listen(root: ShadowRoot): void {
    const handler = dialogKeydownHandler(root, onEscape);
    registered.push(handler);
    document.addEventListener('keydown', handler, true);
  }

  function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      composed: true,
      cancelable: true,
      ...init,
    });
    document.dispatchEvent(event);
    return event;
  }

  function first(): HTMLButtonElement {
    return shadow.getElementById('first') as HTMLButtonElement;
  }

  function last(): HTMLButtonElement {
    return shadow.getElementById('last') as HTMLButtonElement;
  }

  test('Escape is consumed before the page sees it and reported once', () => {
    const pageHandler = jest.fn();
    listen(shadow);
    document.addEventListener('keydown', pageHandler);

    const event = press('Escape');

    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(pageHandler).not.toHaveBeenCalled();
  });

  test('Tab wraps forward and backward and skips disabled controls', () => {
    listen(shadow);

    last().focus();
    press('Tab');
    expect(shadow.activeElement).toBe(first());

    press('Tab', { shiftKey: true });
    expect(shadow.activeElement).toBe(last());

    first().focus();
    press('Tab');
    expect(shadow.activeElement).toBe(last());
  });

  test('focus outside the dialog enters at the first control', () => {
    listen(shadow);
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();

    press('Tab');
    expect(shadow.activeElement).toBe(first());
  });

  test('a dialog with nothing focusable leaves Tab to the browser', () => {
    listen(document.createElement('div').attachShadow({ mode: 'open' }));

    const event = press('Tab');

    expect(event.defaultPrevented).toBe(false);
    expect(onEscape).not.toHaveBeenCalled();
  });
});
