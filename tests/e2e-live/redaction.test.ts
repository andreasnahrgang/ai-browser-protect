import { redactBounded } from '../../e2e/live/harness/redaction';

describe('redactBounded', () => {
  test('collapses newlines into single spaces', () => {
    expect(redactBounded('line one\r\nline two\nline three\rline four', [], 200)).toBe(
      'line one line two line three line four',
    );
  });

  test('redacts a sensitive value at the start and the end', () => {
    const result = redactBounded('Alice said hi to Alice', ['Alice'], 200);

    expect(result).toBe('[redacted] said hi to [redacted]');
  });

  test('ignores an empty sensitive entry instead of redacting every boundary', () => {
    expect(redactBounded('keep this text', [''], 200)).toBe('keep this text');
  });

  test('truncates the redacted result to the maximum length', () => {
    expect(redactBounded('abcdefgh', [], 5)).toBe('abcde');
    expect(redactBounded('secret value here', ['secret'], 9)).toBe('[redacted');
  });
});
