import { get } from 'svelte/store';
import type { PiiSpan } from '../../../../src/shared/protocol/message-types';
import type { EntityType } from '../../../../src/shared/protocol/entity-types';
import { OverlayModel } from '../../../../src/content/ui/overlay/overlay-model';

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

function span(
  text: string,
  start: number,
  entityType: EntityType = 'PERSON',
  overrides: Partial<PiiSpan> = {},
): PiiSpan {
  return {
    start,
    end: start + Buffer.byteLength(text),
    entity_type: entityType,
    score: 0.9,
    text,
    source: 'regex',
    ...overrides,
  };
}

const tokenResolver = () => (candidate: PiiSpan) => `[${candidate.entity_type}]`;

function modelFor(text: string, spans: PiiSpan[], threshold = 0.5): OverlayModel {
  return new OverlayModel({
    originalText: text,
    spans,
    callbacks: callbacks(),
    threshold: () => threshold,
    previewResolverFactory: tokenResolver,
  });
}

describe('overlay span rendering', () => {
  test('highlights spans in place and escapes surrounding text', () => {
    const model = modelFor('a < b Ada', [span('Ada', 6)]);

    expect(get(model.highlightedHtml)).toBe(
      'a &lt; b <span class="pg-highlight pg-highlight-group-identity" data-pg-span-index="0" ' +
        'title="PERSON (90%)">Ada</span>',
    );
  });

  test('marks spans below the threshold as off in the highlight and drops them from the preview', () => {
    const model = modelFor('Ada met Ada', [span('Ada', 0, 'PERSON', { score: 0.3 })]);

    expect(get(model.highlightedHtml)).toBe(
      '<span class="pg-highlight pg-highlight-group-identity pg-highlight-off" data-pg-span-index="0" ' +
        'title="PERSON (30%)">Ada</span> met Ada',
    );
    expect(get(model.previewText)).toBe('Ada met Ada');
  });

  test('keeps code-block spans out of both views', () => {
    const model = modelFor('Ada met Ada', [span('Ada', 0, 'PERSON', { inCodeBlock: true })]);

    expect(get(model.highlightedHtml)).toBe('Ada met Ada');
    expect(get(model.previewText)).toBe('Ada met Ada');
  });

  test('renders manual spans without a highlight index in both views', async () => {
    const model = modelFor('Ada met Ada', []);
    expect(await model.addManual('Ada', 'PERSON')).toBe(true);

    expect(get(model.highlightedHtml)).toBe(
      '<span class="pg-highlight pg-highlight-group-identity" title="PERSON (100%)">Ada</span> met Ada',
    );
    expect(get(model.previewText)).toBe(
      '<span class="pg-highlight pg-highlight-group-identity" title="PERSON (100%)">[PERSON]</span> met Ada',
    );
  });

  test('skips spans that start inside an already-rendered span', () => {
    const model = modelFor('Project Bluebird', [span('Project', 0), span('ject', 3)]);

    const html = get(model.highlightedHtml);
    expect(html.match(/pg-highlight-group-identity/g)).toHaveLength(1);
    expect(html).toBe(
      '<span class="pg-highlight pg-highlight-group-identity" data-pg-span-index="0" ' +
        'title="PERSON (90%)">Project</span> Bluebird',
    );
  });

  test('uses byte offsets for spans after multi-byte characters', () => {
    // 'café ' is 6 UTF-8 bytes even though it is 5 JS characters.
    const model = modelFor('café Ada', [span('Ada', 6)]);

    expect(get(model.highlightedHtml)).toBe(
      'café <span class="pg-highlight pg-highlight-group-identity" data-pg-span-index="0" ' +
        'title="PERSON (90%)">Ada</span>',
    );
  });

  test('follows a retyped span in both views', async () => {
    const model = modelFor('Ada met Ada', [span('Ada', 0)]);
    await model.retype(0, 'EMAIL');

    expect(get(model.highlightedHtml)).toContain(
      'pg-highlight-group-contact" data-pg-span-index="0"',
    );
    expect(get(model.highlightedHtml)).toContain('title="EMAIL (90%)"');
    expect(get(model.previewText)).toContain('[EMAIL]');
  });

  test('escapes the replacement token', () => {
    const model = new OverlayModel({
      originalText: 'Ada',
      spans: [span('Ada', 0)],
      callbacks: callbacks(),
      threshold: () => 0.5,
      previewResolverFactory: () => () => '<x>',
    });

    expect(get(model.previewText)).toBe(
      '<span class="pg-highlight pg-highlight-group-identity" title="PERSON (90%)">&lt;x&gt;</span>',
    );
  });
});
