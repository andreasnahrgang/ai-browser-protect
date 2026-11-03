import {
  buildConversationScope,
  emptyScope,
  type ScopeSources,
} from '../../../src/shared/detection/conversation-scope';
import {
  emptyVaultData,
  type IdentityRecord,
  type IdentityVaultData,
} from '../../../src/shared/persistence/identity-vault';
import type { EntityType } from '../../../src/shared/protocol/entity-types';

/**
 * The scope is what may be resolved on a page. Its job is precision: token
 * matching is loose enough to survive a model returning `person 7`, and that
 * tolerance has to be aimed at a candidate set small enough not to claim
 * ordinary words.
 */
function vaultRecord(
  placeholder: string,
  originalText: string,
  options: { synthetic?: string; entityType?: EntityType } = {},
): IdentityRecord {
  return {
    id: `id-${placeholder}`,
    originalText,
    normalizedKey: originalText.toLowerCase(),
    entityType: options.entityType ?? 'PERSON',
    placeholder,
    syntheticValue: options.synthetic ?? '',
    replacementMode: 'placeholder',
    pinned: false,
    createdAt: 0,
    updatedAt: 0,
    lastSeenAt: 0,
    usageCount: 1,
  };
}

function vaultWith(...records: IdentityRecord[]): IdentityVaultData {
  return { ...emptyVaultData(), records };
}

function sources(overrides: Partial<ScopeSources> = {}): ScopeSources {
  return {
    recordTokens: [],
    recordOriginals: {},
    ledger: {},
    observed: [],
    vault: emptyVaultData(),
    vaultEnabled: true,
    ...overrides,
  };
}

describe('the union of the three sources', () => {
  test('resolves a token filed under this conversation, through the vault', () => {
    const scope = buildConversationScope(
      sources({
        recordTokens: ['[PERSON_7]'],
        vault: vaultWith(vaultRecord('[PERSON_7]', 'Peter Mayer')),
      }),
    );

    expect(scope.resolve('Ask [PERSON_7] about it.').deAnonText).toBe('Ask Peter Mayer about it.');
  });

  test('resolves a token this tab emitted before anything was filed', () => {
    // The first message of a conversation: nothing is on record yet.
    const scope = buildConversationScope(
      sources({
        ledger: { '[PERSON_7]': 'Peter Mayer' },
      }),
    );

    expect(scope.resolve('Ask [PERSON_7].').deAnonText).toBe('Ask Peter Mayer.');
  });

  test('resolves a token seen unaltered on the page with no record at all', () => {
    // The failure floor: no record, no ledger, no site knowledge.
    const scope = buildConversationScope(
      sources({
        observed: ['[PERSON_7]'],
        vault: vaultWith(vaultRecord('[PERSON_7]', 'Peter Mayer')),
      }),
    );

    expect(scope.resolve('Ask [PERSON_7].').deAnonText).toBe('Ask Peter Mayer.');
  });

  test('resolves a record written by an earlier version from the record itself', () => {
    const scope = buildConversationScope(
      sources({
        recordOriginals: { '[PERSON_7]': 'Peter Mayer' },
        vaultEnabled: false,
      }),
    );

    expect(scope.resolve('Ask [PERSON_7].').deAnonText).toBe('Ask Peter Mayer.');
  });

  test('resolves nothing for a filed token the vault cannot supply an original for', () => {
    const scope = buildConversationScope(
      sources({
        recordTokens: ['[PERSON_7]'],
        vault: emptyVaultData(),
      }),
    );

    expect(scope.size).toBe(0);
    expect(scope.resolve('Ask [PERSON_7].').deAnonText).toBe('Ask [PERSON_7].');
  });

  test('leaves a token the vault has never issued alone', () => {
    const scope = buildConversationScope(
      sources({
        recordTokens: ['[PERSON_7]'],
        observed: ['[PERSON_8]'],
        vault: vaultWith(vaultRecord('[PERSON_7]', 'Peter Mayer')),
      }),
    );

    expect(scope.has('[PERSON_8]')).toBe(false);
    expect(scope.resolve('[PERSON_8] stays put.').deAnonText).toBe('[PERSON_8] stays put.');
  });

  test('admits both forms of a record so either may be echoed back', () => {
    const scope = buildConversationScope(
      sources({
        recordTokens: ['[PERSON_7]'],
        vault: vaultWith(vaultRecord('[PERSON_7]', 'Peter Mayer', { synthetic: 'Jordan Park' })),
      }),
    );

    expect(scope.resolve('Jordan Park replied.').deAnonText).toBe('Peter Mayer replied.');
  });
});

describe('tolerance is bought with evidence', () => {
  test('resolves a mangled token when the conversation is on record', () => {
    const scope = buildConversationScope(
      sources({
        recordTokens: ['[PERSON_7]'],
        vault: vaultWith(vaultRecord('[PERSON_7]', 'Peter Mayer')),
      }),
    );

    expect(scope.resolve('Ask person 7 about it.').deAnonText).toBe('Ask Peter Mayer about it.');
  });

  test('resolves a mangled token this tab emitted', () => {
    const scope = buildConversationScope(
      sources({
        ledger: { '[PERSON_7]': 'Peter Mayer' },
      }),
    );

    expect(scope.resolve('Ask PERSON 7.').deAnonText).toBe('Ask Peter Mayer.');
  });

  test('refuses a mangled form of a token admitted only by observation', () => {
    // Seeing `[PERSON_7]` on the page says nothing about `person 7` further
    // down being the same thing rather than ordinary prose.
    const scope = buildConversationScope(
      sources({
        observed: ['[PERSON_7]'],
        vault: vaultWith(vaultRecord('[PERSON_7]', 'Peter Mayer')),
      }),
    );

    expect(scope.resolve('Ask person 7 about it.').deAnonText).toBe('Ask person 7 about it.');
    expect(scope.resolve('Ask [PERSON_7] about it.').deAnonText).toBe('Ask Peter Mayer about it.');
  });

  test('keeps tolerance for a token that is both on record and observed', () => {
    const scope = buildConversationScope(
      sources({
        recordTokens: ['[PERSON_7]'],
        observed: ['[PERSON_7]'],
        vault: vaultWith(vaultRecord('[PERSON_7]', 'Peter Mayer')),
      }),
    );

    expect(scope.resolve('Ask person 7.').deAnonText).toBe('Ask Peter Mayer.');
  });
});

describe('cheap pre-gate', () => {
  test('rules out text that cannot contain anything resolvable', () => {
    const scope = buildConversationScope(
      sources({
        ledger: { '[PERSON_7]': 'Peter Mayer' },
      }),
    );

    expect(scope.mightResolve('Nothing of interest here.')).toBe(false);
    expect(scope.mightResolve('Ask [PERSON_7].')).toBe(true);
  });

  test('notices a synthetic stand-in, which carries no token shape', () => {
    const scope = buildConversationScope(
      sources({
        recordTokens: ['[PERSON_7]'],
        vault: vaultWith(vaultRecord('[PERSON_7]', 'Peter Mayer', { synthetic: 'Jordan Park' })),
      }),
    );

    expect(scope.mightResolve('Jordan Park replied.')).toBe(true);
  });
});

describe('emptyScope', () => {
  test('resolves nothing and says so', () => {
    const scope = emptyScope();

    expect(scope.size).toBe(0);
    expect(scope.has('[PERSON_1]')).toBe(false);
    expect(scope.mightResolve('[PERSON_1]')).toBe(false);
    expect(scope.resolve('[PERSON_1]')).toEqual({ matches: [], deAnonText: '[PERSON_1]' });
  });
});

// The gate behavior of the deleted `hasReversibleContent`, ported
// onto `mightResolve`. The old function ran a full tolerant variant scan on
// the vault's placeholders; the pre-gate is deliberately cheaper (shape
// heuristic + literal synthetic check) and answers "maybe" instead — which is
// what the banner-attach path re-checks anyway.
describe('mightResolve — vault-only scope (ported from de-anonymizer)', () => {
  test('treats uppercased and lowercased mangled shapes as candidates', () => {
    const vault = vaultWith(vaultRecord('[PERSON_1]', 'Alice'));
    const scope = buildConversationScope(sources({ recordTokens: ['[PERSON_1]'], vault }));

    expect(scope.mightResolve('PERSON 1 said hi')).toBe(true);
    expect(scope.mightResolve('person_1 said hi')).toBe(true);
    expect(scope.mightResolve('Nothing here')).toBe(false);
  });

  test('notices a synthetic value literally, without a shape', () => {
    const vault = vaultWith(vaultRecord('[PERSON_1]', 'Alice', { synthetic: 'Riley Cooper' }));
    const scope = buildConversationScope(sources({ recordTokens: ['[PERSON_1]'], vault }));

    expect(scope.mightResolve('Hi Riley Cooper')).toBe(true);
    // Coarse literal check: substring is enough at this stage; whole-word
    // evaluation happens in resolve.
    expect(scope.mightResolve('Not exactly RileyCooper')).toBe(false);
  });
});
