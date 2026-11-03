/**
 * Privacy Guardrail — Identity Vault
 *
 * Global, cross-session, cross-provider mapping between detected PII and
 * the values used to anonymise it. The vault gives three properties that a
 * conversation-scoped EntityMap cannot:
 *
 *   1. **Consistency** — pasting "John Doe" today in ChatGPT and tomorrow in
 *      Claude resolves to the same placeholder/synthetic, so the LLM sees a
 *      stable identity across sessions and the de-anonymisation step never
 *      ambiguates.
 *   2. **User control** — every record is inspectable and editable from the
 *      options page. The user owns the table; pinned records are immune
 *      to automatic mutation.
 *   3. **Synthetic substitution** — each record carries both a typed
 *      placeholder (`[PERSON_3]`) and a realistic synthetic
 *      (`Jordan Park`). Either may be the active replacement, switchable
 *      per record, and the de-anonymiser knows how to reverse both.
 *
 * Storage uses a single `chrome.storage.local` key (`pg_identity_vault`).
 * Records are looked up by both exact original text and a normalised key
 * (lowercase + collapsed whitespace) so that "John Doe" and "john doe"
 * resolve to the same identity.
 *
 * The vault is intentionally NOT placed in `chrome.storage.sync` — vault
 * contents are plaintext PII and must not be replicated across devices
 * without an explicit user action (export/import, future feature).
 */

import type { PiiSpan } from '../protocol/message-types';
import { isReplacementMode, type ReplacementMode } from '../protocol/settings-types';

import { isEntityType, type EntityType } from '../protocol/entity-types';
import { createLogger } from '../logging';

import { formatPlaceholderToken } from '../protocol/constants';
import { generateSyntheticValue, supportsSynthetic } from './synthetic-pool';
import { mutateKey } from './mutation-chain';

/** A single identity stored in the vault. */
export interface IdentityRecord {
  /** Stable identifier (UUIDv4-ish) — used by UI to address the record. */
  id: string;
  /** Original text exactly as first observed. Whitespace preserved. */
  originalText: string;
  /** Normalised form used for lookup: lowercase, collapsed whitespace. */
  normalizedKey: string;
  /** Entity type assigned at creation; user can edit later. */
  entityType: EntityType;
  /** Typed placeholder (e.g. `[PERSON_3]`). Always present. */
  placeholder: string;
  /** Realistic synthetic replacement, pre-generated at creation. May be
   *  empty string for types where no safe synthetic is available; in that
   *  case `replacementMode` is forced back to 'placeholder'. */
  syntheticValue: string;
  /** Which value is currently emitted by the anonymiser. Seeded at creation
   *  from the then-current default; only `applyRecordPatch` changes it. */
  replacementMode: ReplacementMode;
  /** When pinned, automated logic must not mutate this record. The user
   *  is the only writer. Pinned records survive "Clear unused" actions. */
  pinned: boolean;
  /** Free-text note set by the user. Optional. */
  notes?: string;
  /** Wall-clock millis. */
  createdAt: number;
  updatedAt: number;
  lastSeenAt: number;
  /** How often the record has been hit by the anonymiser. */
  usageCount: number;
}

/** Persisted shape of the entire vault. */
export interface IdentityVaultData {
  records: IdentityRecord[];
  /** Monotonic per-type counters used to generate placeholders + synthetic
   *  pool indices. Lives at vault scope so numbering is consistent across
   *  conversations and providers. */
  counters: Partial<Record<EntityType, number>>;
  /** Schema version for future migrations. */
  version: number;
}

/** chrome.storage.local key for the identity vault. */
export const VAULT_STORAGE_KEY = 'pg_identity_vault';
const CURRENT_SCHEMA_VERSION = 1;

const logger = createLogger('PG:vault');

/** Fresh, empty vault state. */
export function emptyVaultData(): IdentityVaultData {
  return { records: [], counters: {}, version: CURRENT_SCHEMA_VERSION };
}

/** Normalise text for lookup: trim + collapse whitespace + lowercase. */
export function normalizeKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Generate an id without depending on `crypto.randomUUID` (which is
 *  available in modern Chromium but not in older test runners). */
function makeId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `pg-${Date.now().toString(36)}-${rand}`;
}

function hasRecordIdentity(r: Partial<IdentityRecord>): boolean {
  return (
    typeof r.id === 'string' &&
    typeof r.originalText === 'string' &&
    typeof r.normalizedKey === 'string' &&
    isEntityType(r.entityType) &&
    typeof r.placeholder === 'string'
  );
}

function hasRecordReplacement(r: Partial<IdentityRecord>): boolean {
  return (
    typeof r.syntheticValue === 'string' &&
    isReplacementMode(r.replacementMode) &&
    typeof r.pinned === 'boolean' &&
    (r.notes === undefined || typeof r.notes === 'string')
  );
}

function hasRecordTimestamps(r: Partial<IdentityRecord>): boolean {
  return (
    typeof r.createdAt === 'number' &&
    typeof r.updatedAt === 'number' &&
    typeof r.lastSeenAt === 'number' &&
    typeof r.usageCount === 'number'
  );
}

/** Validate that a parsed value is a usable record. Used during load to
 *  drop malformed entries instead of crashing the extension. */
function isIdentityRecord(value: unknown): value is IdentityRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<IdentityRecord>;
  return hasRecordIdentity(r) && hasRecordReplacement(r) && hasRecordTimestamps(r);
}

/**
 * Coerce a stored value into a usable {@link IdentityVaultData}.
 *
 * Cold load and every `storage.onChanged` adoption call this, so a record
 * written by another context cannot enter a UI or a write path unvalidated.
 * Malformed records are dropped; a missing or corrupt value yields an empty
 * vault rather than an error.
 */
export function parseIdentityVault(stored: unknown): IdentityVaultData {
  if (!stored || typeof stored !== 'object') return emptyVaultData();
  const candidate = stored as Record<string, unknown>;

  const records = Array.isArray(candidate.records)
    ? candidate.records.filter(isIdentityRecord)
    : [];
  const counters: Partial<Record<EntityType, number>> = {};
  if (candidate.counters && typeof candidate.counters === 'object') {
    for (const [k, v] of Object.entries(candidate.counters)) {
      if (isEntityType(k) && typeof v === 'number' && v >= 0 && Number.isFinite(v)) {
        counters[k] = v;
      }
    }
  }
  return {
    records,
    counters,
    version: typeof candidate.version === 'number' ? candidate.version : CURRENT_SCHEMA_VERSION,
  };
}

/**
 * Load the vault from chrome.storage.local. Always returns a usable
 * IdentityVaultData: an empty one if the context has no storage, the stored
 * value is corrupted, or the read fails. Protection must survive a transient
 * storage error — the alternative is disabling paste review for the page.
 *
 * This is the display/read contract only. A read-merge-write path must use
 * {@link loadIdentityVaultForMerge} instead: substituting an empty vault as the
 * merge base would overwrite the records the failed read was preserving.
 */
export async function loadIdentityVault(): Promise<IdentityVaultData> {
  if (!hasVaultStorage()) return emptyVaultData();
  try {
    const result = await chrome.storage.local.get(VAULT_STORAGE_KEY);
    return parseIdentityVault(result[VAULT_STORAGE_KEY]);
  } catch (err) {
    logger.warn('vault load failed; continuing with an empty vault', err);
    return emptyVaultData();
  }
}

/**
 * The merge base for a read-merge-write. Unlike {@link loadIdentityVault} it
 * does not paper over a failed read: an empty substitute would be written over
 * every record the caller did not send, so the rejection aborts the write and
 * leaves storage untouched.
 */
async function loadIdentityVaultForMerge(): Promise<IdentityVaultData> {
  const result = await chrome.storage.local.get(VAULT_STORAGE_KEY);
  return parseIdentityVault(result[VAULT_STORAGE_KEY]);
}

// --- Persistence ---------------------------------------------------------
// Content scripts (one per tab) and the options page all read the vault,
// mutate their own copy, and write it back. A plain last-write-wins `set()`
// silently dropped identities created or edited by another context while a
// copy was in memory, and could hand out placeholder numbers that were
// already in use. Every write is therefore a read-merge-write, serialized
// through the shared per-key chain so concurrent pastes cannot interleave
// between the read and the write.

/**
 * Whether this context can reach `chrome.storage.local`.
 *
 * `chrome` is undefined in non-extension contexts (tests without the
 * harness); callers degrade to an empty vault rather than failing.
 */
function hasVaultStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

/** The cumulative fields of a record, folded so neither side regresses. */
type RecordUsage = Pick<IdentityRecord, 'usageCount' | 'lastSeenAt'>;

function mergeUsageCounters(existing: RecordUsage, incoming: RecordUsage): RecordUsage {
  return {
    usageCount: Math.max(existing.usageCount, incoming.usageCount),
    lastSeenAt: Math.max(existing.lastSeenAt, incoming.lastSeenAt),
  };
}

/**
 * Combine a stored record with the caller's copy. Record content (pinned,
 * notes, replacement mode, …) belongs to the explicit writer, while usage is
 * cumulative evidence of what the anonymiser has done and must never regress
 * because a stale copy was saved after another tab recorded a hit.
 */
function mergeRecord(existing: IdentityRecord, incoming: IdentityRecord): IdentityRecord {
  return {
    ...incoming,
    ...mergeUsageCounters(existing, incoming),
    updatedAt: Math.max(existing.updatedAt, incoming.updatedAt),
  };
}

/**
 * Fold incoming per-type counters into `counters`, keeping the larger value.
 * Counters are allocation watermarks: a stale writer that saw an older
 * snapshot must never rewind numbering another context already handed out.
 */
function mergeCounterValues(counters: Partial<Record<EntityType, number>>, incoming: object): void {
  for (const [type, count] of Object.entries(incoming)) {
    if (!isEntityType(type)) continue;
    if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) continue;
    counters[type] = Math.max(counters[type] ?? 0, count);
  }
}

function mergeVaultData(stored: IdentityVaultData, incoming: IdentityVaultData): IdentityVaultData {
  const records = new Map(stored.records.map((record) => [record.id, record]));
  for (const record of incoming.records) {
    const existing = records.get(record.id);
    records.set(record.id, existing ? mergeRecord(existing, record) : record);
  }

  const counters: Partial<Record<EntityType, number>> = { ...stored.counters };
  mergeCounterValues(counters, incoming.counters);

  return {
    records: [...records.values()],
    counters,
    version: Math.max(stored.version, incoming.version),
  };
}

/**
 * Merge the records of an exported vault file into `target`, in place.
 *
 * Import is additive. A candidate is appended only when neither its id nor
 * its `entityType::normalizedKey` identity is already present, so a file can
 * never overwrite — or unpin — a record the user already owns. Deletion is
 * never expressed by an export, so records missing from the file leave the
 * vault untouched. Entries are validated with the same predicate
 * `loadIdentityVault` uses, and `normalizedKey` is recomputed from
 * `originalText` so a hand-edited file cannot add a record whose lookup key
 * disagrees with its own text.
 *
 * Returns the number of records appended. Callers persist `target`.
 */
export function mergeImportedVaultRecords(
  target: IdentityVaultData,
  rawRecords: unknown,
  rawCounters?: unknown,
): number {
  const existingIds = new Set(target.records.map((record) => record.id));
  const existingKeys = new Set(
    target.records.map((record) => `${record.entityType}::${record.normalizedKey}`),
  );

  let added = 0;
  for (const candidate of Array.isArray(rawRecords) ? rawRecords : []) {
    if (!isIdentityRecord(candidate)) continue;
    const record = { ...candidate, normalizedKey: normalizeKey(candidate.originalText) };
    const key = `${record.entityType}::${record.normalizedKey}`;
    if (existingIds.has(record.id) || existingKeys.has(key)) continue;
    target.records.push(record);
    existingIds.add(record.id);
    existingKeys.add(key);
    added += 1;
  }

  if (rawCounters && typeof rawCounters === 'object') {
    mergeCounterValues(target.counters, rawCounters);
  }
  target.version = Math.max(target.version, CURRENT_SCHEMA_VERSION);
  return added;
}

/**
 * Persist an edited snapshot (options page: record edits, imports). The
 * write re-reads storage first, so identities another context created while
 * this snapshot was in memory survive and counters never move backwards.
 * Removals cannot be expressed this way — a record missing from the snapshot
 * is indistinguishable from one created after it loaded — so they go through
 * `removeVaultRecordsFromStorage`.
 */
export function saveIdentityVault(data: IdentityVaultData): Promise<void> {
  return mutateKey(VAULT_STORAGE_KEY, async () => {
    if (!hasVaultStorage()) return;
    const stored = await loadIdentityVaultForMerge();
    await chrome.storage.local.set({ [VAULT_STORAGE_KEY]: mergeVaultData(stored, data) });
  });
}

/**
 * Persist what the anonymiser just did (content scripts). Existing records
 * keep their user-owned fields and only accumulate usage; records this
 * context has not seen before are appended, and counters take the per-type
 * max. This is what lets two tabs paste at once without clobbering each
 * other's identities or the options page edits.
 */
export function recordVaultUsage(
  touched: readonly IdentityRecord[],
  counters: Partial<Record<EntityType, number>>,
): Promise<void> {
  return mutateKey(VAULT_STORAGE_KEY, async () => {
    if (!hasVaultStorage()) return;
    const stored = await loadIdentityVaultForMerge();
    const records = new Map(stored.records.map((record) => [record.id, record]));

    for (const record of touched) {
      const existing = records.get(record.id);
      if (!existing) {
        records.set(record.id, record);
        continue;
      }
      const usage = mergeUsageCounters(existing, record);
      existing.usageCount = usage.usageCount;
      existing.lastSeenAt = usage.lastSeenAt;
    }

    const mergedCounters: Partial<Record<EntityType, number>> = { ...stored.counters };
    mergeCounterValues(mergedCounters, counters);

    await chrome.storage.local.set({
      [VAULT_STORAGE_KEY]: {
        records: [...records.values()],
        counters: mergedCounters,
        version: Math.max(stored.version, CURRENT_SCHEMA_VERSION),
      },
    });
  });
}

/**
 * Remove records by id from storage. The merge in `saveIdentityVault`
 * preserves records the caller never saw, so an actual deletion has to be its
 * own operation. Runs after any write already queued, so a delete cannot be
 * undone by a stale snapshot that was captured before it.
 */
export function removeVaultRecordsFromStorage(ids: readonly string[]): Promise<void> {
  const doomed = new Set(ids);
  return mutateKey(VAULT_STORAGE_KEY, async () => {
    if (!hasVaultStorage() || doomed.size === 0) return;
    const stored = await loadIdentityVaultForMerge();
    await chrome.storage.local.set({
      [VAULT_STORAGE_KEY]: {
        ...stored,
        records: stored.records.filter((record) => !doomed.has(record.id)),
      },
    });
  });
}

/** Remove a single record from storage. */
export function removeVaultRecord(id: string): Promise<void> {
  return removeVaultRecordsFromStorage([id]);
}

/** Look up a record by normalised key + entity type. Returns undefined if
 *  there is no match. Lookup is intentionally type-scoped so the same text
 *  detected as different types (e.g. ambiguous "Berlin" — LOCATION vs
 *  ORGANIZATION) yields independent records. */
export function findRecord(
  data: IdentityVaultData,
  text: string,
  entityType: EntityType,
): IdentityRecord | undefined {
  const key = normalizeKey(text);
  return data.records.find((r) => r.entityType === entityType && r.normalizedKey === key);
}

/** All records, sorted most-recently-seen first. Cheap to compute and
 *  convenient for UI rendering. */
export function recordsByRecency(data: IdentityVaultData): IdentityRecord[] {
  return [...data.records].sort((a, b) => b.lastSeenAt - a.lastSeenAt);
}

/**
 * Value the anonymiser emits for `record`. The record's stored mode decides;
 * synthetic falls back to placeholder when `syntheticValue` is empty (i.e.
 * the type opted out of synthetic). There is no caller-supplied default:
 * `replacementMode` is fixed when the record is created and afterwards
 * changed only through `applyRecordPatch`.
 */
export function activeReplacement(record: IdentityRecord): string {
  if (record.replacementMode === 'synthetic' && record.syntheticValue) {
    return record.syntheticValue;
  }
  return record.placeholder;
}

/** A single numbered replacement for an entity type. */
export interface ReplacementAllocation {
  /** 1-based index within the entity type (and zero-based synthetic pool
   *  index + 1). */
  index: number;
  /** Typed placeholder, e.g. `[PERSON_3]`. */
  placeholder: string;
  /** Synthetic value, or '' when the type has no safe synthetic. */
  synthetic: string;
  /** Value to emit under the requested mode; synthetic falls back to the
   *  placeholder when the type has none. */
  emitted: string;
}

/**
 * Single source of truth for replacement numbering. `counters` holds the
 * last allocated index per type (absent/0 means nothing allocated yet), so
 * the vault, the conversation EntityMap, and the overlay preview all agree
 * on which placeholder the next paste will receive.
 *
 * Pure: it reads `counters` without advancing them. Callers commit with
 * `commitAllocation` only after accepting the allocation, which lets the
 * preview preview a whole pass from a scratch copy.
 */
export function allocateReplacement(
  counters: Partial<Record<EntityType, number>>,
  entityType: EntityType,
  mode: ReplacementMode,
): ReplacementAllocation {
  const lastIndex = counters[entityType] ?? 0;
  const index = lastIndex + 1;
  const placeholderText = formatPlaceholderToken(entityType, index);
  const synthetic = supportsSynthetic(entityType)
    ? (generateSyntheticValue(entityType, lastIndex /* zero-based pool index */) ?? '')
    : '';
  return {
    index,
    placeholder: placeholderText,
    synthetic,
    emitted: mode === 'synthetic' && synthetic ? synthetic : placeholderText,
  };
}

/** Advance `counters` past an allocation returned by `allocateReplacement`. */
export function commitAllocation(
  counters: Partial<Record<EntityType, number>>,
  entityType: EntityType,
  allocation: ReplacementAllocation,
): void {
  counters[entityType] = allocation.index;
}

/** Internal helper — pick the placeholder index and pre-generate the
 *  synthetic value based on the per-type counter. Bumps the counter. */
function provisionPlaceholderAndSynthetic(
  data: IdentityVaultData,
  entityType: EntityType,
): { placeholderText: string; syntheticValue: string } {
  const allocation = allocateReplacement(data.counters, entityType, 'placeholder');
  commitAllocation(data.counters, entityType, allocation);
  return { placeholderText: allocation.placeholder, syntheticValue: allocation.synthetic };
}

/**
 * Result of upsertEntity: tells the caller whether a new record was
 * created so the UI can show feedback ("Added 'John Doe' to the vault").
 */
export interface UpsertResult {
  record: IdentityRecord;
  created: boolean;
}

/**
 * Look up or create a record for a detected span. The vault counter is
 * advanced only on creation, so re-pasting the same name many times never
 * inflates the placeholder index.
 *
 * Caller is responsible for persisting the updated `data` afterwards via
 * `saveIdentityVault`. Batching multiple upserts before a single save is
 * recommended to minimise storage round-trips.
 *
 * @param data — vault state, mutated in place.
 * @param span — detected PII span; only `text` and `entity_type` are read.
 * @param defaultMode — mode assigned to a newly created record. Ignored for
 *   identities already in the vault: their stored `replacementMode` is the
 *   user's last choice and changes only through `applyRecordPatch`.
 * @param now — current timestamp; injected for deterministic tests.
 */
export function upsertEntity(
  data: IdentityVaultData,
  span: PiiSpan,
  defaultMode: ReplacementMode = 'placeholder',
  now: number = Date.now(),
): UpsertResult {
  const existing = findRecord(data, span.text, span.entity_type);
  if (existing) {
    existing.lastSeenAt = now;
    existing.usageCount += 1;
    // Update updatedAt only when a non-trivial mutation happens; bumping
    // it on every paste would make "recently edited" sorting useless.
    return { record: existing, created: false };
  }

  const { placeholderText, syntheticValue } = provisionPlaceholderAndSynthetic(
    data,
    span.entity_type,
  );

  // Seed the mode only on creation. This is what makes the setting a
  // "default" rather than a switch: an identity the user has already seen
  // keeps the mode it was assigned (or the user later chose), so changing
  // the setting never silently rewrites existing records.
  const initialMode: ReplacementMode =
    defaultMode === 'synthetic' && syntheticValue ? 'synthetic' : 'placeholder';

  const record: IdentityRecord = {
    id: makeId(),
    originalText: span.text,
    normalizedKey: normalizeKey(span.text),
    entityType: span.entity_type,
    placeholder: placeholderText,
    syntheticValue,
    replacementMode: initialMode,
    pinned: false,
    createdAt: now,
    updatedAt: now,
    lastSeenAt: now,
    usageCount: 1,
  };
  data.records.push(record);
  return { record, created: true };
}

/** Apply a patch to an in-memory record. Returns the updated record, or
 *  undefined if no matching id exists. Callers persist separately. */
export function applyRecordPatch(
  data: IdentityVaultData,
  id: string,
  patch: Partial<
    Pick<IdentityRecord, 'replacementMode' | 'syntheticValue' | 'pinned' | 'notes' | 'entityType'>
  >,
  now: number = Date.now(),
): IdentityRecord | undefined {
  const record = data.records.find((r) => r.id === id);
  if (!record) return undefined;

  if (patch.replacementMode !== undefined) {
    // Don't allow synthetic mode for records that have no synthetic
    // value (e.g. PASSWORD); silently coerce to placeholder.
    record.replacementMode =
      patch.replacementMode === 'synthetic' && !record.syntheticValue
        ? 'placeholder'
        : patch.replacementMode;
  }
  if (patch.syntheticValue !== undefined) {
    record.syntheticValue = patch.syntheticValue;
  }
  if (patch.pinned !== undefined) {
    record.pinned = patch.pinned;
  }
  if (patch.notes !== undefined) {
    record.notes = patch.notes;
  }
  if (patch.entityType !== undefined) {
    record.entityType = patch.entityType;
  }
  record.updatedAt = now;
  return record;
}

/** Remove a record from the in-memory snapshot. Returns true if removed,
 *  false if no such id. Callers persist separately. */
export function applyRecordDelete(data: IdentityVaultData, id: string): boolean {
  const idx = data.records.findIndex((r) => r.id === id);
  if (idx === -1) return false;
  data.records.splice(idx, 1);
  return true;
}
