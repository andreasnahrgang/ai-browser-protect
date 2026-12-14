/**
 * Audit hook for the console API (ADR 0022 §2/§5).
 *
 * Metadata only: actor, action, decision, reason, route, timestamp. Nothing
 * else is accepted — the recorder copies exactly these fields, so a caller
 * cannot smuggle a body, a prompt, or a rule pattern into the trail by passing
 * extra properties. Free text is rejected because the labels are validated
 * against a fixed character set and length, which also keeps a request body
 * from fitting into a field.
 *
 * The memory hook is the test/double default; the file hook keeps the same
 * fields in `audit.jsonl` so the trail survives a restart (step 3.3b).
 */
import { join } from 'node:path';

import { createJsonlLog } from './persist';

export const AUDIT_DECISIONS = ['allow', 'deny'] as const;
export type AuditDecision = (typeof AUDIT_DECISIONS)[number];

export const AUDIT_MAX_ENTRIES = 1000;

export interface AuditEntry {
  /** Epoch milliseconds. */
  at: number;
  /** OIDC subject, or `anonymous` before authentication. */
  actor: string;
  /** AuthZ action name or `request` for rejected requests. */
  action: string;
  decision: AuditDecision;
  /** Short rule or error token; never a message derived from the request body. */
  reason: string;
  /** Registered route label, never the raw URL with its query string. */
  route: string;
}

export interface AuditSink {
  record(entry: AuditEntry): void;
}

export interface MemoryAuditHook extends AuditSink {
  entries(): readonly AuditEntry[];
}

const ACTOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/;
const LABEL_PATTERN = /^[A-Za-z0-9 ._:/-]{1,80}$/;

function label(value: unknown, fallback: string): string {
  return typeof value === 'string' && LABEL_PATTERN.test(value) ? value : fallback;
}

/** Actors must be OIDC subjects; anything else (a display name) is rejected. */
function actorLabel(value: unknown): string {
  return typeof value === 'string' && ACTOR_PATTERN.test(value) ? value : 'unknown';
}

function decision(value: unknown): AuditDecision {
  return value === 'allow' ? 'allow' : 'deny';
}

/** Copy exactly the metadata fields; everything else is dropped or replaced. */
export function normalizeAuditEntry(entry: unknown): AuditEntry {
  const raw = (entry !== null && typeof entry === 'object' ? entry : {}) as Partial<AuditEntry>;
  return {
    at: Number.isInteger(raw.at) && (raw.at as number) > 0 ? (raw.at as number) : Date.now(),
    actor: actorLabel(raw.actor),
    action: label(raw.action, 'unknown'),
    decision: decision(raw.decision),
    reason: label(raw.reason, 'unknown'),
    route: label(raw.route, 'unknown'),
  };
}

function auditLimit(value: unknown): number {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : AUDIT_MAX_ENTRIES;
}

/** Bounded ring buffer over metadata entries only. */
export function createMemoryAuditHook(options: { limit?: number } = {}): MemoryAuditHook {
  const limit = auditLimit(options.limit);
  const entries: AuditEntry[] = [];

  return {
    record(entry) {
      entries.push(normalizeAuditEntry(entry));
      if (entries.length > limit) entries.splice(0, entries.length - limit);
    },
    entries: () => entries.slice(),
  };
}

export const AUDIT_FILE_NAME = 'audit.jsonl';

/**
 * Append-only file trail in the deployment's metadata directory. `record` is
 * synchronous by contract: it holds the file lock across a read-modify-write,
 * so entries from two API processes cannot interleave. The ring limit bounds
 * the rewrite; a corrupt line is quarantined by the shared JSONL log.
 */
export function createFileAuditHook(options: { directory: string; limit?: number }): MemoryAuditHook {
  const limit = auditLimit(options.limit);
  const log = createJsonlLog<AuditEntry>(join(options.directory, AUDIT_FILE_NAME), normalizeAuditEntry);

  return {
    record(entry) {
      const normalized = normalizeAuditEntry(entry);
      log.mutate((values) => {
        values.push(normalized);
        if (values.length > limit) values.splice(0, values.length - limit);
        return { values, result: undefined };
      });
    },
    entries() {
      const values = log.read();
      return values.length > limit ? values.slice(values.length - limit) : values;
    },
  };
}
