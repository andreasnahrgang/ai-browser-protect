import { throwIfAborted } from '../../../src/shared/detection/abort';

describe('throwIfAborted', () => {
  test('does nothing without an aborted signal', () => {
    expect(() => throwIfAborted()).not.toThrow();
    expect(() => throwIfAborted(new AbortController().signal)).not.toThrow();
  });

  test('throws an AbortError once the signal is aborted', () => {
    const controller = new AbortController();
    controller.abort();

    try {
      throwIfAborted(controller.signal);
      throw new Error('expected throwIfAborted to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(DOMException);
      expect((error as DOMException).name).toBe('AbortError');
      expect((error as Error).message).toBe('Detection canceled');
    }
  });
});
