import { SelectorAdapter } from './selector-adapter';

export class PerplexityAdapter extends SelectorAdapter {
  constructor() {
    super(
      'Perplexity',
      [
        'textarea[placeholder]',
        'textarea',
        '[contenteditable="true"][role="textbox"]',
        '[contenteditable="true"]',
      ],
      ['[data-testid="answer"]', '.prose'],
      ['[data-testid="user-query"]', '.whitespace-pre-wrap'],
    );
  }
}
