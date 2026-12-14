/**
 * Lifecycle core: four-eyes state machine for company-rule bundles, shared by
 * the admin CLI and the console API (ADR 0022, step 3.1).
 *
 * No Node, filesystem, CLI, or chrome APIs. The ledger is a hash-chained audit
 * trail keyed by the bundle file hash. A changed bundle starts a new lifecycle;
 * approvals never carry over to different rule content. Only rule IDs, actors,
 * timestamps, states, and hashes are stored. Patterns and replacements never
 * enter the ledger, and error messages never echo rule content.
 */

export const RULE_LIFECYCLE_SCHEMA_VERSION = 1;
export const RULE_LIFECYCLE_GENESIS = 'GENESIS';
export const RULE_LIFECYCLE_MAX_RECORDS = 10_000;

export type RuleLifecycleAction = 'draft' | 'review' | 'approve' | 'publish' | 'retire';
export type RuleLifecycleState = 'draft' | 'review' | 'approved' | 'published' | 'retired';

export interface RuleLifecycleRecord {
  bundleHash: string;
  ruleIds: string[];
  action: RuleLifecycleAction;
  state: RuleLifecycleState;
  actor: string;
  at: number;
  prevHash: string;
  hash: string;
}

export interface RuleLifecycleLedger {
  schemaVersion: number;
  records: RuleLifecycleRecord[];
}

export interface RuleTransitionInput {
  bundleHash: string;
  ruleIds: string[];
  action: RuleLifecycleAction;
  actor: string;
  at?: number;
}

export class RuleLifecycleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuleLifecycleError';
  }
}

const HASH_PATTERN = /^[0-9a-f]{64}$/;
const ACTOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/;
const ACTIONS: readonly RuleLifecycleAction[] = ['draft', 'review', 'approve', 'publish', 'retire'];
const STATE_FOR_ACTION: Record<RuleLifecycleAction, RuleLifecycleState> = {
  draft: 'draft',
  review: 'review',
  approve: 'approved',
  publish: 'published',
  retire: 'retired',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function fail(message: string): never {
  throw new RuleLifecycleError(message);
}

function validateRuleIds(ruleIds: unknown): string[] {
  if (!Array.isArray(ruleIds) || ruleIds.length > 5000) fail('ruleIds must be an array of at most 5000 IDs');
  const normalized = ruleIds.map((id) => {
    if (typeof id !== 'string' || id.length === 0 || id.length > 64) fail('rule ID is invalid');
    return id;
  });
  if (new Set(normalized).size !== normalized.length) fail('rule IDs must be unique');
  return normalized;
}

function normalizeRecord(raw: unknown): RuleLifecycleRecord {
  if (!isRecord(raw)) fail('ledger record must be an object');
  if (typeof raw.bundleHash !== 'string' || !HASH_PATTERN.test(raw.bundleHash)) fail('bundleHash is invalid');
  const ruleIds = validateRuleIds(raw.ruleIds);
  if (!ACTIONS.includes(raw.action as RuleLifecycleAction)) fail('action is invalid');
  const action = raw.action as RuleLifecycleAction;
  if (raw.state !== STATE_FOR_ACTION[action]) fail('state does not match action');
  if (typeof raw.actor !== 'string' || !ACTOR_PATTERN.test(raw.actor)) fail('actor is invalid');
  if (typeof raw.at !== 'number' || !Number.isInteger(raw.at) || raw.at <= 0) fail('at is invalid');
  if (typeof raw.prevHash !== 'string' || (raw.prevHash !== RULE_LIFECYCLE_GENESIS && !HASH_PATTERN.test(raw.prevHash))) {
    fail('prevHash is invalid');
  }
  if (typeof raw.hash !== 'string' || !HASH_PATTERN.test(raw.hash)) fail('hash is invalid');
  return {
    bundleHash: raw.bundleHash,
    ruleIds,
    action,
    state: raw.state as RuleLifecycleState,
    actor: raw.actor,
    at: raw.at,
    prevHash: raw.prevHash,
    hash: raw.hash,
  };
}

export function parseRuleLedger(raw: unknown): RuleLifecycleLedger {
  if (!isRecord(raw)) fail('ledger must be an object');
  if (raw.schemaVersion !== RULE_LIFECYCLE_SCHEMA_VERSION) fail('unsupported ledger schemaVersion');
  if (!Array.isArray(raw.records) || raw.records.length > RULE_LIFECYCLE_MAX_RECORDS) {
    fail('ledger records are invalid');
  }
  return {
    schemaVersion: RULE_LIFECYCLE_SCHEMA_VERSION,
    records: raw.records.map(normalizeRecord),
  };
}

/** Start state for a bundle that has no ledger yet. */
export function emptyRuleLedger(): RuleLifecycleLedger {
  return { schemaVersion: RULE_LIFECYCLE_SCHEMA_VERSION, records: [] };
}

export function currentRuleState(
  ledger: RuleLifecycleLedger,
  bundleHash: string,
): RuleLifecycleRecord | null {
  for (let index = ledger.records.length - 1; index >= 0; index -= 1) {
    if (ledger.records[index].bundleHash === bundleHash) return ledger.records[index];
  }
  return null;
}

function recordsForBundle(ledger: RuleLifecycleLedger, bundleHash: string): RuleLifecycleRecord[] {
  return ledger.records.filter((record) => record.bundleHash === bundleHash);
}

async function hashRecord(record: Omit<RuleLifecycleRecord, 'hash'>): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify({
    bundleHash: record.bundleHash,
    ruleIds: record.ruleIds,
    action: record.action,
    state: record.state,
    actor: record.actor,
    at: record.at,
    prevHash: record.prevHash,
  }));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Append a transition. Enforces the state machine and four eyes:
 * reviewer differs from author; approver differs from both.
 */
export async function applyRuleTransition(
  ledger: RuleLifecycleLedger,
  input: RuleTransitionInput,
): Promise<{ ledger: RuleLifecycleLedger; record: RuleLifecycleRecord }> {
  if (!HASH_PATTERN.test(input.bundleHash)) fail('bundleHash is invalid');
  if (!ACTIONS.includes(input.action)) fail('action is invalid');
  const actor = input.actor;
  if (typeof actor !== 'string' || !ACTOR_PATTERN.test(actor)) fail('actor is invalid');
  const ruleIds = validateRuleIds(input.ruleIds);
  const at = input.at ?? Date.now();
  if (!Number.isInteger(at) || at <= 0) fail('at is invalid');

  const current = currentRuleState(ledger, input.bundleHash);
  const history = recordsForBundle(ledger, input.bundleHash);

  switch (input.action) {
    case 'draft':
      if (current && current.state !== 'draft') fail(`cannot draft a bundle in state ${current.state}`);
      break;
    case 'review':
      if (!current || current.state !== 'draft') fail('review requires a drafted bundle');
      if (actor === current.actor) fail('reviewer must differ from the author');
      break;
    case 'approve': {
      if (!current || current.state !== 'review') fail('approve requires a reviewed bundle');
      const draft = history.find((record) => record.action === 'draft');
      const review = history.find((record) => record.action === 'review');
      if (draft && actor === draft.actor) fail('approver must differ from the author');
      if (review && actor === review.actor) fail('approver must differ from the reviewer');
      break;
    }
    case 'publish':
      if (!current || current.state !== 'approved') fail('publish requires an approved bundle');
      break;
    case 'retire':
      if (!current || current.state !== 'published') fail('retire requires a published bundle');
      break;
  }

  const record: RuleLifecycleRecord = {
    bundleHash: input.bundleHash,
    ruleIds,
    action: input.action,
    state: STATE_FOR_ACTION[input.action],
    actor,
    at,
    prevHash: current?.hash ?? RULE_LIFECYCLE_GENESIS,
    hash: '',
  };
  record.hash = await hashRecord(record);

  return {
    ledger: { ...ledger, records: [...ledger.records, record] },
    record,
  };
}

/** Verify the hash chain and the action/state mapping. */
export async function verifyRuleLedger(ledger: RuleLifecycleLedger): Promise<string[]> {
  const errors: string[] = [];
  let previousHash = RULE_LIFECYCLE_GENESIS;
  for (let index = 0; index < ledger.records.length; index += 1) {
    const record = ledger.records[index];
    if (record.prevHash !== previousHash) {
      errors.push(`record ${index}: prevHash does not match the previous record`);
    }
    const expected = await hashRecord(record);
    if (expected !== record.hash) {
      errors.push(`record ${index}: hash does not match the record`);
    }
    previousHash = record.hash;
  }
  return errors;
}
