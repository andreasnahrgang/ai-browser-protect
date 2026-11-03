import type { SiteAdapter } from './site-adapter';

/**
 * Generic fallback adapter that uses common attribute selectors.
 * Used when no site-specific adapter matches the current hostname.
 *
 * It deliberately omits `observeResponses`: without a site-specific
 * selector it cannot distinguish AI responses from anything else, so a
 * document-wide observer would only burn cycles to deliver nothing.
 */
export class GenericAdapter implements SiteAdapter {
  readonly name = 'Generic';

  getInputElement(): HTMLElement | null {
    return (
      document.querySelector<HTMLElement>('[contenteditable="true"][role="textbox"]') ||
      document.querySelector<HTMLElement>('[contenteditable="true"]') ||
      document.querySelector<HTMLElement>('textarea')
    );
  }

  getResponseElements(): HTMLElement[] {
    // No reliable generic selector for AI responses
    return [];
  }
}
