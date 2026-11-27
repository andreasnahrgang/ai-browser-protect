import type { SiteAdapter } from './adapter-interface';
import { insertTextCompat } from './adapter-interface';

/**
 * Small selector-driven adapter for chat sites whose composer and response
 * containers are stable enough to describe declaratively. The generic
 * fallback still protects the page if a vendor redesign breaks a selector.
 */
export class SelectorAdapter implements SiteAdapter {
  constructor(
    readonly name: string,
    private readonly inputSelectors: readonly string[],
    private readonly responseSelectors: readonly string[],
    private readonly userMessageSelectors: readonly string[] = [],
  ) {}

  getInputElement(): HTMLElement | null {
    for (const selector of this.inputSelectors) {
      const element = document.querySelector<HTMLElement>(selector);
      if (element) return element;
    }
    return null;
  }

  getResponseElements(): HTMLElement[] {
    const seen = new Set<HTMLElement>();
    for (const selector of this.responseSelectors) {
      for (const element of document.querySelectorAll<HTMLElement>(selector)) seen.add(element);
    }
    return [...seen];
  }

  getUserMessageElements(): HTMLElement[] {
    const seen = new Set<HTMLElement>();
    for (const selector of this.userMessageSelectors) {
      for (const element of document.querySelectorAll<HTMLElement>(selector)) seen.add(element);
    }
    return [...seen];
  }

  insertText(element: HTMLElement, text: string): void {
    insertTextCompat(element, text);
  }

  observeResponses(callback: (element: HTMLElement) => void): MutationObserver {
    const container = document.querySelector('main') || document.body;
    const seen = new WeakSet<HTMLElement>();
    const observer = new MutationObserver(() => {
      for (const element of this.getResponseElements()) {
        if (!seen.has(element)) {
          seen.add(element);
          callback(element);
        }
      }
    });
    observer.observe(container, { childList: true, subtree: true });
    return observer;
  }
}
