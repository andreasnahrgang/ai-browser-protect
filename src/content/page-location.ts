import type { SiteAdapter } from './site-adapters/adapter-interface';
import { ChatGptAdapter } from './site-adapters/chatgpt-adapter';
import { ClaudeAdapter } from './site-adapters/claude-adapter';
import { CopilotAdapter } from './site-adapters/copilot-adapter';
import { DeepSeekAdapter } from './site-adapters/deepseek-adapter';
import { GeminiAdapter } from './site-adapters/gemini-adapter';
import { GenericAdapter } from './site-adapters/generic-adapter';
import { MistralAdapter } from './site-adapters/mistral-adapter';
import { PerplexityAdapter } from './site-adapters/perplexity-adapter';

/** The adapter for the site this page belongs to. */
export function selectAdapter(hostname: string): SiteAdapter {
  // Exact hosts only. The manifest injects on these origins; a policy custom
  // host that happens to contain a vendor name must fall back to Generic.
  if (hostname === 'chatgpt.com' || hostname === 'chat.openai.com') {
    return new ChatGptAdapter();
  }
  if (hostname === 'claude.ai') {
    return new ClaudeAdapter();
  }
  if (hostname === 'gemini.google.com') {
    return new GeminiAdapter();
  }
  if (hostname === 'copilot.microsoft.com') {
    return new CopilotAdapter();
  }
  if (hostname === 'perplexity.ai' || hostname === 'www.perplexity.ai') {
    return new PerplexityAdapter();
  }
  if (hostname === 'chat.mistral.ai') {
    return new MistralAdapter();
  }
  if (hostname === 'chat.deepseek.com') {
    return new DeepSeekAdapter();
  }
  return new GenericAdapter();
}

/** Conversation identity: everything before the query string and fragment. */
export function normalizeConversationUrl(href: string): string {
  return href.split('?')[0].split('#')[0];
}
