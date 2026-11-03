import {
  describeLoadFailureProblem,
  isLoadFailure,
} from '../../../src/shared/protocol/system-check';

describe('LoadFailure contract', () => {
  test('accepts a complete load failure', () => {
    const failure = { message: 'model download failed', at: 12 };

    expect(describeLoadFailureProblem(failure)).toBeNull();
    expect(isLoadFailure(failure)).toBe(true);
  });

  const malformed: Array<[string, unknown, string]> = [
    ['a non-object', 42, 'load failure must be an object'],
    ['null', null, 'load failure must be an object'],
    ['a non-string message', { message: 7, at: 1 }, 'load failure message must be a string'],
    [
      'a non-numeric timestamp',
      { message: 'x', at: '1' },
      'load failure timestamp must be a finite number',
    ],
    [
      'a non-finite timestamp',
      { message: 'x', at: Number.POSITIVE_INFINITY },
      'load failure timestamp must be a finite number',
    ],
  ];

  test.each(malformed)('rejects %s', (_label, value, problem) => {
    expect(describeLoadFailureProblem(value)).toBe(problem);
    expect(isLoadFailure(value)).toBe(false);
  });
});
