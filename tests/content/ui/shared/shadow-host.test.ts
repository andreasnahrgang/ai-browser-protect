/** @jest-environment jsdom */

import { createShadowHost } from '../../../../src/content/ui/shared/shadow-host';

describe('createShadowHost', () => {
  test('creates a detached host div with the requested id and class', () => {
    const { host } = createShadowHost({
      id: 'pg-overlay',
      className: 'pg-surface dark',
      styles: ':host { color: red; }',
    });

    expect(host.tagName).toBe('DIV');
    expect(host.id).toBe('pg-overlay');
    expect(host.className).toBe('pg-surface dark');
    expect(host.isConnected).toBe(false);
  });

  test('leaves the id and class unset when they are omitted', () => {
    const { host } = createShadowHost({ styles: '' });

    expect(host.hasAttribute('id')).toBe(false);
    expect(host.hasAttribute('class')).toBe(false);
  });

  test('attaches a closed shadow root that page scripts cannot reach', () => {
    const { host, shadow } = createShadowHost({ styles: '' });

    expect(host.shadowRoot).toBeNull();
    expect(shadow.host).toBe(host);
    expect(shadow.mode).toBe('closed');
  });

  test('inlines the stylesheet as the first child of the root', () => {
    const styles = ':host { --pg-accent: #59f; }';

    const { shadow, style } = createShadowHost({ styles });

    expect(shadow.firstChild).toBe(style);
    expect(style.tagName).toBe('STYLE');
    expect(style.textContent).toBe(styles);
    expect(shadow.childNodes).toHaveLength(1);
  });

  test('gives each surface its own host and root', () => {
    const first = createShadowHost({ id: 'one', styles: '' });
    const second = createShadowHost({ id: 'two', styles: '' });

    expect(first.host).not.toBe(second.host);
    expect(first.shadow).not.toBe(second.shadow);
  });
});
