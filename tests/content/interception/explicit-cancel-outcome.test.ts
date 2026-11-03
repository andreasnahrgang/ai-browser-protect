/**
 * @jest-environment jsdom
 */

import type { ExplicitCancelOutcomeDeps } from '../../../src/content/interception/explicit-cancel-outcome';
import { applyExplicitCancelOutcome } from '../../../src/content/interception/explicit-cancel-outcome';

function makeCancelDeps(
  overrides: Partial<ExplicitCancelOutcomeDeps> = {},
): ExplicitCancelOutcomeDeps {
  return {
    insertText: jest.fn(),
    discardPendingPaste: jest.fn(),
    ...overrides,
  };
}

describe('applyExplicitCancelOutcome', () => {
  test('paste-original inserts the original text and keeps the slot', () => {
    const deps = makeCancelDeps();

    expect(applyExplicitCancelOutcome('paste-original', 'Jane Doe', deps)).toBe('pasted-original');
    expect(deps.insertText).toHaveBeenCalledWith('Jane Doe');
    expect(deps.discardPendingPaste).not.toHaveBeenCalled();
  });

  test('drop discards the pending paste and inserts nothing', () => {
    const deps = makeCancelDeps();

    expect(applyExplicitCancelOutcome('drop', 'Jane Doe', deps)).toBe('discarded');
    expect(deps.insertText).not.toHaveBeenCalled();
    expect(deps.discardPendingPaste).toHaveBeenCalledTimes(1);
  });
});
