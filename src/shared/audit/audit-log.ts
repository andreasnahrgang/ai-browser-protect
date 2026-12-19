/**
 * Local, append-only, hash-chained audit log.
 *
 * Storage is a single `chrome.storage.local` key containing the events and a
 * checkpoint. The checkpoint is HMAC'd with a device-local audit key; the
 * events form a SHA-256 chain. This detects edits, deletions in the middle,
 * reordering, and tail truncation relative to the checkpoint. The native host
 * also stores the checkpoint head outside `chrome.storage.local`, so a full
 * rewrite of the events and the checkpoint is detectable unless the attacker
 * can also rewrite the host data directory; see `docs/security/audit-log.md`.
 *
 * Events never contain prompt text, response text, original PII, or rule
 * patterns. The input schema has no free-text field.
 */

import {
  AUDIT_EVENT_TYPES,
  AUDIT_GENESIS_HASH,
  AUDIT_LOG_VERSION,
  AUDIT_SEVERITIES,
  AUDIT_SOURCES,
  type AuditCategoryCounts,
  type AuditCheckpoint,
  type AuditEvent,
  type AuditEventInput,
  type AuditExport,
  type AuditLogContainer,
  type AuditSeverity,
  type AuditSource,
  type AuditVerificationResult,
} from './types';

import {
  getOsVaultKeyStatus,
  unwrapVaultDataKeyWithOs,
  wrapVaultDataKeyWithOs,
} from '../crypto/os-vault-key';
import type { OsWrapInfo } from '../crypto/vault-crypto';
import { anchorAuditCheckpoint, readAuditAnchor } from './audit-anchor';

export const AUDIT_STORAGE_KEY = 'pg_audit_log';
export const AUDIT_KEY_STORAGE_KEY = 'pg_audit_key';
export const AUDIT_IDENTITY_STORAGE_KEY = 'pg_audit_identity';
/** SIEM export cursor: the last audit sequence handed to the native host. */
export const SIEM_CURSOR_STORAGE_KEY = 'pg_audit_siem_cursor';

export interface AuditConfig {
  /** When false, `appendAuditEvent` records nothing. */
  enabled?: boolean;
  /** Drop events older than this. Zero disables age-based pruning. */
  retentionDays: number;
  /** Keep at most this many events. */
  maxEntries: number;
}

export const DEFAULT_AUDIT_CONFIG: AuditConfig = {
  enabled: true,
  retentionDays: 90,
  maxEntries: 10_000,
};

const KEY_VERSION = 1;
const MAX_ARRAY_ITEMS = 200;
const MAX_CATEGORY_KEYS = 64;
const MAX_NUMBER = 1_000_000_000;

const CODE_RE = /^[a-z0-9][a-z0-9._:-]{0,63}$/;
const POLICY_KEY_RE = /^[A-Za-z][A-Za-z0-9.]{0,63}$/;
const RULE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const CATEGORY_RE = /^[A-Z][A-Z0-9_]{0,40}$/;

export class AuditValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuditValidationError';
  }
}

export class AuditChainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuditChainError';
  }
}

function storageArea(): chrome.storage.StorageArea | null {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return null;
  return chrome.storage.local;
}

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('Web Crypto is unavailable.');
  return subtle;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(
    await getSubtle().digest('SHA-256', new TextEncoder().encode(text)),
  );
  return toHex(digest);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function hmacHex(rawKey: Uint8Array<ArrayBuffer>, text: string): Promise<string> {
  const key = await getSubtle().importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await getSubtle().sign('HMAC', key, new TextEncoder().encode(text));
  return toHex(new Uint8Array(signature));
}

function randomId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `${prefix}_${toHex(bytes)}`;
}

function assertNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_NUMBER) {
    throw new AuditValidationError(`${field} must be a bounded non-negative number.`);
  }
  return value;
}

function assertCode(value: unknown, field: string): string {
  if (typeof value !== 'string' || !CODE_RE.test(value)) {
    throw new AuditValidationError(`${field} must be a bounded code.`);
  }
  return value;
}

function assertStringArray(value: unknown, field: string, pattern: RegExp): string[] {
  if (!Array.isArray(value)) throw new AuditValidationError(`${field} must be an array.`);
  if (value.length > MAX_ARRAY_ITEMS) throw new AuditValidationError(`${field} has too many items.`);
  const unique = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'string' || !pattern.test(entry)) {
      throw new AuditValidationError(`${field} contains an invalid identifier.`);
    }
    unique.add(entry);
  }
  return [...unique].sort();
}

function assertCategories(value: unknown): AuditCategoryCounts {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AuditValidationError('categories must be an object.');
  }
  const entries = Object.entries(value);
  if (entries.length > MAX_CATEGORY_KEYS) {
    throw new AuditValidationError('categories has too many keys.');
  }
  const categories: AuditCategoryCounts = {};
  for (const [key, count] of entries) {
    if (!CATEGORY_RE.test(key)) {
      throw new AuditValidationError('categories contains an invalid key.');
    }
    categories[key] = assertNumber(count, `categories.${key}`);
  }
  return categories;
}

/**
 * Validate a caller event and return a normalized copy. Unknown fields are
 * dropped, never copied through, so no caller can smuggle content into the log.
 */
export function sanitizeAuditInput(input: AuditEventInput): AuditEventInput {
  if (!input || typeof input !== 'object') {
    throw new AuditValidationError('Audit event must be an object.');
  }
  if (!AUDIT_EVENT_TYPES.includes(input.type)) {
    throw new AuditValidationError('Unknown audit event type.');
  }
  const severity: AuditSeverity = input.severity ?? 'info';
  if (!AUDIT_SEVERITIES.includes(severity)) {
    throw new AuditValidationError('Unknown audit severity.');
  }
  const source: AuditSource = input.source ?? 'background';
  if (!AUDIT_SOURCES.includes(source)) {
    throw new AuditValidationError('Unknown audit source.');
  }

  const sanitized: AuditEventInput = {
    type: input.type,
    severity,
    source,
  };

  if (input.policyVersion !== undefined) {
    sanitized.policyVersion = assertNumber(input.policyVersion, 'policyVersion');
  }
  if (input.policyKeys !== undefined) {
    sanitized.policyKeys = assertStringArray(input.policyKeys, 'policyKeys', POLICY_KEY_RE);
  }
  if (input.ruleIds !== undefined) {
    sanitized.ruleIds = assertStringArray(input.ruleIds, 'ruleIds', RULE_ID_RE);
  }
  if (input.categories !== undefined) {
    sanitized.categories = assertCategories(input.categories);
  }
  for (const field of [
    'spanCount',
    'recordCount',
    'confirmedCount',
    'ignoredCount',
    'blockedCount',
    'overrideCount',
    'durationMs',
  ] as const) {
    if (input[field] !== undefined) {
      sanitized[field] = assertNumber(input[field], field);
    }
  }
  if (input.errorCode !== undefined) {
    sanitized.errorCode = assertCode(input.errorCode, 'errorCode');
  }
  if (input.reasonCode !== undefined) {
    sanitized.reasonCode = assertCode(input.reasonCode, 'reasonCode');
  }

  return sanitized;
}

interface AuditKeyRecord {
  version: number;
  keyId: string;
  /** Fallback when the OS keystore is unavailable: base64 raw key. */
  key?: string;
  /** Preferred: raw key wrapped by the native host OS keystore. */
  osWrap?: OsWrapInfo;
}

interface AuditIdentityRecord {
  version: number;
  actorRaw: string;
  deviceRaw: string;
}

type AuditStorageArea = NonNullable<ReturnType<typeof storageArea>>;

/**
 * Prefer wrapping the audit key with the OS keystore (via the native host) so
 * the HMAC key does not live next to the log. Falls back to the raw key when no
 * host or keystore is available, which is recorded in the stored record.
 */
async function persistAuditKey(
  area: AuditStorageArea,
  keyId: string,
  raw: Uint8Array<ArrayBuffer>
): Promise<AuditKeyRecord> {
  const status = await getOsVaultKeyStatus();
  if (status.available) {
    try {
      const osWrap = await wrapVaultDataKeyWithOs(raw);
      const record: AuditKeyRecord = { version: KEY_VERSION, keyId, osWrap };
      await area.set({ [AUDIT_KEY_STORAGE_KEY]: record });
      return record;
    } catch {
      // Fall through to the raw-key fallback.
    }
  }
  const record: AuditKeyRecord = { version: KEY_VERSION, keyId, key: bytesToBase64(raw) };
  await area.set({ [AUDIT_KEY_STORAGE_KEY]: record });
  return record;
}

async function loadOrCreateAuditKey(): Promise<{
  record: AuditKeyRecord;
  raw: Uint8Array<ArrayBuffer>;
}> {
  if (cachedKey) return cachedKey;
  const area = storageArea();
  if (!area) throw new Error('Extension storage is unavailable.');
  const result = await area.get(AUDIT_KEY_STORAGE_KEY);
  const stored = result[AUDIT_KEY_STORAGE_KEY] as Partial<AuditKeyRecord> | undefined;
  if (stored && stored.version === KEY_VERSION && typeof stored.keyId === 'string') {
    if (stored.osWrap) {
      let raw: Uint8Array<ArrayBuffer>;
      try {
        raw = (await unwrapVaultDataKeyWithOs(stored.osWrap)) as Uint8Array<ArrayBuffer>;
      } catch {
        throw new AuditChainError('Audit key could not be unlocked from the OS keystore.');
      }
      cachedKey = { record: stored as AuditKeyRecord, raw };
      return cachedKey;
    }
    if (typeof stored.key === 'string') {
      let raw: Uint8Array<ArrayBuffer>;
      try {
        raw = base64ToBytes(stored.key);
      } catch {
        throw new AuditChainError('Audit key is corrupted.');
      }
      if (raw.length !== 32) throw new AuditChainError('Audit key has the wrong length.');
      const record = await persistAuditKey(area, stored.keyId, raw);
      cachedKey = { record, raw };
      return cachedKey;
    }
  }

  const raw = crypto.getRandomValues(new Uint8Array(32));
  const keyId = (await sha256Hex(bytesToBase64(raw))).slice(0, 16);
  const record = await persistAuditKey(area, keyId, raw);
  cachedKey = { record, raw };
  return cachedKey;
}

async function loadOrCreateIdentity(): Promise<AuditIdentityRecord> {
  if (cachedIdentity) return cachedIdentity;
  const area = storageArea();
  if (!area) throw new Error('Extension storage is unavailable.');
  const result = await area.get(AUDIT_IDENTITY_STORAGE_KEY);
  const stored = result[AUDIT_IDENTITY_STORAGE_KEY] as Partial<AuditIdentityRecord> | undefined;
  if (
    stored
    && stored.version === KEY_VERSION
    && typeof stored.actorRaw === 'string'
    && typeof stored.deviceRaw === 'string'
  ) {
    cachedIdentity = stored as AuditIdentityRecord;
    return cachedIdentity;
  }

  const record: AuditIdentityRecord = {
    version: KEY_VERSION,
    actorRaw: randomId('actor'),
    deviceRaw: randomId('device'),
  };
  await area.set({ [AUDIT_IDENTITY_STORAGE_KEY]: record });
  cachedIdentity = record;
  return record;
}

function emptyStore(): AuditLogContainer {
  return { version: AUDIT_LOG_VERSION, events: [] };
}

function isAuditEventShape(value: unknown): value is AuditEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as Partial<AuditEvent>;
  return (
    event.version === AUDIT_LOG_VERSION
    && typeof event.id === 'string'
    && typeof event.sequence === 'number'
    && typeof event.timestamp === 'number'
    && typeof event.type === 'string'
    && typeof event.severity === 'string'
    && typeof event.source === 'string'
    && typeof event.actorId === 'string'
    && typeof event.deviceId === 'string'
    && typeof event.prevHash === 'string'
    && typeof event.hash === 'string'
  );
}

function normalizeStore(value: unknown): AuditLogContainer & { checkpoint: AuditCheckpoint | null } {
  if (!value || typeof value !== 'object') {
    return { ...emptyStore(), checkpoint: null };
  }
  const candidate = value as Partial<AuditLogContainer> & { checkpoint?: unknown };
  const events = Array.isArray(candidate.events)
    ? candidate.events.filter(isAuditEventShape)
    : [];
  const checkpoint = candidate.checkpoint && typeof candidate.checkpoint === 'object'
    ? candidate.checkpoint as AuditCheckpoint
    : null;
  return { version: AUDIT_LOG_VERSION, events, checkpoint };
}

async function loadStore(): Promise<AuditLogContainer & { checkpoint: AuditCheckpoint | null }> {
  const area = storageArea();
  if (!area) return { ...emptyStore(), checkpoint: null };
  const result = await area.get(AUDIT_STORAGE_KEY);
  return normalizeStore(result[AUDIT_STORAGE_KEY]);
}

function sortedObject(value: AuditCategoryCounts): Record<string, number> {
  const sorted: Record<string, number> = {};
  for (const key of Object.keys(value).sort()) sorted[key] = value[key];
  return sorted;
}

/**
 * Canonical hash payload. Fixed field order, `null` for absent optional
 * fields, sorted arrays and category keys. The CLI implements the same shape.
 */
export function canonicalAuditEvent(event: Omit<AuditEvent, 'hash'>): string {
  return JSON.stringify({
    version: event.version,
    id: event.id,
    sequence: event.sequence,
    timestamp: event.timestamp,
    type: event.type,
    severity: event.severity,
    source: event.source,
    actorId: event.actorId,
    deviceId: event.deviceId,
    policyVersion: event.policyVersion ?? null,
    policyKeys: event.policyKeys ?? null,
    ruleIds: event.ruleIds ?? null,
    categories: event.categories ? sortedObject(event.categories) : null,
    spanCount: event.spanCount ?? null,
    recordCount: event.recordCount ?? null,
    confirmedCount: event.confirmedCount ?? null,
    ignoredCount: event.ignoredCount ?? null,
    blockedCount: event.blockedCount ?? null,
    overrideCount: event.overrideCount ?? null,
    durationMs: event.durationMs ?? null,
    errorCode: event.errorCode ?? null,
    reasonCode: event.reasonCode ?? null,
    prevHash: event.prevHash,
  });
}

export function canonicalAuditCheckpoint(
  checkpoint: Omit<AuditCheckpoint, 'hmac'>,
): string {
  return JSON.stringify({
    version: checkpoint.version,
    count: checkpoint.count,
    firstSequence: checkpoint.firstSequence,
    firstPrevHash: checkpoint.firstPrevHash,
    headHash: checkpoint.headHash,
    updatedAt: checkpoint.updatedAt,
    keyId: checkpoint.keyId,
  });
}

function pruneEvents(
  events: AuditEvent[],
  config: AuditConfig,
  now: number,
): AuditEvent[] {
  const retentionDays = Math.max(0, Math.floor(config.retentionDays));
  const maxEntries = Math.max(1, Math.floor(config.maxEntries));
  let kept = events;
  if (retentionDays > 0) {
    const cutoff = now - retentionDays * 24 * 60 * 60 * 1000;
    kept = kept.filter((event) => event.timestamp >= cutoff);
  }
  if (kept.length > maxEntries) {
    kept = kept.slice(kept.length - maxEntries);
  }
  return kept;
}

let cachedKey: { record: AuditKeyRecord; raw: Uint8Array<ArrayBuffer> } | null = null;
let cachedIdentity: AuditIdentityRecord | null = null;
let appendQueue: Promise<unknown> = Promise.resolve();

function withAppendLock<T>(action: () => Promise<T>): Promise<T> {
  const run = appendQueue.then(action, action);
  appendQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function appendAuditEvent(
  input: AuditEventInput,
  config: AuditConfig = DEFAULT_AUDIT_CONFIG,
  now: number = Date.now(),
): Promise<AuditEvent | null> {
  if (config.enabled === false) return null;
  const sanitized = sanitizeAuditInput(input);

  return withAppendLock(async () => {
    const area = storageArea();
    if (!area) throw new Error('Extension storage is unavailable.');
    const { record: keyRecord, raw: rawKey } = await loadOrCreateAuditKey();
    const identity = await loadOrCreateIdentity();
    const store = await loadStore();

    const last = store.events[store.events.length - 1];
    if (store.checkpoint) {
      if (store.events.length !== store.checkpoint.count || last?.hash !== store.checkpoint.headHash) {
        throw new AuditChainError('Audit log no longer matches its checkpoint; refusing to append.');
      }
    } else if (store.events.length > 0) {
      throw new AuditChainError('Audit log has events but no checkpoint; refusing to append.');
    }

    const sequence = last ? last.sequence + 1 : 1;
    const prevHash = last ? last.hash : (store.checkpoint?.headHash ?? AUDIT_GENESIS_HASH);
    const base: Omit<AuditEvent, 'hash'> = {
      version: AUDIT_LOG_VERSION,
      id: randomId('evt'),
      sequence,
      timestamp: now,
      type: sanitized.type,
      severity: sanitized.severity ?? 'info',
      source: sanitized.source ?? 'background',
      actorId: await hmacHex(rawKey, identity.actorRaw),
      deviceId: await hmacHex(rawKey, identity.deviceRaw),
      ...(sanitized.policyVersion !== undefined ? { policyVersion: sanitized.policyVersion } : {}),
      ...(sanitized.policyKeys ? { policyKeys: sanitized.policyKeys } : {}),
      ...(sanitized.ruleIds ? { ruleIds: sanitized.ruleIds } : {}),
      ...(sanitized.categories ? { categories: sanitized.categories } : {}),
      ...(sanitized.spanCount !== undefined ? { spanCount: sanitized.spanCount } : {}),
      ...(sanitized.recordCount !== undefined ? { recordCount: sanitized.recordCount } : {}),
      ...(sanitized.confirmedCount !== undefined ? { confirmedCount: sanitized.confirmedCount } : {}),
      ...(sanitized.ignoredCount !== undefined ? { ignoredCount: sanitized.ignoredCount } : {}),
      ...(sanitized.blockedCount !== undefined ? { blockedCount: sanitized.blockedCount } : {}),
      ...(sanitized.overrideCount !== undefined ? { overrideCount: sanitized.overrideCount } : {}),
      ...(sanitized.durationMs !== undefined ? { durationMs: sanitized.durationMs } : {}),
      ...(sanitized.errorCode ? { errorCode: sanitized.errorCode } : {}),
      ...(sanitized.reasonCode ? { reasonCode: sanitized.reasonCode } : {}),
      prevHash,
    };
    const event: AuditEvent = { ...base, hash: await sha256Hex(canonicalAuditEvent(base)) };

    const events = pruneEvents([...store.events, event], config, now);
    const first = events[0];
    const lastKept = events[events.length - 1];
    const checkpoint: AuditCheckpoint = {
      version: AUDIT_LOG_VERSION,
      count: events.length,
      firstSequence: first.sequence,
      firstPrevHash: first.prevHash,
      headHash: lastKept.hash,
      updatedAt: now,
      keyId: keyRecord.keyId,
      hmac: '',
    };
    checkpoint.hmac = await hmacHex(rawKey, canonicalAuditCheckpoint(checkpoint));

    await area.set({
      [AUDIT_STORAGE_KEY]: { version: AUDIT_LOG_VERSION, events, checkpoint },
    });
    // Best-effort: an unreachable host or an unwritable data directory must
    // not fail the append that is already durable in chrome.storage.local.
    try {
      await anchorAuditCheckpoint(checkpoint);
    } catch {
      // Anchoring is a tamper signal, not a durability guarantee.
    }
    return event;
  });
}

/** Chain defect that failed verification; `firstBadSequence` names the offending event when known. */
interface ChainDefect {
  firstBadSequence?: number;
  reason: AuditVerificationResult['reason'];
}

/** Verify one event against its predecessor and the chain's hash links. */
async function verifyAuditEvent(
  event: AuditEvent,
  previous: AuditEvent | undefined,
  firstSequence: number,
  firstPrevHash: string,
): Promise<ChainDefect | null> {
  if (!isAuditEventShape(event)) {
    const invalid = event as Partial<AuditEvent>;
    return {
      firstBadSequence: typeof invalid.sequence === 'number' ? invalid.sequence : undefined,
      reason: 'shape',
    };
  }
  const expectedSequence = previous === undefined ? firstSequence : previous.sequence + 1;
  if (event.sequence !== expectedSequence) {
    return { firstBadSequence: event.sequence, reason: 'sequence' };
  }
  const expectedPrev = previous === undefined ? firstPrevHash : previous.hash;
  if (event.prevHash !== expectedPrev) {
    return { firstBadSequence: event.sequence, reason: 'prev-hash' };
  }
  const { hash, ...withoutHash } = event;
  if ((await sha256Hex(canonicalAuditEvent(withoutHash))) !== hash) {
    return { firstBadSequence: event.sequence, reason: 'hash' };
  }
  return null;
}

/** Confirm the event list matches the checkpoint's count, first link, and head. */
function verifyCheckpointConsistency(
  events: AuditEvent[],
  checkpoint: AuditCheckpoint,
): ChainDefect | null {
  const first = events[0];
  const last = events[events.length - 1];
  if (events.length !== checkpoint.count) return { reason: 'checkpoint-count' };
  if (
    first.sequence !== checkpoint.firstSequence
    || first.prevHash !== checkpoint.firstPrevHash
  ) {
    return { reason: 'checkpoint-first' };
  }
  if (last.hash !== checkpoint.headHash) return { reason: 'checkpoint-head' };
  return null;
}

export async function verifyAuditStore(
  store: AuditLogContainer & { checkpoint: AuditCheckpoint | null },
  rawKey: Uint8Array<ArrayBuffer> | null,
): Promise<AuditVerificationResult> {
  if (store.events.length === 0) {
    if (store.checkpoint && store.checkpoint.count > 0) {
      return { ok: false, count: 0, checkpointOk: false, reason: 'checkpoint-count' };
    }
    return { ok: true, count: 0, checkpointOk: true, reason: 'empty' };
  }

  if (!store.checkpoint) {
    return { ok: false, count: store.events.length, checkpointOk: false, reason: 'checkpoint-missing' };
  }

  let checkpointOk = false;
  if (rawKey) {
    const expected = await hmacHex(rawKey, canonicalAuditCheckpoint(store.checkpoint));
    checkpointOk = expected === store.checkpoint.hmac;
  }
  if (!checkpointOk) {
    return {
      ok: false,
      count: store.events.length,
      checkpointOk: false,
      reason: 'checkpoint-invalid',
    };
  }

  for (let i = 0; i < store.events.length; i += 1) {
    const mismatch = await verifyAuditEvent(
      store.events[i],
      i === 0 ? undefined : store.events[i - 1],
      store.checkpoint.firstSequence,
      store.checkpoint.firstPrevHash,
    );
    if (mismatch) {
      return { ok: false, count: store.events.length, checkpointOk, ...mismatch };
    }
  }

  const mismatch = verifyCheckpointConsistency(store.events, store.checkpoint);
  if (mismatch) {
    return { ok: false, count: store.events.length, checkpointOk, ...mismatch };
  }

  return { ok: true, count: store.events.length, checkpointOk };
}

/**
 * Compare the verified local head with the host's anchor. A missing host or an
 * empty anchor on an empty log leaves the local result unchanged; a non-empty
 * log with no anchor is a gap, and a different head is tampering.
 */
async function applyAuditAnchor(
  store: AuditLogContainer & { checkpoint: AuditCheckpoint | null },
  result: AuditVerificationResult,
): Promise<AuditVerificationResult> {
  if (!result.ok) return result;
  const stored = await readAuditAnchor();
  if (!stored.available) return result;
  const { anchor } = stored;
  if (!anchor) {
    if (store.events.length === 0) return result;
    return { ...result, ok: false, reason: 'anchor-missing' };
  }
  const checkpoint = store.checkpoint;
  if (
    !checkpoint
    || anchor.count !== checkpoint.count
    || anchor.headHash !== checkpoint.headHash
    || anchor.keyId !== checkpoint.keyId
  ) {
    return { ...result, ok: false, reason: 'anchor-mismatch' };
  }
  return result;
}

export async function verifyAuditChain(): Promise<AuditVerificationResult> {
  const store = await loadStore();
  let rawKey: Uint8Array<ArrayBuffer> | null = null;
  try {
    // Handles both OS-keystore-wrapped and legacy raw keys. A missing key is
    // created here only in a profile that has no audit key yet; the log then
    // has no checkpoint to match anyway.
    rawKey = (await loadOrCreateAuditKey()).raw;
  } catch {
    rawKey = null;
  }
  return applyAuditAnchor(store, await verifyAuditStore(store, rawKey));
}

export async function loadAuditEvents(): Promise<AuditEvent[]> {
  return (await loadStore()).events;
}

/** Events after the given audit sequence, ascending. Used by the SIEM export cursor. */
export async function loadAuditEventsSince(sequence: number): Promise<AuditEvent[]> {
  return (await loadAuditEvents()).filter((event) => event.sequence > sequence);
}

/** The current checkpoint, or null when the log is empty. */
export async function loadAuditCheckpoint(): Promise<AuditCheckpoint | null> {
  return (await loadStore()).checkpoint;
}

export async function buildAuditExport(now: number = Date.now()): Promise<AuditExport> {
  const store = await loadStore();
  const area = storageArea();
  let signature: AuditExport['signature'] = null;
  if (area) {
    const result = await area.get(AUDIT_KEY_STORAGE_KEY);
    const stored = result[AUDIT_KEY_STORAGE_KEY] as Partial<AuditKeyRecord> | undefined;
    if (stored?.key && stored.keyId) {
      const rawKey = base64ToBytes(stored.key);
      const body = `${now}\n${store.events.map((event) => event.hash).join('\n')}`;
      signature = {
        algorithm: 'HMAC-SHA-256',
        keyId: stored.keyId,
        value: await hmacHex(rawKey, body),
      };
    }
  }
  return {
    version: AUDIT_LOG_VERSION,
    exportedAt: now,
    checkpoint: store.checkpoint,
    events: store.events,
    signature,
  };
}

/** Remove the log, the audit key, and the pseudonymous identity. */
export async function clearAuditLog(): Promise<void> {
  cachedKey = null;
  cachedIdentity = null;
  const area = storageArea();
  if (!area) return;
  await area.remove(AUDIT_STORAGE_KEY);
  await area.remove(AUDIT_KEY_STORAGE_KEY);
  await area.remove(AUDIT_IDENTITY_STORAGE_KEY);
}

/** Test-only reset of the in-process append queue. */
export function resetAuditQueueForTests(): void {
  appendQueue = Promise.resolve();
  cachedKey = null;
  cachedIdentity = null;
}
