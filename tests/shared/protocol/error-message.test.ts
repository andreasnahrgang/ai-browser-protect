import { errorMessage } from '../../../src/shared/protocol/error-message';

describe('errorMessage', () => {
  test('uses an Error message without the constructor prefix', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom');
  });

  test('keeps a thrown string as-is', () => {
    expect(errorMessage('network down')).toBe('network down');
  });

  test('stringifies other thrown values', () => {
    expect(errorMessage(42)).toBe('42');
    expect(errorMessage(undefined)).toBe('undefined');
  });

  test('does not repeat a prefix the caller already supplies', () => {
    expect(`Error: ${errorMessage(new Error('timed out'))}`).toBe('Error: timed out');
  });
});
