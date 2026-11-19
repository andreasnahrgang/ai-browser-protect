/** @jest-environment jsdom */

// See the popup entry test: this file needs module scope so its helpers do not
// collide with the same-named helpers there.
export {};

/**
 * The options entry mirrors the popup mount shim: resolve `#app`, fail loudly
 * when it is absent, otherwise mount the page once. See the popup entry test
 * for why this is exercised through the Jest loader stubs.
 */
function loadOptionsEntry(): void {
  jest.isolateModules(() => {
    require('../../src/options/options');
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

describe('options entry point', () => {
  test('throws when the #app mount target is missing', () => {
    expect(loadOptionsEntry).toThrow('Options mount target #app not found');
  });

  test('mounts the options component into #app', () => {
    const target = mountTarget();
    const other = document.createElement('div');
    document.body.append(other);

    loadOptionsEntry();

    expect(target.querySelector('[data-stub="svelte-mount"]')).not.toBeNull();
    expect(other.querySelector('[data-stub="svelte-mount"]')).toBeNull();
    expect(document.querySelectorAll('[data-stub="svelte-mount"]')).toHaveLength(1);
  });
});
