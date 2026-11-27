import { SelectorAdapter } from './selector-adapter';

export class MistralAdapter extends SelectorAdapter {
  constructor() {
    super(
      'Mistral',
      [
        'textarea',
        '[contenteditable="true"][role="textbox"]',
        '[contenteditable="true"]',
      ],
      ['[data-message-author-role="assistant"]', '[data-testid="assistant-message"]', '.markdown'],
      ['[data-message-author-role="user"]', '[data-testid="user-message"]'],
    );
  }
}
