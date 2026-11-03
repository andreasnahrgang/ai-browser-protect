/** @jest-environment jsdom */

import { GenericAdapter } from '../../../src/content/site-adapters/generic-adapter';

describe('GenericAdapter', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  test('prefers the editor role over a bare contenteditable and a textarea', () => {
    const bare = document.createElement('div');
    bare.setAttribute('contenteditable', 'true');
    const textarea = document.createElement('textarea');
    const roleTextBox = document.createElement('div');
    roleTextBox.setAttribute('contenteditable', 'true');
    roleTextBox.setAttribute('role', 'textbox');
    // Deliberately last: precedence comes from the selector, not DOM order.
    document.body.append(bare, textarea, roleTextBox);

    expect(new GenericAdapter().getInputElement()).toBe(roleTextBox);
  });

  test('falls back to the first plain contenteditable when no editor role exists', () => {
    const first = document.createElement('div');
    first.setAttribute('contenteditable', 'true');
    const second = document.createElement('div');
    second.setAttribute('contenteditable', 'true');
    const textarea = document.createElement('textarea');
    document.body.append(first, second, textarea);

    expect(new GenericAdapter().getInputElement()).toBe(first);
  });

  test('falls back to a textarea when nothing is contenteditable', () => {
    const textarea = document.createElement('textarea');
    document.body.append(textarea);

    expect(new GenericAdapter().getInputElement()).toBe(textarea);
  });

  test('returns null when the document has no composer', () => {
    document.body.append(document.createElement('p'));

    expect(new GenericAdapter().getInputElement()).toBeNull();
  });

  test('reports no response elements', () => {
    const response = document.createElement('div');
    response.setAttribute('data-message-author-role', 'assistant');
    document.body.append(response);

    // Without a site-specific selector the adapter cannot tell responses
    // apart, and the empty list is what keeps the observer from guessing.
    expect(new GenericAdapter().getResponseElements()).toEqual([]);
  });
});
