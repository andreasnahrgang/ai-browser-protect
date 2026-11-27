import type { SiteAdapter } from './site-adapters/adapter-interface';
import { ChatGptAdapter } from './site-adapters/chatgpt-adapter';
import { ClaudeAdapter } from './site-adapters/claude-adapter';
import { GeminiAdapter } from './site-adapters/gemini-adapter';
import { GenericAdapter } from './site-adapters/generic-adapter';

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
  return new GenericAdapter();
}

/** Conversation identity: everything before the query string and fragment. */
export function normalizeConversationUrl(href: string): string {
  return href.split('?')[0].split('#')[0];
}
