import { SelectorAdapter } from './selector-adapter';

export class CopilotAdapter extends SelectorAdapter {
  constructor() {
    super(
      'Copilot',
      [
        '#userInput',
        'textarea[data-testid="composer-input"]',
        '[contenteditable="true"][role="textbox"]',
        '[contenteditable="true"]',
        'textarea',
      ],
      ['[data-content="ai-message"]', '[data-testid="ai-message"]', '.ac-textBlock'],
      ['[data-content="user-message"]', '[data-testid="user-message"]'],
    );
  }
}
