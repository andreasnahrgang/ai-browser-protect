/** @jest-environment jsdom */

import { CopilotAdapter } from '../../src/content/site-adapters/copilot-adapter';
import { PerplexityAdapter } from '../../src/content/site-adapters/perplexity-adapter';
import { MistralAdapter } from '../../src/content/site-adapters/mistral-adapter';
import { DeepSeekAdapter } from '../../src/content/site-adapters/deepseek-adapter';

describe('additional site adapters', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  test.each([
    ['Copilot', CopilotAdapter, '#userInput', '[data-content="ai-message"]'],
    ['Perplexity', PerplexityAdapter, 'textarea', '[data-testid="answer"]'],
    ['Mistral', MistralAdapter, 'textarea', '[data-message-author-role="assistant"]'],
    ['DeepSeek', DeepSeekAdapter, 'textarea', '[data-role="assistant"]'],
  ] as const)('%s finds its composer and response', (name, Adapter, inputSelector, responseSelector) => {
    const input = document.createElement(inputSelector.startsWith('textarea') ? 'textarea' : 'div');
    if (!inputSelector.startsWith('textarea')) {
      input.id = 'userInput';
    }
    document.body.append(input);

    const response = document.createElement('div');
    for (const attr of responseSelector.match(/\[([^\]=]+)(?:="([^"]+)")?\]/g) ?? []) {
      const match = attr.match(/\[([^\]=]+)(?:="([^"]+)")?\]/);
      if (match) response.setAttribute(match[1], match[2] ?? '');
    }
    document.body.append(response);

    const adapter = new Adapter();
    expect(adapter.name).toBe(name);
    expect(adapter.getInputElement()).toBe(input);
    expect(adapter.getResponseElements()).toContain(response);
  });
});
