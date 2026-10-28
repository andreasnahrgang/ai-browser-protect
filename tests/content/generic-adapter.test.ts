/** @jest-environment jsdom */

import { GenericAdapter } from '../../src/content/site-adapters/generic-adapter';

describe('GenericAdapter.insertText', () => {
  const adapter = new GenericAdapter();

  afterEach(() => {
    document.body.replaceChildren();
  });

  test('inserts at the caret of a textarea and preserves the surrounding text', async () => {
    // Regression: the adapter used to assign `element.value = text`, wiping
    // whatever the user had already typed in the textarea instead of pasting
    // at the caret.
    const textarea = document.createElement('textarea');
    textarea.value = 'before after';
    textarea.setSelectionRange(7, 7); // caret between "before " and "after"
    const inputEvents: Event[] = [];
    textarea.addEventListener('input', (event) => inputEvents.push(event));
    document.body.appendChild(textarea);

    adapter.insertText(textarea, 'INSERTED');

    expect(textarea.value).toBe('before INSERTEDafter');
    expect(inputEvents.length).toBeGreaterThanOrEqual(1);
  });

  test('replaces the current selection instead of the whole field', () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'keep this [OUT] and this';
    textarea.setSelectionRange(10, 15); // selects "[OUT]"
    document.body.appendChild(textarea);

    adapter.insertText(textarea, 'NEW');

    expect(textarea.value).toBe('keep this NEW and this');
  });

  test('appends at the end when no caret is set', () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'existing draft';
    document.body.appendChild(textarea);

    adapter.insertText(textarea, ' plus');

    expect(textarea.value).toBe('existing draft plus');
  });

  test('inserts into a text input the same way', () => {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = 'ab';
    input.setSelectionRange(1, 1);
    document.body.appendChild(input);

    adapter.insertText(input, 'X');

    expect(input.value).toBe('aXb');
  });
});
