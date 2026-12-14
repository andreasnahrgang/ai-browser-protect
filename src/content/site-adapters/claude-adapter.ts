import type { SiteAdapter } from './adapter-interface';
import { insertTextCompat, observeResponseElements } from './adapter-interface';

export class ClaudeAdapter implements SiteAdapter {
  readonly name = 'Claude';

  getInputElement(): HTMLElement | null {
    return (
      document.querySelector<HTMLElement>(
        '[contenteditable="true"][role="textbox"]'
      ) ||
      document.querySelector<HTMLElement>(
        'fieldset [contenteditable="true"]'
      ) ||
      document.querySelector<HTMLElement>('[contenteditable="true"]')
    );
  }

  getResponseElements(): HTMLElement[] {
    // Claude.ai assistant messages — look for response containers
    return Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-is-streaming], .font-claude-message'
      )
    );
  }

  getUserMessageElements(): HTMLElement[] {
    return Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-testid="user-message"], .font-user-message'
      )
    );
  }

  insertText(element: HTMLElement, text: string): void {
    insertTextCompat(element, text);
  }

  observeResponses(callback: (element: HTMLElement) => void): MutationObserver {
    return observeResponseElements(() => this.getResponseElements(), callback);
  }
}
