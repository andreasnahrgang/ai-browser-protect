import { get } from 'svelte/store';
import type { PiiSpan } from '../../../../src/shared/protocol/message-types';
import {
  OverlayModel,
  type ThresholdResolver,
} from '../../../../src/content/ui/overlay/overlay-model';
import {
  truncate,
  type PreviewResolverFactory,
} from '../../../../src/content/ui/overlay/overlay-render';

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

/** Placeholder numbering for tests that do not care how the caller builds it. */
function placeholderPreviewFactory(): PreviewResolverFactory {
  return () => {
    const counters: Record<string, number> = {};
    const seen = new Map<string, string>();
    return (span) => {
      const cached = seen.get(span.text);
      if (cached) return cached;
      const index = (counters[span.entity_type] ?? 0) + 1;
      counters[span.entity_type] = index;
      const token = `[${span.entity_type}_${index}]`;
      seen.set(span.text, token);
      return token;
    };
  };
}

function modelFor(
  originalText: string,
  spans: PiiSpan[],
  cb: ReturnType<typeof callbacks>,
  threshold: number | ThresholdResolver = 0.5,
  timings?: { totalMs: number },
  previewResolverFactory: PreviewResolverFactory = placeholderPreviewFactory(),
): OverlayModel {
  return new OverlayModel({
    originalText,
    spans,
    callbacks: cb,
    threshold: typeof threshold === 'function' ? threshold : () => threshold,
    timings,
    previewResolverFactory,
  });
}

describe('OverlayModel.addManual placement', () => {
  // ASCII text, so character indices and byte offsets coincide.
  const originalText = 'Ada met Ada at noon.';

  test('marks the occurrence the user selected, not the first match', async () => {
    // Regression: addManual used `originalText.indexOf(text)`, which always
    // flagged the first occurrence — the wrong region whenever the same
    // snippet appears more than once.
    const model = modelFor(originalText, [] as PiiSpan[], callbacks(), 0.5);

    // The user selected the second "Ada" (character index 8).
    model.setSelectedSnippet('Ada', 8);
    expect(await model.addManual('Ada', 'PERSON')).toBe(true);

    const manuals = get(model.manualSpans);
    expect(manuals).toHaveLength(1);
    expect(manuals[0].text).toBe('Ada');
    expect(manuals[0].start).toBe(8);
    expect(manuals[0].end).toBe(11);
    expect(manuals[0].source).toBe('manual');
  });

  test('falls back to the first occurrence without a recorded selection', async () => {
    const model = modelFor(originalText, [] as PiiSpan[], callbacks(), 0.5);

    expect(await model.addManual('Ada', 'PERSON')).toBe(true);

    const manuals = get(model.manualSpans);
    expect(manuals[0].start).toBe(0);
  });

  test('ignores a stale recorded offset that no longer matches the snippet', async () => {
    const model = modelFor(originalText, [] as PiiSpan[], callbacks(), 0.5);

    model.setSelectedSnippet('noon', 8); // offset 8 actually holds "Ada"
    expect(await model.addManual('noon', 'DATE')).toBe(true);

    const manuals = get(model.manualSpans);
    // Falls back to the first occurrence of "noon" at index 15.
    expect(manuals[0].start).toBe(15);
  });

  test('rejects text that does not occur at all', async () => {
    const model = modelFor(originalText, [] as PiiSpan[], callbacks(), 0.5);

    model.setSelectedSnippet('missing', 0);
    expect(await model.addManual('missing', 'PERSON')).toBe(false);
    expect(get(model.manualSpans)).toHaveLength(0);
  });

  test('clears the recorded selection and supports removing a manual span', async () => {
    const model = modelFor(originalText, [] as PiiSpan[], callbacks(), 0.5);

    model.setSelectedSnippet('Ada', 8);
    expect(await model.addManual('Ada', 'PERSON')).toBe(true);
    expect(get(model.selectedSnippet)).toBeNull();

    await model.addManual('noon', 'DATE');
    expect(get(model.manualSpans).map((span) => span.text)).toEqual(['Ada', 'noon']);

    model.removeManual(0);
    expect(get(model.manualSpans).map((span) => span.text)).toEqual(['noon']);
    expect(get(model.totalCount)).toBe(1);
    expect(get(model.enabledCount)).toBe(1);
  });
});

// ASCII text throughout so character indices and byte offsets coincide.
const REVIEW_TEXT = 'Ada lives at ada@example.com.';

function span(overrides: Partial<PiiSpan> = {}): PiiSpan {
  const text = overrides.text ?? 'Ada';
  return {
    start: 0,
    end: text.length,
    entity_type: 'PERSON',
    score: 0.9,
    text,
    source: 'regex',
    ...overrides,
  };
}

function reviewSpans(): PiiSpan[] {
  return [
    span({ start: 0, end: 3, text: 'Ada', entity_type: 'PERSON', score: 0.9 }),
    span({ start: 13, end: 28, text: 'ada@example.com', entity_type: 'EMAIL', score: 0.95 }),
  ];
}

const ANCHOR_RECT = { top: 1, right: 2, bottom: 3, left: 4 };

describe('OverlayModel.confirm', () => {
  test('returns approved detector spans followed by manual spans, typed as approved', async () => {
    const cb = callbacks();
    const model = modelFor(REVIEW_TEXT, reviewSpans(), cb, 0.5);

    await model.retype(0, 'ORGANIZATION');
    model.toggle(1, false);
    await model.addManual('Ada', 'PERSON');

    const approved = await model.confirm();

    expect(approved.map((s) => s.text)).toEqual(['Ada', 'Ada']);
    expect(approved[0]).toMatchObject({ entity_type: 'ORGANIZATION', start: 0, end: 3 });
    expect(approved[1]).toMatchObject({ entity_type: 'PERSON', source: 'manual' });
    expect(cb.onConfirm).toHaveBeenCalledWith(approved);
  });

  test('awaits an async confirm callback before resolving', async () => {
    const cb = callbacks();
    let release!: () => void;
    cb.onConfirm.mockReturnValue(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const model = modelFor(REVIEW_TEXT, reviewSpans(), cb, 0.5);

    let settled = false;
    const confirmed = model.confirm().then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    release();
    await confirmed;
    expect(settled).toBe(true);
  });

  test('fires only once and then reports the model as disposed', async () => {
    const cb = callbacks();
    const model = modelFor(REVIEW_TEXT, reviewSpans(), cb, 0.5);

    expect(model.isDisposed()).toBe(false);
    expect(await model.confirm()).toHaveLength(2);
    expect(model.isDisposed()).toBe(true);
    expect(await model.confirm()).toEqual([]);
    expect(cb.onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('OverlayModel navigation actions', () => {
  test('pasteOriginal and cancel each fire once and disarm the other', async () => {
    const cb = callbacks();
    const pasted = modelFor(REVIEW_TEXT, [], cb, 0.5);
    await pasted.pasteOriginal();
    await pasted.cancel();

    const canceled = modelFor(REVIEW_TEXT, [], cb, 0.5);
    await canceled.cancel();
    await canceled.pasteOriginal();

    expect(cb.onPasteOriginal).toHaveBeenCalledTimes(1);
    expect(cb.onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('OverlayModel toggles and thresholds', () => {
  test('marks a manual override so the threshold slider cannot re-enable it', () => {
    const model = modelFor(REVIEW_TEXT, reviewSpans(), callbacks(), 0.5);

    model.toggle(1, false);
    expect(get(model.spanStates)[1]).toMatchObject({ enabled: false, manualOverride: true });
    expect(get(model.enabledCount)).toBe(1);

    model.setThreshold(0.1);
    expect(get(model.spanStates)[1].enabled).toBe(false);

    model.toggle(99, true);
    expect(get(model.spanStates)).toHaveLength(2);
  });

  test('re-enables non-overridden spans when the slider is lowered', () => {
    const spans = [span({ start: 0, end: 3, text: 'Ada', score: 0.4 })];
    const model = modelFor(REVIEW_TEXT, spans, callbacks(), 0.2);
    model.setThreshold(0.6);
    expect(get(model.spanStates)[0].enabled).toBe(false);

    model.setThreshold(0.2);

    expect(get(model.spanStates)[0].enabled).toBe(true);
  });

  test('never lets the slider loosen the adaptive per-span baseline', () => {
    const model = modelFor(REVIEW_TEXT, reviewSpans(), callbacks(), (s) =>
      s.entity_type === 'EMAIL' ? 0.99 : 0.2,
    );

    expect(get(model.confidenceThreshold)).toBe(0.2);
    expect(model.thresholdFor(reviewSpans()[0])).toBe(0.2);
    expect(model.thresholdFor(reviewSpans()[1])).toBe(0.99);
    expect(model.isBelowThreshold(get(model.spanStates)[1])).toBe(true);
    expect(get(model.spanStates)[1].enabled).toBe(false);

    model.setThreshold(0.5);
    expect(model.thresholdFor(reviewSpans()[0])).toBe(0.5);
    expect(model.thresholdFor(reviewSpans()[1])).toBe(0.99);
  });

  test('reports feedback when a span is retyped, and nothing when the type is unchanged', async () => {
    const cb = callbacks();
    const model = modelFor(REVIEW_TEXT, reviewSpans(), cb, 0.5);

    await model.retype(0, 'PERSON');
    expect(cb.onFeedback).not.toHaveBeenCalled();

    await model.retype(0, 'ORGANIZATION');
    expect(get(model.spanStates)[0].entityType).toBe('ORGANIZATION');
    expect(cb.onFeedback).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Ada',
        detectedType: 'PERSON',
        correctedType: 'ORGANIZATION',
        context: expect.stringContaining('Ada lives at'),
      }),
    );

    await model.retype(99, 'EMAIL');
    expect(get(model.spanStates)).toHaveLength(2);
  });
});

describe('OverlayModel dismiss menu', () => {
  test('opens, closes, and ignores out-of-range spans', async () => {
    const model = modelFor(REVIEW_TEXT, reviewSpans(), callbacks(), 0.5);

    model.openDismissMenu(99, ANCHOR_RECT);
    expect(get(model.dismissMenu)).toBeNull();

    model.openDismissMenu(0, ANCHOR_RECT);
    expect(get(model.dismissMenu)).toEqual({ index: 0, spanText: 'Ada', anchorRect: ANCHOR_RECT });

    model.closeDismissMenu();
    expect(get(model.dismissMenu)).toBeNull();

    await model.confirmDismiss('none');
    expect(get(model.spanStates)[0].enabled).toBe(true);
  });

  test('value persistence disables the span and allowlists its text', async () => {
    const cb = callbacks();
    const model = modelFor(REVIEW_TEXT, reviewSpans(), cb, 0.5);

    model.openDismissMenu(0, ANCHOR_RECT);
    await model.confirmDismiss('value');

    expect(get(model.dismissMenu)).toBeNull();
    expect(get(model.spanStates)[0]).toMatchObject({
      enabled: false,
      manualOverride: true,
      allowlisted: true,
    });
    expect(get(model.enabledCount)).toBe(1);
    expect(cb.onFeedback).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Ada',
        detectedType: 'PERSON',
        correctedType: 'NOT_PII',
      }),
    );
    expect(cb.onAddToAllowlist).toHaveBeenCalledWith('Ada');
    expect(cb.onEditDetails).not.toHaveBeenCalled();
  });

  test('pattern persistence opens the editor; none persistence writes nothing', async () => {
    const cb = callbacks();
    const model = modelFor(REVIEW_TEXT, reviewSpans(), cb, 0.5);

    model.openDismissMenu(1, ANCHOR_RECT);
    await model.confirmDismiss('pattern');
    expect(cb.onEditDetails).toHaveBeenCalledWith('ada@example.com');
    expect(cb.onAddToAllowlist).not.toHaveBeenCalled();
    expect(get(model.spanStates)[1].allowlisted).toBe(true);

    model.openDismissMenu(0, ANCHOR_RECT);
    await model.confirmDismiss('none');
    expect(get(model.spanStates)[0].allowlisted).toBe(false);
    expect(cb.onAddToAllowlist).not.toHaveBeenCalled();
    expect(cb.onEditDetails).toHaveBeenCalledTimes(1);
  });
});

describe('OverlayModel rendering', () => {
  test('highlights approved spans with their index and escapes the plain text', () => {
    const originalText = 'A <b> & "c"';
    const model = modelFor(
      originalText,
      [span({ start: 0, end: 1, text: 'A', score: 0.4 })],
      callbacks(),
      0.5,
    );

    const html = get(model.highlightedHtml);

    expect(html).toContain('data-pg-span-index="0"');
    expect(html).toContain('pg-highlight-off');
    expect(html).toContain('&lt;b&gt; &amp; &quot;c&quot;');
  });

  test('keeps code-block spans out of both highlight and preview surfaces', () => {
    const originalText = 'const key = "secret";';
    const model = modelFor(
      originalText,
      [span({ start: 13, end: 19, text: 'secret', entity_type: 'PASSWORD', inCodeBlock: true })],
      callbacks(),
      0.5,
    );

    expect(get(model.mainIndices)).toEqual([]);
    expect(get(model.codeBlockIndices)).toEqual([0]);
    expect(get(model.highlightedHtml)).not.toContain('pg-highlight');
    expect(get(model.previewText)).not.toContain('pg-highlight');
  });

  test('orders review items by advisory severity, keeping ties positional', () => {
    const spans = [
      span({ start: 0, end: 3, text: 'Ada', entity_type: 'PERSON', severity: 'low' }),
      span({
        start: 13,
        end: 28,
        text: 'ada@example.com',
        entity_type: 'EMAIL',
        severity: 'high',
      }),
    ];
    const model = modelFor(REVIEW_TEXT, spans, callbacks(), 0.5);

    // High first, then the low item; a span without a severity would sort as
    // medium between them.
    expect(get(model.mainIndices)).toEqual([1, 0]);
  });

  test('keeps positional order when no span carries a severity', () => {
    const model = modelFor(REVIEW_TEXT, reviewSpans(), callbacks(), 0.5);
    expect(get(model.mainIndices)).toEqual([0, 1]);
  });

  test('replaces enabled spans in the preview and leaves disabled ones as text', () => {
    const model = modelFor(REVIEW_TEXT, reviewSpans(), callbacks(), 0.5);
    model.toggle(1, false);

    const preview = get(model.previewText);

    expect(preview).toContain('[PERSON_1]');
    expect(preview).toContain('ada@example.com');
    expect(preview).not.toContain('>Ada<');
  });

  test('uses the supplied preview resolver factory', () => {
    const resolver = jest.fn(() => 'NAME');
    const model = modelFor(REVIEW_TEXT, reviewSpans(), callbacks(), 0.5, undefined, () => resolver);

    expect(get(model.previewText)).toContain('NAME');
    // Once per approved span, rebuilt from a fresh resolver pass.
    expect(resolver).toHaveBeenCalledTimes(2);
  });
});

describe('truncate', () => {
  test('leaves short text intact and shortens long text with an ellipsis marker', () => {
    expect(truncate('short', 10)).toBe('short');
    expect(truncate('0123456789', 6)).toBe('0123..');
  });
});
