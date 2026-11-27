import { SelectorAdapter } from './selector-adapter';

export class DeepSeekAdapter extends SelectorAdapter {
  constructor() {
    super(
      'DeepSeek',
      [
        'textarea',
        '[contenteditable="true"][role="textbox"]',
        '[contenteditable="true"]',
      ],
      ['[data-role="assistant"]', '.ds-markdown', '[data-message-author-role="assistant"]'],
      ['[data-role="user"]', '[data-message-author-role="user"]'],
    );
  }
}
