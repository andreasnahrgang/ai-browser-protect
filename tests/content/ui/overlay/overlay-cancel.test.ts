/** @jest-environment jsdom */

import type { PiiSpan } from '../../../../src/shared/protocol/message-types';

const { ReviewOverlayHost } =
  require('../../../../src/content/ui/overlay/review-overlay-host') as typeof import('../../../../src/content/ui/overlay/review-overlay-host');

describe('ReviewOverlayHost cancellation', () => {
  const originalAttachShadow = HTMLElement.prototype.attachShadow;

  beforeEach(() => {
    document.body.innerHTML = '';
    jest.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function attachOpenShadow(
      this: HTMLElement,
      init: ShadowRootInit,
    ): ShadowRoot {
      return originalAttachShadow.call(this, { ...init, mode: 'open' });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function callbacks() {
    return {
      onConfirm: jest.fn(),
      onPasteOriginal: jest.fn(),
      onCancel: jest.fn(),
      onFeedback: jest.fn(),
      onAddToAllowlist: jest.fn(),
      onEditDetails: jest.fn(),
    };
  }

  const spans: PiiSpan[] = [
    { start: 0, end: 3, entity_type: 'PERSON', score: 0.99, text: 'Ada', source: 'manual' },
  ];

  test('routes Escape through cancel rather than immediate paste-original', () => {
    const cb = callbacks();
    const overlay = new ReviewOverlayHost({
      originalText: 'Ada secret',
      spans,
      callbacks: cb,
      thresholdResolver: () => 0.5,
      previewResolverFactory: () => () => '[PERSON_1]',
    });
    overlay.show();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(cb.onCancel).toHaveBeenCalledTimes(1);
    expect(cb.onPasteOriginal).not.toHaveBeenCalled();
    expect(document.getElementById('pg-review-overlay-host')).toBeNull();
  });

  test('routes a model.cancel() (close button / programmatic) through onCancel', () => {
    // Note: the X close button is rendered inside the Svelte ReviewOverlay
    // component; in this Jest environment the component is stubbed (see
    // tests/mocks/svelte-component-stub.ts). We exercise the same code
    // path the click handler uses — model.cancel() — to verify the
    // wrapper tears down and forwards onCancel exactly once.
    const cb = callbacks();
    const overlay = new ReviewOverlayHost({
      originalText: 'Ada secret',
      spans,
      callbacks: cb,
      thresholdResolver: () => 0.5,
      previewResolverFactory: () => () => '[PERSON_1]',
    });
    overlay.show();

    const model = (overlay as unknown as { model: { cancel: () => Promise<void> } }).model;
    void model.cancel();

    expect(cb.onCancel).toHaveBeenCalledTimes(1);
    expect(cb.onPasteOriginal).not.toHaveBeenCalled();
    expect(document.getElementById('pg-review-overlay-host')).toBeNull();
  });

  test('reports mount state and disposes idempotently', () => {
    const cb = callbacks();
    const overlay = new ReviewOverlayHost({
      originalText: 'Ada secret',
      spans,
      callbacks: cb,
      thresholdResolver: () => 0.5,
      previewResolverFactory: () => () => '[PERSON_1]',
    });

    expect(overlay.isMounted()).toBe(false);
    overlay.show();
    expect(overlay.isMounted()).toBe(true);
    overlay.dispose();
    overlay.dispose();
    expect(overlay.isMounted()).toBe(false);
    expect(cb.onCancel).not.toHaveBeenCalled();
  });
});
