import type { SiteAdapter } from './site-adapter';
import { observeNewResponses } from './site-adapter';
import { ChatGptAdapter } from './chatgpt-adapter';
import { GenericAdapter } from './generic-adapter';

/** Everything a site adapter needs when only its selectors differ. */
export interface SelectorAdapterConfig {
  name: string;
  /** Tried in order; the first selector that matches wins. */
  inputSelectors: readonly string[];
  responseSelector: string;
  userMessageSelector: string;
}

export function createSelectorAdapter(config: SelectorAdapterConfig): SiteAdapter {
  const getResponseElements = (): HTMLElement[] =>
    Array.from(document.querySelectorAll<HTMLElement>(config.responseSelector));

  return {
    name: config.name,
    getInputElement: () => {
      for (const selector of config.inputSelectors) {
        const element = document.querySelector<HTMLElement>(selector);
        if (element) return element;
      }
      return null;
    },
    getResponseElements,
    getUserMessageElements: () =>
      Array.from(document.querySelectorAll<HTMLElement>(config.userMessageSelector)),
    observeResponses: (callback) => observeNewResponses(getResponseElements, callback),
  };
}

export const CLAUDE_ADAPTER_CONFIG: SelectorAdapterConfig = {
  name: 'Claude',
  inputSelectors: [
    '[contenteditable="true"][role="textbox"]',
    'fieldset [contenteditable="true"]',
    '[contenteditable="true"]',
  ],
  // Claude.ai assistant messages — streaming wrapper plus the message itself.
  responseSelector: '[data-is-streaming], .font-claude-message',
  userMessageSelector: '[data-testid="user-message"], .font-user-message',
};

export const GEMINI_ADAPTER_CONFIG: SelectorAdapterConfig = {
  name: 'Gemini',
  inputSelectors: [
    // Gemini's rich text editor.
    '.ql-editor[contenteditable="true"]',
    '[contenteditable="true"][role="textbox"]',
    '[contenteditable="true"]',
  ],
  responseSelector: 'message-content.model-response-text, .model-response-text',
  userMessageSelector: 'user-query, .user-query-container',
};

const SELECTOR_ADAPTERS: ReadonlyArray<{
  hosts: readonly string[];
  config: SelectorAdapterConfig;
}> = [
  { hosts: ['claude.ai'], config: CLAUDE_ADAPTER_CONFIG },
  { hosts: ['gemini.google.com'], config: GEMINI_ADAPTER_CONFIG },
];

const CHATGPT_HOSTS = ['chatgpt.com', 'chat.openai.com'] as const;

/**
 * Every hostname the registry claims. Exported so the release checks can prove
 * the manifest, curated defaults and adapters all describe the same site set:
 * a site injected by the manifest but unknown here would run without a
 * site-specific adapter, and one curated here but absent from the manifest
 * would never receive the content script.
 */
export const SITE_ADAPTER_HOSTS: readonly string[] = [
  ...CHATGPT_HOSTS,
  ...SELECTOR_ADAPTERS.flatMap((entry) => entry.hosts),
];

const matchesHost = (hostname: string, host: string): boolean =>
  hostname === host || hostname.endsWith(`.${host}`);

/**
 * Pick the adapter for a hostname. The single registry for "which sites are
 * supported and which adapter serves each": ChatGPT's bespoke DOM handling,
 * the selector-driven sites, and the generic fallback all resolve here.
 */
export function selectSiteAdapter(hostname: string): SiteAdapter {
  if (CHATGPT_HOSTS.some((host) => matchesHost(hostname, host))) {
    return new ChatGptAdapter();
  }
  const entry = SELECTOR_ADAPTERS.find((candidate) =>
    candidate.hosts.some((host) => matchesHost(hostname, host)),
  );
  return entry ? createSelectorAdapter(entry.config) : new GenericAdapter();
}
