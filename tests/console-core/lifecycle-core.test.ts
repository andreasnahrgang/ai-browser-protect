import {
  RULE_LIFECYCLE_GENESIS,
  RULE_LIFECYCLE_SCHEMA_VERSION,
  RuleLifecycleError,
  applyRuleTransition,
  currentRuleState,
  emptyRuleLedger,
  parseRuleLedger,
  verifyRuleLedger,
  type RuleLifecycleAction,
  type RuleLifecycleLedger,
} from '../../src/console-core/lifecycle-core';

const HASH = 'a'.repeat(64);
const RULE_IDS = ['00000000-0000-4000-8000-000000000001'];
const AT = 1_800_000_000_000;

function transition(
  ledger: RuleLifecycleLedger,
  action: RuleLifecycleAction,
  actor: string,
  at = AT,
) {
  return applyRuleTransition(ledger, { bundleHash: HASH, ruleIds: RULE_IDS, action, actor, at });
}

describe('lifecycle core', () => {
  test('emptyRuleLedger starts an empty ledger at the current schema version', () => {
    expect(emptyRuleLedger()).toEqual({ schemaVersion: RULE_LIFECYCLE_SCHEMA_VERSION, records: [] });
  });

  test('runs draft, review, approve, publish, retire and verifies the chain', async () => {
    let ledger = emptyRuleLedger();
    for (const [action, actor] of [
      ['draft', 'alice'],
      ['review', 'bob'],
      ['approve', 'carol'],
      ['publish', 'dave'],
      ['retire', 'eve'],
    ] as const) {
      const result = await transition(ledger, action, actor);
      expect(result.ledger.records.at(-1)).toBe(result.record);
      ledger = result.ledger;
    }

    expect(currentRuleState(ledger, HASH)).toMatchObject({ state: 'retired', actor: 'eve' });
    expect(currentRuleState(ledger, 'b'.repeat(64))).toBeNull();
    expect(ledger.records[0].prevHash).toBe(RULE_LIFECYCLE_GENESIS);
    await expect(verifyRuleLedger(ledger)).resolves.toEqual([]);
  });

  test('enforces four eyes on review and approval', async () => {
    const drafted = (await transition(emptyRuleLedger(), 'draft', 'alice')).ledger;
    await expect(transition(drafted, 'review', 'alice')).rejects.toThrow(RuleLifecycleError);

    const reviewed = (await transition(drafted, 'review', 'bob')).ledger;
    await expect(transition(reviewed, 'approve', 'alice')).rejects.toThrow(/author/);
    await expect(transition(reviewed, 'approve', 'bob')).rejects.toThrow(/reviewer/);
    await expect(transition(reviewed, 'approve', 'carol')).resolves.toBeDefined();
  });

  test('enforces the state machine', async () => {
    await expect(transition(emptyRuleLedger(), 'publish', 'alice')).rejects.toThrow(/approved/);
    const drafted = (await transition(emptyRuleLedger(), 'draft', 'alice')).ledger;
    await expect(transition(drafted, 'retire', 'bob')).rejects.toThrow(/published/);

    const approved = (await transition(
      (await transition(drafted, 'review', 'bob')).ledger,
      'approve',
      'carol',
    )).ledger;
    const published = (await transition(approved, 'publish', 'dave')).ledger;
    await expect(transition(published, 'draft', 'eve')).rejects.toThrow(/published/);
  });

  test('rejects invalid actors, rule IDs, hashes, and timestamps', async () => {
    await expect(applyRuleTransition(emptyRuleLedger(), {
      bundleHash: HASH,
      ruleIds: RULE_IDS,
      action: 'draft',
      actor: 'bad actor',
    })).rejects.toThrow(/actor/);

    await expect(applyRuleTransition(emptyRuleLedger(), {
      bundleHash: 'short',
      ruleIds: RULE_IDS,
      action: 'draft',
      actor: 'alice',
    })).rejects.toThrow(/bundleHash/);

    await expect(applyRuleTransition(emptyRuleLedger(), {
      bundleHash: HASH,
      ruleIds: ['a', 'a'],
      action: 'draft',
      actor: 'alice',
    })).rejects.toThrow(/unique/);

    await expect(applyRuleTransition(emptyRuleLedger(), {
      bundleHash: HASH,
      ruleIds: RULE_IDS,
      action: 'draft',
      actor: 'alice',
      at: 0,
    })).rejects.toThrow(/at is invalid/);
  });

  test('rejects invalid rule content without echoing it', async () => {
    const sentinel = 'sk-live-SENTINEL-DO-NOT-ECHO';
    await expect(applyRuleTransition(emptyRuleLedger(), {
      bundleHash: HASH,
      ruleIds: [sentinel.repeat(4)],
      action: 'draft',
      actor: 'alice',
    })).rejects.toThrow(/^rule ID is invalid$/);
  });

  test('parses a ledger and rejects foreign schema versions', async () => {
    const ledger = (await transition(emptyRuleLedger(), 'draft', 'alice')).ledger;
    expect(parseRuleLedger(JSON.parse(JSON.stringify(ledger)))).toEqual(ledger);

    expect(() => parseRuleLedger({ schemaVersion: 99, records: [] }))
      .toThrow(/schemaVersion/);
    expect(() => parseRuleLedger({ schemaVersion: RULE_LIFECYCLE_SCHEMA_VERSION, records: {} }))
      .toThrow(/records/);
    expect(() => parseRuleLedger({
      schemaVersion: RULE_LIFECYCLE_SCHEMA_VERSION,
      records: [{ ...ledger.records[0], state: 'approved' }],
    })).toThrow(/state does not match action/);
  });

  test('detects a tampered record and a broken chain', async () => {
    const ledger = (await transition(emptyRuleLedger(), 'draft', 'alice')).ledger;
    const tampered: RuleLifecycleLedger = {
      ...ledger,
      records: [{ ...ledger.records[0], actor: 'mallory' }],
    };
    await expect(verifyRuleLedger(tampered)).resolves.toEqual([
      'record 0: hash does not match the record',
    ]);

    const broken = {
      ...ledger,
      records: [{ ...ledger.records[0], prevHash: 'c'.repeat(64) }],
    };
    const errors = await verifyRuleLedger(broken);
    expect(errors).toContain('record 0: prevHash does not match the previous record');
  });
});
