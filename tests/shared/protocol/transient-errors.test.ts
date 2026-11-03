import { isTransientMessagingError } from '../../../src/shared/protocol/transient-errors';

describe('isTransientMessagingError', () => {
  test.each([
    'Could not establish connection. Receiving end does not exist.',
    'message channel closed',
    'The message port closed before a response was received.',
    'Extension context invalidated.',
  ])('treats %s as transient', (message) => {
    expect(isTransientMessagingError(message)).toBe(true);
  });

  test('does not treat a real provider failure as transient', () => {
    expect(isTransientMessagingError('Missing transformer NER assets')).toBe(false);
    expect(isTransientMessagingError('WASM init failed')).toBe(false);
  });
});
