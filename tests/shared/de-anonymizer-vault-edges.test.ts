import {
  deAnonymizeWithVault,
  hasReversibleContent,
} from '../../src/shared/de-anonymizer-vault';
import {
  emptyVaultData,
  type IdentityRecord,
  type IdentityVaultData,
} from '../../src/shared/identity-vault';

function makeRecord(partial: Partial<IdentityRecord>): IdentityRecord {
  return {
    id: partial.id ?? 'id',
    originalText: partial.originalText ?? 'Original',
    normalizedKey: partial.normalizedKey ?? 'original',
    entityType: partial.entityType ?? ('PERSON' as any),
    placeholder: partial.placeholder ?? '[PERSON_1]',
    syntheticValue: partial.syntheticValue ?? '',
    replacementMode: partial.replacementMode ?? 'placeholder',
    pinned: false,
    createdAt: 0,
    updatedAt: 0,
    lastSeenAt: 0,
    usageCount: 0,
  };
}

function vaultWith(records: IdentityRecord[]): IdentityVaultData {
  return { ...emptyVaultData(), records };
}

describe('deAnonymizeWithVault — synthetic edges', () => {
  test('longest synthetic wins regardless of record order', () => {
    const vault = vaultWith([
      makeRecord({
        id: 'short',
        placeholder: '[PERSON_1]',
        syntheticValue: 'Jordan',
        originalText: 'Alice',
      }),
      makeRecord({
        id: 'long',
        placeholder: '[PERSON_2]',
        syntheticValue: 'Jordan Park',
        originalText: 'Bob',
      }),
    ]);

    expect(deAnonymizeWithVault('Met Jordan Park.', vault)).toBe('Met Bob.');
  });

  test('synthetic substitution respects whole-word boundaries', () => {
    const vault = vaultWith([
      makeRecord({ syntheticValue: 'Jordan', originalText: 'Alice' }),
    ]);

    expect(deAnonymizeWithVault('Jordan arrived.', vault)).toBe(
      'Alice arrived.',
    );
    expect(deAnonymizeWithVault('JordanPark arrived.', vault)).toBe(
      'JordanPark arrived.',
    );
  });

  test('synthetic needles are matched literally, not as regexes', () => {
    const vault = vaultWith([
      makeRecord({ syntheticValue: 'a.b', originalText: 'X' }),
    ]);

    expect(deAnonymizeWithVault('a.b and axb', vault)).toBe('X and axb');
  });

  test('both the placeholder and the synthetic of a record resolve', () => {
    const vault = vaultWith([
      makeRecord({
        placeholder: '[PERSON_1]',
        syntheticValue: 'Jordan',
        originalText: 'Alice',
      }),
    ]);

    expect(deAnonymizeWithVault('[PERSON_1] met Jordan', vault)).toBe(
      'Alice met Alice',
    );
  });
});

describe('hasReversibleContent — coarse checks', () => {
  test('synthetic detection is a substring check, not a word-boundary check', () => {
    const vault = vaultWith([
      makeRecord({ syntheticValue: 'Jordan', originalText: 'Alice' }),
    ]);

    expect(hasReversibleContent('xJordanx', vault)).toBe(true);
    expect(hasReversibleContent('Nothing here', vault)).toBe(false);
  });

  test('flags mangled placeholder variants', () => {
    const vault = vaultWith([makeRecord({ placeholder: '[PERSON_1]' })]);

    expect(hasReversibleContent('PERSON 1 said hi', vault)).toBe(true);
    expect(hasReversibleContent('person_1 said hi', vault)).toBe(true);
  });
});
