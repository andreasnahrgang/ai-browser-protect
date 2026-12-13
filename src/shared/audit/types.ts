/**
 * Content-free audit event schema.
 *
 * Every field is either a fixed enum, a number, a validated identifier, or a
 * category count. There is deliberately no free-text field: prompt text,
 * response text, original PII, and rule patterns cannot be represented.
 */

export const AUDIT_LOG_VERSION = 1;
export const AUDIT_GENESIS_HASH = 'GENESIS';

export type AuditEventType =
  | 'policy.changed'
  | 'rule.applied'
  | 'rule.rejected'
  | 'pack.applied'
  | 'pack.rejected'
  | 'detection.completed'
  | 'detection.failed'
  | 'reveal'
  | 'override'
  | 'error'
  | 'vault.locked'
  | 'vault.unlocked'
  | 'vault.encrypted'
  | 'vault.encryption-removed'
  | 'vault.reset'
  | 'vault.exported'
  | 'audit.exported';

export const AUDIT_EVENT_TYPES: readonly AuditEventType[] = [
  'policy.changed',
  'rule.applied',
  'rule.rejected',
  'pack.applied',
  'pack.rejected',
  'detection.completed',
  'detection.failed',
  'reveal',
  'override',
  'error',
  'vault.locked',
  'vault.unlocked',
  'vault.encrypted',
  'vault.encryption-removed',
  'vault.reset',
  'vault.exported',
  'audit.exported',
];

export type AuditSeverity = 'info' | 'warning' | 'critical';

export const AUDIT_SEVERITIES: readonly AuditSeverity[] = ['info', 'warning', 'critical'];

export type AuditSource = 'content' | 'options' | 'popup' | 'background' | 'offscreen' | 'nmh';

export const AUDIT_SOURCES: readonly AuditSource[] = [
  'content',
  'options',
  'popup',
  'background',
  'offscreen',
  'nmh',
];

/** Category key → count. Keys are entity types such as `PERSON` or `EMAIL`. */
export type AuditCategoryCounts = Record<string, number>;

/**
 * What a caller may submit. Identity, sequence, timestamps, and hashes are
 * added by the audit log itself.
 */
export interface AuditEventInput {
  type: AuditEventType;
  severity?: AuditSeverity;
  source?: AuditSource;
  policyVersion?: number;
  /** Setting names only, never values. */
  policyKeys?: string[];
  /** Rule identifiers only, never patterns. */
  ruleIds?: string[];
  categories?: AuditCategoryCounts;
  spanCount?: number;
  recordCount?: number;
  confirmedCount?: number;
  ignoredCount?: number;
  blockedCount?: number;
  overrideCount?: number;
  durationMs?: number;
  /** Fixed error code, not an error message. */
  errorCode?: string;
  /** Fixed reason code, not user-entered text. */
  reasonCode?: string;
}

export interface AuditEvent {
  version: typeof AUDIT_LOG_VERSION;
  id: string;
  sequence: number;
  timestamp: number;
  type: AuditEventType;
  severity: AuditSeverity;
  source: AuditSource;
  actorId: string;
  deviceId: string;
  policyVersion?: number;
  policyKeys?: string[];
  ruleIds?: string[];
  categories?: AuditCategoryCounts;
  spanCount?: number;
  recordCount?: number;
  confirmedCount?: number;
  ignoredCount?: number;
  blockedCount?: number;
  overrideCount?: number;
  durationMs?: number;
  errorCode?: string;
  reasonCode?: string;
  prevHash: string;
  hash: string;
}

export interface AuditLogContainer {
  version: typeof AUDIT_LOG_VERSION;
  events: AuditEvent[];
}

export interface AuditCheckpoint {
  version: typeof AUDIT_LOG_VERSION;
  count: number;
  firstSequence: number;
  firstPrevHash: string;
  headHash: string;
  updatedAt: number;
  keyId: string;
  hmac: string;
}

export interface AuditVerificationResult {
  ok: boolean;
  count: number;
  checkpointOk: boolean;
  firstBadSequence?: number;
  reason?:
    | 'empty'
    | 'checkpoint-missing'
    | 'checkpoint-invalid'
    | 'sequence'
    | 'prev-hash'
    | 'hash'
    | 'shape'
    | 'checkpoint-count'
    | 'checkpoint-first'
    | 'checkpoint-head'
    | 'anchor-missing'
    | 'anchor-mismatch';
}

export interface AuditExport {
  version: typeof AUDIT_LOG_VERSION;
  exportedAt: number;
  checkpoint: AuditCheckpoint | null;
  events: AuditEvent[];
  /** HMAC-SHA-256 over the canonical export body, if a key is available. */
  signature: { algorithm: 'HMAC-SHA-256'; keyId: string; value: string } | null;
}
