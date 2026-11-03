import { makePreviewResolverFactory } from '../../../src/content/session/content-session-decisions';
import { EntityMap } from '../../../src/shared/detection/placeholder/entity-map';
import {
  allocateReplacement,
  emptyVaultData,
  type IdentityRecord,
  type IdentityVaultData,
} from '../../../src/shared/persistence/identity-vault';
import type { PiiSpan } from '../../../src/shared/protocol/message-types';
import type { EntityType } from '../../../src/shared/protocol/entity-types';

const span = (text: string, entityType: EntityType = 'PERSON'): PiiSpan => ({
  start: 0,
  end: text.length,
  entity_type: entityType,
  score: 0.99,
  text,
  source: 'manual',
});

function record(overrides: Partial<IdentityRecord>): IdentityRecord {
  return {
    id: 'rec-1',
    originalText: 'Ada Lovelace',
    normalizedKey: 'ada lovelace',
    entityType: 'PERSON',
    placeholder: '[PERSON_1]',
    syntheticValue: '',
    replacementMode: 'placeholder',
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    lastSeenAt: 1,
    usageCount: 1,
    ...overrides,
  };
}

function vaultWith(records: IdentityRecord[], counters: IdentityVaultData['counters'] = {}) {
  return { ...emptyVaultData(), records, counters };
}

describe('makePreviewResolverFactory — legacy EntityMap mode', () => {
  test('uses typed placeholders, dedupes by exact text, and does not mutate the map', () => {
    const map = new EntityMap();
    const resolve = makePreviewResolverFactory(null, map, 'synthetic')();

    expect(resolve(span('Ada'))).toBe('[PERSON_1]');
    expect(resolve(span('Ada'))).toBe('[PERSON_1]');
    expect(resolve(span('ada'))).toBe('[PERSON_2]');
    expect(resolve(span('ada@example.com', 'EMAIL'))).toBe('[EMAIL_1]');

    expect(map.size).toBe(0);
    expect(map.countersSnapshot()).toEqual({});
  });

  test('continues from the EntityMap counters the conversation already holds', () => {
    const map = new EntityMap();
    expect(map.add(span('Ada'))).toBe('[PERSON_1]');

    const resolve = makePreviewResolverFactory(null, map, 'placeholder')();
    expect(resolve(span('Grace'))).toBe('[PERSON_2]');
    expect(map.countersSnapshot()).toEqual({ PERSON: 1 });
  });

  test('each factory call starts a fresh pass from the same snapshot', () => {
    const map = new EntityMap();
    const factory = makePreviewResolverFactory(null, map, 'placeholder');
    const first = factory();
    const second = factory();

    expect(first(span('Ada'))).toBe('[PERSON_1]');
    expect(second(span('Ada'))).toBe('[PERSON_1]');
  });
});

describe('makePreviewResolverFactory — identity vault mode', () => {
  test('reuses the replacement mode stored on an existing record', () => {
    const vault = vaultWith([
      record({ replacementMode: 'synthetic', syntheticValue: 'Jordan Park' }),
      record({
        id: 'rec-2',
        originalText: 'ACME',
        normalizedKey: 'acme',
        entityType: 'ORGANIZATION',
        placeholder: '[ORGANIZATION_4]',
        replacementMode: 'placeholder',
        syntheticValue: '',
      }),
    ]);
    const resolve = makePreviewResolverFactory(vault, new EntityMap(), 'placeholder')();

    expect(resolve(span('ADA LOVELACE'))).toBe('Jordan Park');
    expect(resolve(span('Acme', 'ORGANIZATION'))).toBe('[ORGANIZATION_4]');
  });

  test('allocates new identities with the default mode and vault counters', () => {
    const vault = vaultWith([], { PERSON: 2 });
    const resolve = makePreviewResolverFactory(vault, new EntityMap(), 'synthetic')();
    const expected = allocateReplacement({ PERSON: 2 }, 'PERSON', 'synthetic').emitted;

    const first = resolve(span('Ada Lovelace'));
    expect(first).toBe(expected);
    // Dedupe key is type + normalised text, so whitespace/case variants share
    // one preview replacement.
    expect(resolve(span('  ada   lovelace '))).toBe(first);
    expect(resolve(span('ada@example.com', 'EMAIL'))).toBe(
      allocateReplacement({}, 'EMAIL', 'synthetic').emitted,
    );
    expect(vault.counters).toEqual({ PERSON: 2 });
  });

  test('falls back to placeholders when the default mode is placeholder', () => {
    const resolve = makePreviewResolverFactory(vaultWith([]), new EntityMap(), 'placeholder')();

    expect(resolve(span('Ada'))).toBe('[PERSON_1]');
    expect(resolve(span('Grace'))).toBe('[PERSON_2]');
  });
});
