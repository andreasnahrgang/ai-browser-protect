/** @jest-environment jsdom */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ChatGptAdapter } from '../../src/content/site-adapters/chatgpt-adapter';
import {
  CLAUDE_ADAPTER_CONFIG,
  GEMINI_ADAPTER_CONFIG,
  createSelectorAdapter,
} from '../../src/content/site-adapters/selector-adapter';
import type { SiteAdapter } from '../../src/content/site-adapters/site-adapter';
import { readTranscriptText } from '../../src/content/conversation/transcript-scan';

/**
 * A green run here means the adapters still match the fixtures. It does not
 * mean the fixtures match any live site: they were reconstructed from the
 * adapter contracts, not captured from a page, so vendor markup can move
 * without this suite failing. Selector rot is therefore caught by
 * `npm run check:site-fixtures` at release time, which refuses a fixture that
 * was never captured or is older than the freshness limit; see
 * `tests/fixtures/site-dom/README.md`.
 */
const FIXTURES: Array<{
  name: string;
  file: string;
  adapter: () => SiteAdapter;
  composer: string;
}> = [
  {
    name: 'ChatGPT web-mobile',
    file: 'chatgpt-web-mobile.html',
    adapter: () => new ChatGptAdapter(),
    composer: '[data-mobile-composer-prompt]',
  },
  {
    name: 'ChatGPT classic',
    file: 'chatgpt-classic.html',
    adapter: () => new ChatGptAdapter(),
    composer: '#prompt-textarea',
  },
  {
    name: 'Claude',
    file: 'claude.html',
    adapter: () => createSelectorAdapter(CLAUDE_ADAPTER_CONFIG),
    composer: '[aria-label="Write your prompt to Claude"]',
  },
  {
    name: 'Gemini',
    file: 'gemini.html',
    adapter: () => createSelectorAdapter(GEMINI_ADAPTER_CONFIG),
    composer: '.ql-editor',
  },
];

function mount(file: string): void {
  const html = readFileSync(join(__dirname, '..', 'fixtures', 'site-dom', file), 'utf8');
  document.body.innerHTML = html;
}

describe.each(FIXTURES)('$name adapter contract markup', ({ file, adapter, composer }) => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  test('still resolves the message box', () => {
    mount(file);

    expect(adapter().getInputElement()).toBe(document.querySelector(composer));
  });

  test('still resolves the assistant turn', () => {
    mount(file);

    // Not an exact count: Claude's selectors match a streaming wrapper and
    // the message inside it, so one reply legitimately yields two candidates.
    const turns = adapter().getResponseElements();
    expect(turns.length).toBeGreaterThan(0);
    for (const turn of turns) {
      expect(turn.textContent).toContain('[PERSON_1]');
    }
  });

  test('tells the user’s own message apart from the reply', () => {
    mount(file);

    const userMessages = adapter().getUserMessageElements?.() ?? [];
    expect(userMessages.length).toBeGreaterThan(0);
    for (const message of userMessages) {
      expect(message.textContent).toContain('A synthetic question.');
    }
  });

  test('reads the reply and not the composer, whatever the adapter does', () => {
    // The scan takes no selectors from the adapter, so this holds even for a
    // fixture whose composer selector has stopped matching.
    mount(file);

    const text = readTranscriptText(document.body, adapter().getInputElement());
    expect(text).toContain('[PERSON_1]');
    expect(text).not.toContain('Ask anything');
  });
});
