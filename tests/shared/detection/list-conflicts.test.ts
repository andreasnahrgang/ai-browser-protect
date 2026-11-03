import {
  allowlistConflictMessage,
  appendAllowlistEntry,
  findConflictingPattern,
  normalizeListPattern,
} from '../../../src/shared/detection/list-conflicts';
import type { AllowlistEntry, BlocklistEntry } from '../../../src/shared/protocol/settings-types';

function allowEntry(pattern: string): AllowlistEntry {
  return { pattern, scope: 'any', addedAt: 0, source: 'manual' };
}

function blockEntry(pattern: string): BlocklistEntry {
  return { pattern, scope: 'any', addedAt: 0, source: 'manual' };
}

describe('list conflict helpers', () => {
  test('normalizes case and repeated whitespace', () => {
    expect(normalizeListPattern('  Project   Bluebird  ')).toBe('project bluebird');
  });

  test('finds an allowlist conflict case-insensitively', () => {
    expect(findConflictingPattern('project bluebird', [allowEntry('Project Bluebird')])).toBe(
      'Project Bluebird',
    );
  });

  test('finds a blocklist conflict after whitespace normalization', () => {
    expect(findConflictingPattern('Project Bluebird', [blockEntry('Project   Bluebird')])).toBe(
      'Project   Bluebird',
    );
  });

  test('returns null when no conflict exists', () => {
    expect(findConflictingPattern('Project Bluebird', [blockEntry('Project Starling')])).toBeNull();
  });
});

describe('appendAllowlistEntry', () => {
  const lists = {
    allowlist: [allowEntry('Existing')],
    blocklist: [blockEntry('Project Bluebird')],
  };

  test('returns a trimmed entry appended to a new allowlist array', () => {
    const result = appendAllowlistEntry(lists, '  Project Starling  ', 'detection');

    expect(result).toMatchObject({
      status: 'added',
      entry: { pattern: 'Project Starling', scope: 'any', source: 'detection' },
    });
    if (result.status !== 'added') throw new Error('expected an added result');
    expect(result.allowlist).toHaveLength(2);
    expect(result.allowlist[1]).toBe(result.entry);
    expect(result.allowlist).not.toBe(lists.allowlist);
    expect(lists.allowlist).toHaveLength(1);
  });

  test('reports the blocklist conflict case-insensitively without building an entry', () => {
    expect(appendAllowlistEntry(lists, 'project   bluebird', 'manual')).toEqual({
      status: 'conflict',
      conflict: 'Project Bluebird',
    });
  });

  test('rejects blank input', () => {
    expect(appendAllowlistEntry(lists, '   \n ', 'manual')).toEqual({ status: 'empty' });
  });

  test('formats the same conflict sentence for every caller', () => {
    expect(allowlistConflictMessage('Project Bluebird')).toBe(
      '"Project Bluebird" is already on the blocklist. Remove it there before adding it to the allowlist.',
    );
  });
});
