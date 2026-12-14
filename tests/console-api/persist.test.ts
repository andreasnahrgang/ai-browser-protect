import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileAuditHook, type AuditEntry } from '../../src/console-api/audit';
import {
  FILE_LOCK_TIMEOUT_MS,
  LEDGER_FILE_NAME,
  FileLockError,
  createLedgerStore,
  type LedgerStore,
} from '../../src/console-api/persist';
import {
  applyRuleTransition,
  emptyRuleLedger,
  type RuleLifecycleLedger,
  type RuleTransitionInput,
} from '../../src/console-core/lifecycle-core';

const BUNDLE_HASH = 'a'.repeat(64);

const dirs: string[] = [];

function newDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pg-console-persist-'));
  dirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** Apply one real transition and persist exactly the record it produced. */
async function appendTransition(
  store: LedgerStore,
  ledger: RuleLifecycleLedger,
  input: RuleTransitionInput,
): Promise<RuleLifecycleLedger> {
  const { record } = await applyRuleTransition(ledger, input);
  return store.append(record);
}

function emptyLedger(): RuleLifecycleLedger {
  return emptyRuleLedger();
}

async function _fourEyes(store: LedgerStore): Promise<RuleLifecycleLedger> {
  let ledger = emptyLedger();
  for (const [actor, action] of [
    ['bob', 'draft'],
    ['alice', 'review'],
    ['carol', 'approve'],
    ['dave', 'publish'],
  ] as const) {
    ledger = await appendTransition(store, ledger, {
      bundleHash: BUNDLE_HASH,
      ruleIds: ['rule-1'],
      action,
      actor,
      at: 1_800_000_000_000 + ledger.records.length,
    });
  }
  return ledger;
}

function auditEntry(actor: string, at: number): AuditEntry {
  return {
    at,
    actor,
    action: 'policy.read',
    decision: 'allow',
    reason: 'ok',
    route: 'GET /api/fleet',
  };
}

describe('console API ledger persistence', () => {
  test('survives a restart and accepts a write from a second instance', async () => {
    const dir = newDir();
    const first = createLedgerStore(dir);

    const drafted = await appendTransition(first, emptyLedger(), {
      bundleHash: BUNDLE_HASH,
      ruleIds: ['rule-1'],
      action: 'draft',
      actor: 'bob',
      at: 1,
    });
    const reviewed = await appendTransition(first, drafted, {
      bundleHash: BUNDLE_HASH,
      ruleIds: ['rule-1'],
      action: 'review',
      actor: 'alice',
      at: 2,
    });

    // New process, same directory.
    const second = createLedgerStore(dir);
    expect(second.read().records.map((record) => record.actor)).toEqual(['bob', 'alice']);

    const approved = await appendTransition(second, reviewed, {
      bundleHash: BUNDLE_HASH,
      ruleIds: ['rule-1'],
      action: 'approve',
      actor: 'carol',
      at: 3,
    });
    expect(approved.records).toHaveLength(3);

    // The first instance sees the third record on its next read, not from boot.
    expect(first.read().records.map((record) => record.actor)).toEqual(['bob', 'alice', 'carol']);
    expect(readFileSync(join(dir, LEDGER_FILE_NAME), 'utf8').trim().split('\n')).toHaveLength(3);
  });

  test('a stale writer cannot fork the hash chain', async () => {
    const dir = newDir();
    const store = createLedgerStore(dir);
    const drafted = await appendTransition(store, emptyLedger(), {
      bundleHash: BUNDLE_HASH,
      ruleIds: ['rule-1'],
      action: 'draft',
      actor: 'bob',
      at: 1,
    });

    // Both instances start from the same history; the second append wins.
    const stale = store.read();
    const fresh = store.read();
    await appendTransition(store, fresh, {
      bundleHash: BUNDLE_HASH,
      ruleIds: ['rule-1'],
      action: 'review',
      actor: 'alice',
      at: 2,
    });

    const conflict = await applyRuleTransition(stale, {
      bundleHash: BUNDLE_HASH,
      ruleIds: ['rule-1'],
      action: 'review',
      actor: 'mallory',
      at: 3,
    });
    expect(stale.records).toHaveLength(drafted.records.length);
    expect(() => store.append(conflict.record)).toThrow('ledger-conflict');
  });

  test('fails closed while the lock is held and writes after it is released', async () => {
    const dir = newDir();
    const store = createLedgerStore(dir);
    const { record } = await applyRuleTransition(emptyLedger(), {
      bundleHash: BUNDLE_HASH,
      ruleIds: ['rule-1'],
      action: 'draft',
      actor: 'bob',
      at: 1,
    });

    const lockPath = join(dir, `${LEDGER_FILE_NAME}.lock`);
    const fd = openSync(lockPath, 'wx');
    try {
      const started = Date.now();
      expect(() => store.append(record)).toThrow(FileLockError);
      // It retried instead of returning instantly.
      expect(Date.now() - started).toBeGreaterThanOrEqual(FILE_LOCK_TIMEOUT_MS - 5);
      expect(() => store.read()).toThrow(FileLockError);
    } finally {
      closeSync(fd);
      unlinkSync(lockPath);
    }

    expect(store.append(record).records).toHaveLength(1);
  });

  test('isolates a corrupt line instead of dropping the trail', async () => {
    const dir = newDir();
    const store = createLedgerStore(dir);
    const { record: draft } = await applyRuleTransition(emptyLedger(), {
      bundleHash: BUNDLE_HASH,
      ruleIds: ['rule-1'],
      action: 'draft',
      actor: 'bob',
      at: 1,
    });
    const { record: review } = await applyRuleTransition(
      { schemaVersion: 1, records: [draft] },
      { bundleHash: BUNDLE_HASH, ruleIds: ['rule-1'], action: 'review', actor: 'alice', at: 2 },
    );

    const path = join(dir, LEDGER_FILE_NAME);
    writeFileSync(
      path,
      [
        JSON.stringify(draft),
        'truncated {',
        JSON.stringify({ schemaVersion: 1, bogus: true }),
        JSON.stringify(review),
      ].join('\n') + '\n',
    );

    expect(store.read().records.map((record) => record.actor)).toEqual(['bob', 'alice']);
    expect(readFileSync(path, 'utf8').trim().split('\n')).toHaveLength(2);
    expect(readFileSync(`${path}.corrupt`, 'utf8').trim().split('\n')).toHaveLength(2);
  });
});

describe('console API audit persistence', () => {
  test('survives a restart and keeps the ring limit', () => {
    const dir = newDir();
    const first = createFileAuditHook({ directory: dir, limit: 2 });
    first.record(auditEntry('alice', 1));
    first.record(auditEntry('bob', 2));

    const second = createFileAuditHook({ directory: dir, limit: 2 });
    expect(second.entries().map((entry) => entry.actor)).toEqual(['alice', 'bob']);

    second.record(auditEntry('carol', 3));
    const third = createFileAuditHook({ directory: dir, limit: 2 });
    expect(third.entries().map((entry) => entry.actor)).toEqual(['bob', 'carol']);
    expect(third.entries().map((entry) => entry.at)).toEqual([2, 3]);
  });

  test('keeps metadata only and quarantines a corrupt line', () => {
    const dir = newDir();
    const hook = createFileAuditHook({ directory: dir });
    hook.record({ ...auditEntry('alice', 1), promptText: 'SK-SENTINEL' } as unknown as AuditEntry);
    hook.record(auditEntry('bob', 2));

    const path = join(dir, 'audit.jsonl');
    writeFileSync(path, `${readFileSync(path, 'utf8')}{ broken\n`);

    const restarted = createFileAuditHook({ directory: dir });
    const entries = restarted.entries();
    expect(entries.map((entry) => entry.actor)).toEqual(['alice', 'bob']);
    expect(JSON.stringify(entries)).not.toContain('SK-SENTINEL');
    expect(readFileSync(`${path}.corrupt`, 'utf8').trim()).toBe('{ broken');
  });
});
