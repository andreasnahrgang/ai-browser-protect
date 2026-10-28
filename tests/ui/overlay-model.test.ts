import { get } from 'svelte/store';
import { TextDecoder, TextEncoder } from 'util';
import type { PiiSpan } from '../../src/shared/message-types';
import { OverlayModel } from '../../src/ui/overlay/overlay-model';

(global as unknown as { TextEncoder: typeof TextEncoder }).TextEncoder = TextEncoder;
(global as unknown as { TextDecoder: typeof TextDecoder }).TextDecoder = TextDecoder;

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

describe('OverlayModel.addManual placement', () => {
  // ASCII text, so character indices and byte offsets coincide.
  const originalText = 'Ada met Ada at noon.';

  it('marks the occurrence the user selected, not the first match', () => {
    // Regression: addManual used `originalText.indexOf(text)`, which always
    // flagged the first occurrence — the wrong region whenever the same
    // snippet appears more than once.
    const model = new OverlayModel(originalText, [] as PiiSpan[], callbacks(), 0.5);

    // The user selected the second "Ada" (character index 8).
    model.setSelectedSnippet('Ada', 8);
    expect(model.addManual('Ada', 'PERSON')).toBe(true);

    const manuals = get(model.manualSpans);
    expect(manuals).toHaveLength(1);
    expect(manuals[0].text).toBe('Ada');
    expect(manuals[0].start).toBe(8);
    expect(manuals[0].end).toBe(11);
    expect(manuals[0].source).toBe('manual');
  });

  it('falls back to the first occurrence without a recorded selection', () => {
    const model = new OverlayModel(originalText, [] as PiiSpan[], callbacks(), 0.5);

    expect(model.addManual('Ada', 'PERSON')).toBe(true);

    const manuals = get(model.manualSpans);
    expect(manuals[0].start).toBe(0);
  });

  it('ignores a stale recorded offset that no longer matches the snippet', () => {
    const model = new OverlayModel(originalText, [] as PiiSpan[], callbacks(), 0.5);

    model.setSelectedSnippet('noon', 8); // offset 8 actually holds "Ada"
    expect(model.addManual('noon', 'DATE')).toBe(true);

    const manuals = get(model.manualSpans);
    // Falls back to the first occurrence of "noon" at index 15.
    expect(manuals[0].start).toBe(15);
  });

  it('rejects text that does not occur at all', () => {
    const model = new OverlayModel(originalText, [] as PiiSpan[], callbacks(), 0.5);

    model.setSelectedSnippet('missing', 0);
    expect(model.addManual('missing', 'PERSON')).toBe(false);
    expect(get(model.manualSpans)).toHaveLength(0);
  });
});
