import {
  RULE_LIFECYCLE_SCHEMA_VERSION,
  RuleLifecycleError,
  applyRuleTransition,
  currentRuleState,
  parseRuleLedger,
  verifyRuleLedger,
  type RuleLifecycleLedger,
} from '../../src/shared/rule-lifecycle';

const HASH = 'a'.repeat(64);
const RULE_IDS = ['00000000-0000-4000-8000-000000000001'];

function emptyLedger(): RuleLifecycleLedger {
  return { schemaVersion: RULE_LIFECYCLE_SCHEMA_VERSION, records: [] };
}

async function transition(
  ledger: RuleLifecycleLedger,
  action: 'draft' | 'review' | 'approve' | 'publish' | 'retire',
  actor: string,
  at = 1_800_000_000_000,
) {
  return applyRuleTransition(ledger, { bundleHash: HASH, ruleIds: RULE_IDS, action, actor, at });
}

describe('rule lifecycle', () => {
  test('runs draft, review, approve, publish, retire', async () => {
    let ledger = emptyLedger();
    for (const [action, actor] of [
      ['draft', 'alice'],
      ['review', 'bob'],
      ['approve', 'carol'],
      ['publish', 'dave'],
      ['retire', 'eve'],
    ] as const) {
      ledger = (await transition(ledger, action, actor)).ledger;
    }

    expect(currentRuleState(ledger, HASH)).toMatchObject({ state: 'retired', actor: 'eve' });
    await expect(verifyRuleLedger(ledger)).resolves.toEqual([]);
  });

  test('enforces four eyes on review and approval', async () => {
    const drafted = (await transition(emptyLedger(), 'draft', 'alice')).ledger;
    await expect(transition(drafted, 'review', 'alice')).rejects.toThrow(RuleLifecycleError);

    const reviewed = (await transition(drafted, 'review', 'bob')).ledger;
    await expect(transition(reviewed, 'approve', 'alice')).rejects.toThrow(/author/);
    await expect(transition(reviewed, 'approve', 'bob')).rejects.toThrow(/reviewer/);
    await expect(transition(reviewed, 'approve', 'carol')).resolves.toBeDefined();
  });

  test('enforces the state machine', async () => {
    await expect(transition(emptyLedger(), 'publish', 'alice')).rejects.toThrow(/approved/);
    const drafted = (await transition(emptyLedger(), 'draft', 'alice')).ledger;
    await expect(transition(drafted, 'retire', 'bob')).rejects.toThrow(/published/);

    const published = (await transition(
      (await transition(
        (await transition(drafted, 'review', 'bob')).ledger,
        'approve',
        'carol',
      )).ledger,
      'publish',
      'dave',
    )).ledger;
    await expect(transition(published, 'draft', 'eve')).rejects.toThrow(/published/);
  });

  test('rejects invalid actors, rule IDs, and hashes', async () => {
    await expect(applyRuleTransition(emptyLedger(), {
      bundleHash: HASH,
      ruleIds: RULE_IDS,
      action: 'draft',
      actor: 'bad actor',
    })).rejects.toThrow(/actor/);

    await expect(applyRuleTransition(emptyLedger(), {
      bundleHash: 'short',
      ruleIds: RULE_IDS,
      action: 'draft',
      actor: 'alice',
    })).rejects.toThrow(/bundleHash/);

    await expect(applyRuleTransition(emptyLedger(), {
      bundleHash: HASH,
      ruleIds: ['a', 'a'],
      action: 'draft',
      actor: 'alice',
    })).rejects.toThrow(/unique/);
  });

  test('detects a tampered ledger', async () => {
    const ledger = (await transition(emptyLedger(), 'draft', 'alice')).ledger;
    const tampered: RuleLifecycleLedger = {
      ...ledger,
      records: [{ ...ledger.records[0], actor: 'mallory' }],
    };
    const errors = await verifyRuleLedger(tampered);
    expect(errors.join(' ')).toMatch(/hash/);
  });

  test('parses only valid ledgers', async () => {
    const ledger = (await transition(emptyLedger(), 'draft', 'alice')).ledger;
    expect(parseRuleLedger(ledger)).toEqual(ledger);
    expect(() => parseRuleLedger({ schemaVersion: 2, records: [] })).toThrow(RuleLifecycleError);
    expect(() => parseRuleLedger({ schemaVersion: 1, records: [{ ...ledger.records[0], state: 'review' }] })).toThrow(
      /state/,
    );
  });
});
