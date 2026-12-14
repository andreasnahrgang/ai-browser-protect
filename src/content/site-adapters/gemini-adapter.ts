import type { SiteAdapter } from './adapter-interface';
import { insertTextCompat, observeResponseElements } from './adapter-interface';

export class GeminiAdapter implements SiteAdapter {
  readonly name = 'Gemini';

  getInputElement(): HTMLElement | null {
    // Gemini uses a rich text editor with contentEditable
    return (
      document.querySelector<HTMLElement>('.ql-editor[contenteditable="true"]') ||
      document.querySelector<HTMLElement>(
        '[contenteditable="true"][role="textbox"]'
      ) ||
      document.querySelector<HTMLElement>('[contenteditable="true"]')
    );
  }

  getResponseElements(): HTMLElement[] {
    // Gemini model responses
    return Array.from(
      document.querySelectorAll<HTMLElement>(
        'message-content.model-response-text, .model-response-text'
      )
    );
  }

  getUserMessageElements(): HTMLElement[] {
    return Array.from(
      document.querySelectorAll<HTMLElement>('user-query, .user-query-container')
    );
  }

  insertText(element: HTMLElement, text: string): void {
    insertTextCompat(element, text);
  }

  observeResponses(callback: (element: HTMLElement) => void): MutationObserver {
    return observeResponseElements(() => this.getResponseElements(), callback);
  }
}
