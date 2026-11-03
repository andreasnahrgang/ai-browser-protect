/** @jest-environment jsdom */

import {
  collectFormControls,
  collectResponseText,
} from '../../../../src/content/ui/shared/response-text';

/** A reply region with prose plus an artifact-style input and textarea. */
function buildRegion(options: { textareaValue?: string } = {}): HTMLElement {
  const root = document.createElement('div');
  const intro = document.createElement('p');
  intro.textContent = 'Intro';
  const input = document.createElement('input');
  input.value = 'first';
  const textarea = document.createElement('textarea');
  if (options.textareaValue !== undefined) textarea.value = options.textareaValue;
  root.append(intro, input, textarea);
  document.body.appendChild(root);
  return root;
}

describe('response text collection', () => {
  test('reads plain text and form-control values separately', () => {
    const root = buildRegion({ textareaValue: 'second' });

    expect(collectResponseText(root)).toBe('Intro\nfirst\nsecond');
  });

  test('skips form controls whose value is empty', () => {
    const root = buildRegion();

    expect(collectResponseText(root)).toBe('Intro\nfirst');
  });

  test('keeps collected controls usable for a later step', () => {
    const root = buildRegion({ textareaValue: 'second' });

    const controls = collectFormControls(root);

    expect(controls).toHaveLength(2);
    expect(collectResponseText(root, controls)).toBe('Intro\nfirst\nsecond');
  });

  test('separates fields so their text cannot fuse into a placeholder', () => {
    const root = document.createElement('div');
    const first = document.createElement('input');
    first.value = '[PERSON_';
    const second = document.createElement('input');
    second.value = '1]';
    root.append(first, second);
    document.body.appendChild(root);

    // Concatenated without a separator this would read as `[PERSON_1]`.
    expect(collectResponseText(root)).not.toContain('[PERSON_1]');
  });
});
