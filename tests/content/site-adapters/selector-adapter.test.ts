/** @jest-environment jsdom */

import {
  CLAUDE_ADAPTER_CONFIG,
  GEMINI_ADAPTER_CONFIG,
  createSelectorAdapter,
  selectSiteAdapter,
} from '../../../src/content/site-adapters/selector-adapter';

describe('site adapter registry', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  test.each([
    ['chatgpt.com', 'ChatGPT'],
    ['chat.openai.com', 'ChatGPT'],
    ['claude.ai', 'Claude'],
    ['gemini.google.com', 'Gemini'],
  ])('routes %s to the %s adapter', (hostname, name) => {
    expect(selectSiteAdapter(hostname).name).toBe(name);
  });

  test('matches subdomains of a supported host', () => {
    expect(selectSiteAdapter('sub.claude.ai').name).toBe('Claude');
  });

  test('does not treat a lookalike suffix as a supported host', () => {
    expect(selectSiteAdapter('chatgpt.com.evil.example').name).toBe('Generic');
    expect(selectSiteAdapter('notclaude.ai').name).toBe('Generic');
  });

  test('falls back to the generic adapter for uncurated hosts', () => {
    expect(selectSiteAdapter('example.com').name).toBe('Generic');
  });
});

describe('selector adapter table', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  test('tries input selectors in the configured order', () => {
    document.body.innerHTML = `
      <div contenteditable="true" id="generic"></div>
      <div class="ql-editor" contenteditable="true" id="gemini"></div>
    `;

    const adapter = createSelectorAdapter(GEMINI_ADAPTER_CONFIG);

    expect(adapter.getInputElement()).toBe(document.querySelector('#gemini'));
  });

  test('exposes the configured name and selectors', () => {
    document.body.innerHTML = `
      <div role="textbox" contenteditable="true"></div>
      <div class="font-claude-message">reply</div>
      <div data-testid="user-message">question</div>
    `;

    const adapter = createSelectorAdapter(CLAUDE_ADAPTER_CONFIG);

    expect(adapter.name).toBe('Claude');
    expect(adapter.getInputElement()).toBe(document.querySelector('[role="textbox"]'));
    expect(adapter.getResponseElements()).toHaveLength(1);
    expect(adapter.getUserMessageElements?.()).toHaveLength(1);
  });
});
