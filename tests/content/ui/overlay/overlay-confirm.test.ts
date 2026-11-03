/** @jest-environment jsdom */

import type { PiiSpan } from '../../../../src/shared/protocol/message-types';

const { ReviewOverlayHost } =
  require('../../../../src/content/ui/overlay/review-overlay-host') as typeof import('../../../../src/content/ui/overlay/review-overlay-host');

describe('ReviewOverlayHost confirmation', () => {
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

  function create(cb: ReturnType<typeof callbacks>) {
    const overlay = new ReviewOverlayHost({
      originalText: 'Ada secret',
      spans,
      callbacks: cb,
      thresholdResolver: () => 0.5,
      previewResolverFactory: () => () => '[PERSON_1]',
    });
    overlay.show();
    return overlay;
  }

  test('confirm hands the approved spans to the callback and takes the overlay down', () => {
    const cb = callbacks();
    const overlay = create(cb);

    const model = (overlay as unknown as { model: { confirm: () => Promise<PiiSpan[]> } }).model;
    void model.confirm();

    expect(cb.onConfirm).toHaveBeenCalledTimes(1);
    expect(cb.onConfirm).toHaveBeenCalledWith([spans[0]]);
    expect(overlay.isMounted()).toBe(false);
    expect(document.getElementById('pg-review-overlay-host')).toBeNull();
  });

  test('Enter confirms the review', () => {
    const cb = callbacks();
    const overlay = create(cb);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(cb.onConfirm).toHaveBeenCalledTimes(1);
    expect(cb.onConfirm).toHaveBeenCalledWith([spans[0]]);
    expect(cb.onCancel).not.toHaveBeenCalled();
    expect(overlay.isMounted()).toBe(false);
  });

  test('Shift+Enter leaves the review open', () => {
    const cb = callbacks();
    const overlay = create(cb);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }));

    expect(cb.onConfirm).not.toHaveBeenCalled();
    expect(overlay.isMounted()).toBe(true);
  });
});
