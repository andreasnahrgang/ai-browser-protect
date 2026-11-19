import { jest } from '@jest/globals';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/svelte';
import type { PiiSpan } from '../../../../src/shared/protocol/message-types';
import type { EntityType } from '../../../../src/shared/protocol/entity-types';
import {
  OverlayModel,
  type OverlayCallbacks,
} from '../../../../src/content/ui/overlay/overlay-model';
import ReviewOverlay from '../../../../src/content/ui/overlay/ReviewOverlay.svelte';

afterEach(cleanup);

const originalText = 'Ask Ada or email ada@example.com now.';

function spanFor(text: string, entityType: EntityType, score = 0.9): PiiSpan {
  const start = originalText.indexOf(text);
  if (start < 0) throw new Error(`fixture text not found: ${text}`);
  return {
    start,
    end: start + text.length,
    entity_type: entityType,
    score,
    text,
    source: 'ner',
  };
}

// Each mock is declared with the callback's own signature, so a changed
// OverlayCallbacks contract fails the typecheck instead of only the render.
function callbacks(): OverlayCallbacks {
  return {
    onConfirm: jest.fn<OverlayCallbacks['onConfirm']>(),
    onPasteOriginal: jest.fn<OverlayCallbacks['onPasteOriginal']>(),
    onCancel: jest.fn<OverlayCallbacks['onCancel']>(),
    onFeedback: jest.fn<OverlayCallbacks['onFeedback']>(),
    onAddToAllowlist: jest.fn<OverlayCallbacks['onAddToAllowlist']>(),
    onEditDetails: jest.fn<OverlayCallbacks['onEditDetails']>(),
  };
}

function createModel(overrides: { spans?: PiiSpan[]; callbacks?: OverlayCallbacks } = {}) {
  const model = new OverlayModel({
    originalText,
    spans: overrides.spans ?? [spanFor('Ada', 'PERSON'), spanFor('ada@example.com', 'EMAIL')],
    callbacks: overrides.callbacks ?? callbacks(),
    threshold: () => 0.5,
    timings: { totalMs: 7 },
    previewResolverFactory: () => (span) => `[${span.entity_type}_1]`,
  });
  return model;
}

function renderOverlay(model: OverlayModel) {
  const shadowRoot = document.createElement('div').attachShadow({ mode: 'open' });
  return render(ReviewOverlay, { props: { model, shadowRoot } as never });
}

describe('ReviewOverlay.svelte', () => {
  test('summarizes detection, lists entities and switches tabs', async () => {
    const model = createModel();
    const { getByRole, getByText, container } = renderOverlay(model);

    expect(container.textContent?.replace(/\s+/g, ' ')).toContain('2 items found');
    expect(container.textContent?.replace(/\s+/g, ' ')).toContain('detection took 7 ms');
    expect(getByText('2 of 2')).toBeTruthy();
    expect(container.querySelectorAll('[aria-label="Entity type"]')).toHaveLength(2);

    await fireEvent.click(getByRole('button', { name: /Replaced/ }));
    expect(container.querySelector('#pg-preview')?.textContent).toContain('[PERSON_1]');
    expect(container.querySelector('#pg-preview')?.textContent).toContain('[EMAIL_1]');

    await fireEvent.click(getByRole('button', { name: 'Original' }));
    expect(container.querySelector('#pg-original')?.textContent).toContain('Ada');
  });

  test('raises the threshold through the slider and re-gates every row', async () => {
    const model = createModel();
    const { getByRole, getByText, container } = renderOverlay(model);

    await fireEvent.input(getByRole('slider', { name: 'Min. confidence' }), {
      target: { value: '95' },
    });

    expect(getByText('Replacing 0 of 2 items')).toBeTruthy();
    expect(container.querySelectorAll('.pg-below-threshold')).toHaveLength(2);
  });

  test('feedback and allowlist callbacks fire for a persisted dismissal', async () => {
    const onFeedback = jest.fn<OverlayCallbacks['onFeedback']>();
    const onAddToAllowlist = jest.fn<OverlayCallbacks['onAddToAllowlist']>();
    const model = createModel({
      callbacks: { ...callbacks(), onFeedback, onAddToAllowlist },
    });
    const { getAllByRole, getByRole, getByText, queryByRole } = renderOverlay(model);

    await fireEvent.click(getAllByRole('button', { name: 'Mark as not PII' })[0]);
    await fireEvent.click(getByRole('menuitem', { name: /Always allow this value/ }));

    expect(onAddToAllowlist).toHaveBeenCalledWith('Ada');
    expect(onFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Ada', correctedType: 'NOT_PII' }),
    );
    expect(queryByRole('menu')).toBeNull();
    expect(getByRole('combobox', { name: 'Allowlisted' })).toBeTruthy();
    expect(getByText('Replacing 1 of 2 items')).toBeTruthy();
  });

  test('confirms the approved spans and disposes the model', async () => {
    const onConfirm = jest.fn<OverlayCallbacks['onConfirm']>();
    const model = createModel({ callbacks: { ...callbacks(), onConfirm } });
    const { getByRole } = renderOverlay(model);

    await fireEvent.click(getByRole('button', { name: 'Replace & paste' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const approved = onConfirm.mock.calls[0][0];
    expect(approved.map((s) => s.entity_type)).toEqual(['PERSON', 'EMAIL']);
    expect(model.isDisposed()).toBe(true);
  });

  test('pastes the original without confirmation', async () => {
    const onPasteOriginal = jest.fn<OverlayCallbacks['onPasteOriginal']>();
    const model = createModel({ callbacks: { ...callbacks(), onPasteOriginal } });
    const { getByRole } = renderOverlay(model);

    await fireEvent.click(getByRole('button', { name: 'Paste original' }));
    expect(onPasteOriginal).toHaveBeenCalledTimes(1);
    expect(model.isDisposed()).toBe(true);
  });

  test('cancels from the header close button', async () => {
    const onCancel = jest.fn<OverlayCallbacks['onCancel']>();
    const model = createModel({ callbacks: { ...callbacks(), onCancel } });
    const { getByRole } = renderOverlay(model);

    await fireEvent.click(getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(model.isDisposed()).toBe(true);
  });

  test('adds a manual mark for the selected snippet', async () => {
    const onFeedback = jest.fn<OverlayCallbacks['onFeedback']>();
    const model = createModel({ callbacks: { ...callbacks(), onFeedback } });
    const { getByRole, getByText } = renderOverlay(model);

    model.setSelectedSnippet('Ada');

    await waitFor(() => getByRole('dialog', { name: 'Mark new PII' }));
    await fireEvent.click(getByRole('button', { name: 'Add as Address' }));

    expect(onFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Ada', correctedType: 'ADDRESS' }),
    );
    expect(getByText('Replacing 3 of 3 items')).toBeTruthy();
  });
});
