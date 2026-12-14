/**
 * File persistence for the console API (ADR 0022 §6, step 3.3b): append-only
 * JSONL for the lifecycle ledger and the audit trail, so both survive a
 * process restart without a database. Single tenant, one directory per
 * deployment; PostgreSQL stays conditional on multi-tenancy.
 *
 * Every read-modify-write takes a lock file (exclusive create, no dependency)
 * and replaces the target via temp file + rename, so a reader never sees a
 * half-written file. A corrupt line is isolated into `<file>.corrupt` and
 * every other line is kept; only the bytes that failed to parse are dropped.
 */
import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

import {
  RULE_LIFECYCLE_GENESIS,
  RULE_LIFECYCLE_SCHEMA_VERSION,
  currentRuleState,
  parseRuleLedger,
  type RuleLifecycleLedger,
  type RuleLifecycleRecord,
} from '../console-core/lifecycle-core';

export const FILE_LOCK_TIMEOUT_MS = 250;
/** A lock older than this is presumed to belong to a crashed process. */
export const FILE_LOCK_STALE_MS = 60_000;
const LOCK_RETRY_MS = 10;
export const LEDGER_FILE_NAME = 'ledger.jsonl';

// A real synchronous sleep: the lock must stay held across a read-modify-write
// that callers (notably the synchronous audit hook) cannot await.
const sleepCell = new Int32Array(new SharedArrayBuffer(4));
const sleepSync = (ms: number): void => {
  Atomics.wait(sleepCell, 0, 0, ms);
};

export class FileLockError extends Error {
  constructor() {
    super('lock-timeout');
    this.name = 'FileLockError';
  }
}

export class LedgerConflictError extends Error {
  constructor() {
    super('ledger-conflict');
    this.name = 'LedgerConflictError';
  }
}

function acquireLock(lockPath: string): number {
  const deadline = Date.now() + FILE_LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      return openSync(lockPath, 'wx', 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (dropStaleLock(lockPath)) continue;
      if (Date.now() >= deadline) throw new FileLockError();
      sleepSync(LOCK_RETRY_MS);
    }
  }
}

/**
 * shortcut: a lock file older than 60s is removed so one crash cannot block
 * every later write; upgrade to flock(2) if that races in practice.
 */
function dropStaleLock(lockPath: string): boolean {
  try {
    if (Date.now() - statSync(lockPath).mtimeMs < FILE_LOCK_STALE_MS) return false;
    unlinkSync(lockPath);
    return true;
  } catch {
    return false;
  }
}

/** Run `fn` while holding `lockPath` exclusively. Fail closed on timeout. */
export function withFileLock<T>(lockPath: string, fn: () => T): T {
  mkdirSync(dirname(lockPath), { recursive: true });
  const fd = acquireLock(lockPath);
  try {
    return fn();
  } finally {
    closeSync(fd);
    try {
      unlinkSync(lockPath);
    } catch {
      // already gone
    }
  }
}

let tempCounter = 0;

/** Replace a file in one step; a crash leaves the old or the new content, never a mix. */
export function writeFileAtomic(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  tempCounter += 1;
  const temp = `${path}.tmp-${process.pid}-${tempCounter}`;
  writeFileSync(temp, content, { mode: 0o600 });
  try {
    renameSync(temp, path);
  } catch (error) {
    try {
      unlinkSync(temp);
    } catch {
      // best effort
    }
    throw error;
  }
}

function serializeJsonl<T>(values: readonly T[]): string {
  return values.map((value) => `${JSON.stringify(value)}\n`).join('');
}

export interface JsonlLog<T> {
  /** Every intact entry; corrupt lines are quarantined and the file repaired. */
  read(): T[];
  /** Read under the lock, let the caller change the entries, write atomically. */
  mutate<R>(change: (values: T[]) => { values: T[]; result: R }): R;
}

export function createJsonlLog<T>(filePath: string, parse: (value: unknown) => T): JsonlLog<T> {
  const lockPath = `${filePath}.lock`;

  const readUnlocked = (): { values: T[]; corrupt: string[] } => {
    let raw: string;
    try {
      raw = readFileSync(filePath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { values: [], corrupt: [] };
      throw error;
    }
    const values: T[] = [];
    const corrupt: string[] = [];
    for (const line of raw.split('\n')) {
      if (line.trim() === '') continue;
      try {
        values.push(parse(JSON.parse(line)));
      } catch {
        corrupt.push(line);
      }
    }
    return { values, corrupt };
  };

  // Bad bytes are kept for inspection, the intact lines stay live. Without
  // this a single truncated write during a crash would hide the whole trail.
  const repair = (values: T[], corrupt: readonly string[]): T[] => {
    if (corrupt.length > 0) {
      appendFileSync(`${filePath}.corrupt`, corrupt.map((line) => `${line}\n`).join(''), { mode: 0o600 });
      writeFileAtomic(filePath, serializeJsonl(values));
    }
    return values;
  };

  return {
    read: () => withFileLock(lockPath, () => {
      const { values, corrupt } = readUnlocked();
      return repair(values, corrupt);
    }),

    mutate: (change) => withFileLock(lockPath, () => {
      const { values, corrupt } = readUnlocked();
      const next = change(repair(values, corrupt));
      writeFileAtomic(filePath, serializeJsonl(next.values));
      return next.result;
    }),
  };
}

function parseLedgerRecord(value: unknown): RuleLifecycleRecord {
  return parseRuleLedger({
    schemaVersion: RULE_LIFECYCLE_SCHEMA_VERSION,
    records: [value],
  }).records[0];
}

export interface LedgerStore {
  /** Current ledger from disk; call before every decision, not once at boot. */
  read(): RuleLifecycleLedger;
  /**
   * Append under the lock. A record whose `prevHash` no longer matches the
   * history for its bundle throws `LedgerConflictError`, so two API instances
   * on the same directory cannot fork the chain.
   */
  append(record: RuleLifecycleRecord): RuleLifecycleLedger;
}

export function createLedgerStore(directory: string): LedgerStore {
  const log = createJsonlLog<RuleLifecycleRecord>(join(directory, LEDGER_FILE_NAME), parseLedgerRecord);
  const toLedger = (records: readonly RuleLifecycleRecord[]): RuleLifecycleLedger => ({
    schemaVersion: RULE_LIFECYCLE_SCHEMA_VERSION,
    records: [...records],
  });

  return {
    read: () => toLedger(log.read()),

    append(record) {
      return log.mutate((records) => {
        const current = currentRuleState(toLedger(records), record.bundleHash);
        if (record.prevHash !== (current?.hash ?? RULE_LIFECYCLE_GENESIS)) {
          throw new LedgerConflictError();
        }
        const next = [...records, record];
        return { values: next, result: toLedger(next) };
      });
    },
  };
}
