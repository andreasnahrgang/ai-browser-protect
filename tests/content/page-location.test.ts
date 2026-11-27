import { normalizeConversationUrl, selectAdapter } from '../../src/content/page-location';

describe('page location', () => {
  test.each([
    ['chatgpt.com', 'ChatGPT'],
    ['chat.openai.com', 'ChatGPT'],
    ['claude.ai', 'Claude'],
    ['gemini.google.com', 'Gemini'],
    ['copilot.microsoft.com', 'Copilot'],
    ['www.perplexity.ai', 'Perplexity'],
    ['chat.mistral.ai', 'Mistral'],
    ['chat.deepseek.com', 'DeepSeek'],
    ['example.com', 'Generic'],
  ])('selects the adapter for %s', (hostname, name) => {
    expect(selectAdapter(hostname).name).toBe(name);
  });

  test('does not treat lookalike hosts as supported adapters', () => {
    expect(selectAdapter('evil-chatgpt.com').name).toBe('Generic');
    expect(selectAdapter('sub.claude.ai').name).toBe('Generic');
    expect(selectAdapter('copilot.microsoft.com.evil.test').name).toBe('Generic');
  });

  test('normalizes conversation URLs without query or fragment', () => {
    expect(normalizeConversationUrl('https://chatgpt.com/c/1?model=x#bottom')).toBe(
      'https://chatgpt.com/c/1',
    );
  });
});
