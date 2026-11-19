/** @jest-environment jsdom */

// An empty export makes this a module, so the helpers below cannot collide with
// the same-named helpers in the options entry test, which TypeScript sees as one
// global scope otherwise.
export {};

/**
 * The popup entry is a mount shim: it resolves `#app`, throws when the page
 * markup is wrong, and hands the component to Svelte once. The Svelte, CSS and
 * component stubs live in jest.config.js, so requiring the module exercises
 * the real bootstrap path without a browser.
 */
function loadPopupEntry(): void {
  jest.isolateModules(() => {
    require('../../src/popup/popup');
  });
}

function mountTarget(): HTMLDivElement {
  const target = document.createElement('div');
  target.id = 'app';
  document.body.append(target);
  return target;
}

beforeEach(() => {
  document.body.replaceChildren();
});

describe('popup entry point', () => {
  test('throws when the #app mount target is missing', () => {
    expect(loadPopupEntry).toThrow('Popup mount target #app not found');
  });

  test('mounts the popup component into #app', () => {
    const target = mountTarget();
    const other = document.createElement('div');
    document.body.append(other);

    loadPopupEntry();

    expect(target.querySelector('[data-stub="svelte-mount"]')).not.toBeNull();
    expect(other.querySelector('[data-stub="svelte-mount"]')).toBeNull();
    expect(document.querySelectorAll('[data-stub="svelte-mount"]')).toHaveLength(1);
  });
});
