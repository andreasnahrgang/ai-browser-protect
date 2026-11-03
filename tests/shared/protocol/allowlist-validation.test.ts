import type { AllowlistEntry } from '../../../src/shared/protocol/settings-types';

import {
  describeAllowlistEntryProblem,
  isAllowlistEntry,
} from '../../../src/shared/protocol/allowlist-validation';

const validEntry: AllowlistEntry = {
  pattern: 'Project Falcon',
  scope: 'any',
  addedAt: 1,
  source: 'manual',
};

describe('allowlist entry validation', () => {
  test('accepts entries produced by the allowlist helpers', () => {
    expect(describeAllowlistEntryProblem(validEntry)).toBeNull();
    expect(isAllowlistEntry(validEntry)).toBe(true);
  });

  test.each([
    [null, 'allowlist entry must be an object'],
    [{ ...validEntry, pattern: 7 }, 'pattern must be a string'],
    [{ ...validEntry, pattern: '' }, 'pattern must not be empty'],
    [{ ...validEntry, pattern: '   ' }, 'pattern must not be empty'],
    [{ ...validEntry, scope: 'PERSON' }, "scope must be 'any'"],
    [{ ...validEntry, addedAt: '1' }, 'addedAt must be a number'],
    [{ ...validEntry, source: 'imported' }, "source must be 'manual' or 'detection'"],
  ])('rejects %j', (value, problem) => {
    expect(describeAllowlistEntryProblem(value)).toBe(problem);
    expect(isAllowlistEntry(value)).toBe(false);
  });
});
