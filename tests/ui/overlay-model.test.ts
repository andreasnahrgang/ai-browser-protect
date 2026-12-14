import { get } from 'svelte/store';
import type { PiiSpan } from '../../src/shared/message-types';
import { OverlayModel, truncate } from '../../src/ui/overlay/overlay-model';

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

const TEXT = 'Ada met Bob at <a@b.test>';

const SPANS: PiiSpan[] = [
  { start: 0, end: 3, entity_type: 'PERSON', score: 0.9, text: 'Ada', source: 'regex' },
  { start: 8, end: 11, entity_type: 'PERSON', score: 0.4, text: 'Bob', source: 'regex' },
  {
    start: 15,
    end: 25,
    entity_type: 'EMAIL',
    score: 0.9,
    text: '<a@b.test>',
    source: 'regex',
  },
];

describe('truncate', () => {
  it('leaves strings within the limit untouched', () => {
    expect(truncate('short', 10)).toBe('short');
    expect(truncate('abcdefghij', 10)).toBe('abcdefghij');
  });

  it('shortens longer strings to maxLen including the ellipsis', () => {
    expect(truncate('abcdefghijk', 10)).toBe('abcdefgh..');
  });
});

import { buildPreview } from '../../src/ui/overlay/overlay-text';

describe('OverlayModel text renderers', () => {
  it('marks enabled and below-threshold spans in the highlighted HTML', () => {
    const model = new OverlayModel(TEXT, SPANS, callbacks(), 0.5);
    const html = get(model.highlightedHtml);

    expect(html).toContain('data-pg-span-index="0"');
    expect(html).toContain('data-pg-span-index="2"');
    expect(html).toContain('title="PERSON (90%)"');
    expect(html).toContain('pg-highlight pg-highlight-person pg-highlight-off');
    expect(html).toContain('title="PERSON (40%)"');
    expect(html).toContain('&lt;a@b.test&gt;');
    expect(html).not.toContain('<a@b.test>');
    expect(html.match(/class="pg-highlight/g)).toHaveLength(3);
  });

  it('escapes a custom display label in the preview title attribute', () => {
    const html = buildPreview(TEXT, [], [{ ...SPANS[0], display_label: '"><img src=x>' }], null);

    expect(html).not.toContain('<img');
    expect(html).toContain('&quot;&gt;&lt;img');
  });

  it('escapes text outside any span', () => {
    const model = new OverlayModel(
      'a & b Ada',
      [{ start: 6, end: 9, entity_type: 'PERSON', score: 0.9, text: 'Ada', source: 'regex' }],
      callbacks(),
      0.5,
    );

    expect(get(model.highlightedHtml)).toContain('a &amp; b');
  });

  it('includes manual spans in the highlighted HTML without a span index', () => {
    const model = new OverlayModel(TEXT, [SPANS[0]], callbacks(), 0.5);
    model.addManual('Bob', 'PERSON');

    const html = get(model.highlightedHtml);
    expect(html.match(/class="pg-highlight/g)).toHaveLength(2);
    expect(html.match(/data-pg-span-index/g)).toHaveLength(1);
  });

  it('falls back to numbered tokens for enabled spans in the preview', () => {
    const model = new OverlayModel(
      'Ada met Bob',
      [
        SPANS[0],
        { start: 8, end: 11, entity_type: 'PERSON', score: 0.9, text: 'Bob', source: 'regex' },
      ],
      callbacks(),
      0.5,
    );

    const preview = get(model.previewText);
    expect(preview).toContain('[PERSON_1]');
    expect(preview).toContain('[PERSON_2]');
  });

  it('uses the preview resolver for enabled spans and leaves disabled ones as text', () => {
    const model = new OverlayModel(TEXT, SPANS, callbacks(), 0.5, undefined, () => (span) =>
      `[${span.entity_type}]`,
    );

    const preview = get(model.previewText);
    expect(preview).toContain('[PERSON]');
    expect(preview).toContain('[EMAIL]');
    expect(preview).toContain('Bob');
    expect(preview).not.toContain('<a@b.test>');
  });

  it('numbers manual spans alongside detected spans in the preview', () => {
    const model = new OverlayModel(
      'Ada met Bob',
      [SPANS[0]],
      callbacks(),
      0.5,
    );
    model.addManual('Bob', 'PERSON');

    const preview = get(model.previewText);
    expect(preview).toContain('[PERSON_1]');
    expect(preview).toContain('[PERSON_2]');
  });
});

describe('OverlayModel severity locks', () => {
  const SEV_SPANS: PiiSpan[] = [
    // Below the 0.5 threshold on purpose: a locked span stays selected anyway.
    { start: 0, end: 3, entity_type: 'PROJECT_CODE', score: 0.3, text: 'PRJ', source: 'regex', severity: 'high' },
    { start: 8, end: 11, entity_type: 'PERSON', score: 0.9, text: 'Bob', source: 'regex' },
  ];

  it('keeps locked spans selected and immune to toggling, retyping, dismissal, and thresholds', () => {
    const cb = callbacks();
    const model = new OverlayModel(
      'PRJ met Bob',
      SEV_SPANS,
      cb,
      0.5,
      undefined,
      undefined,
      (span) => span.severity === 'high',
    );

    const states = get(model.spanStates);
    expect(states[0].locked).toBe(true);
    expect(states[0].enabled).toBe(true);

    model.toggle(0, false);
    expect(get(model.spanStates)[0].enabled).toBe(true);

    model.retype(0, 'PERSON');
    expect(get(model.spanStates)[0].entityType).toBe('PROJECT_CODE');
    expect(cb.onFeedback).not.toHaveBeenCalled();

    model.openDismissMenu(0, { top: 0, right: 0, bottom: 0, left: 0 });
    model.confirmDismiss('none');
    expect(get(model.spanStates)[0].enabled).toBe(true);
    expect(cb.onFeedback).not.toHaveBeenCalled();

    model.setThreshold(1);
    expect(get(model.spanStates)[0].enabled).toBe(true);
    // The unlocked span fell below the raised threshold and was disabled.
    expect(get(model.spanStates)[1].enabled).toBe(false);

    const approved = model.confirm();
    expect(approved).toHaveLength(1);
  });

  it('locks medium only when the resolver says so', () => {
    const medium: PiiSpan = {
      start: 0, end: 3, entity_type: 'PROJECT_CODE', score: 0.9, text: 'PRJ', source: 'regex', severity: 'medium',
    };
    const onlyHigh = new OverlayModel('PRJ', [medium], callbacks(), 0.5, undefined, undefined, (s) => s.severity === 'high');
    expect(get(onlyHigh.spanStates)[0].locked).toBe(false);

    const withMedium = new OverlayModel('PRJ', [medium], callbacks(), 0.5, undefined, undefined, (s) => s.severity === 'high' || s.severity === 'medium');
    expect(get(withMedium.spanStates)[0].locked).toBe(true);
  });
});
