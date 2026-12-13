import type { EntityType, PiiSpan } from './message-types';
import { placeholder } from './constants';
import { generateSyntheticValue, supportsSynthetic } from './synthetic-pool';
import type { IdentityRecord, IdentityVaultData, ReplacementMode } from './identity-vault';

/** Normalise text for lookup: trim + collapse whitespace + lowercase. */
export function normalizeKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Generate an id without depending on `crypto.randomUUID` (which is
 *  available in modern Chromium but not in older test runners). Uses Web
 *  Crypto when present so vault record ids are not predictable. */
function makeId(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(8);
    cryptoObj.getRandomValues(bytes);
    const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `pg-${Date.now().toString(36)}-${rand}`;
  }
  // Fallback for runtimes without Web Crypto (older test runners).
  const rand = Math.random().toString(36).slice(2, 10);
  return `pg-${Date.now().toString(36)}-${rand}`;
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
  return data.records.find(
    (r) => r.entityType === entityType && r.normalizedKey === key,
  );
}

/** All records, sorted most-recently-seen first. Cheap to compute and
 *  convenient for UI rendering. */
export function recordsByRecency(data: IdentityVaultData): IdentityRecord[] {
  return [...data.records].sort((a, b) => b.lastSeenAt - a.lastSeenAt);
}

/**
 * Decide which value the anonymiser should emit for a given record under
 * a given default mode. Synthetic falls back to placeholder when the
 * record's syntheticValue is empty (i.e. type opted out of synthetic).
 */
export function activeReplacement(
  record: IdentityRecord,
  defaultMode: ReplacementMode,
): string {
  const mode = record.replacementMode ?? defaultMode;
  if (mode === 'synthetic' && record.syntheticValue) {
    return record.syntheticValue;
  }
  return record.placeholder;
}

/** Internal helper — pick the placeholder index and pre-generate the
 *  synthetic value based on the per-type counter. Bumps the counter. */
function provisionPlaceholderAndSynthetic(
  data: IdentityVaultData,
  entityType: EntityType,
): { placeholderText: string; syntheticValue: string } {
  const current = data.counters[entityType] ?? 0;
  const idx = current + 1;
  data.counters[entityType] = idx;

  const placeholderText = placeholder(entityType, idx);
  const synthetic = supportsSynthetic(entityType)
    ? generateSyntheticValue(entityType, current /* zero-based pool index */)
    : null;
  return { placeholderText, syntheticValue: synthetic ?? '' };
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
 * @param span — detected PII span (text + entity type are the primary
 *   inputs; score and offsets are recorded only for telemetry).
 * @param now — current timestamp; injected for deterministic tests.
 */
export function upsertEntity(
  data: IdentityVaultData,
  span: PiiSpan,
  now: number = Date.now(),
  defaultMode: ReplacementMode = 'placeholder',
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

  // Honor the global default unless this type has no synthetic to offer,
  // in which case fall back to placeholder so the record isn't stranded
  // in a mode it can never satisfy.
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

/** Update fields on a record by id. Returns the updated record, or
 *  undefined if no matching id exists. */
export function updateRecord(
  data: IdentityVaultData,
  id: string,
  patch: Partial<
    Pick<
      IdentityRecord,
      'replacementMode' | 'syntheticValue' | 'pinned' | 'notes' | 'entityType'
    >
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

/** Delete a record by id. Returns true if removed, false if no such id. */
export function deleteRecord(data: IdentityVaultData, id: string): boolean {
  const idx = data.records.findIndex((r) => r.id === id);
  if (idx === -1) return false;
  data.records.splice(idx, 1);
  return true;
}

/**
 * Build a quick-lookup index from active replacement value (placeholder
 * OR synthetic) back to the record. Used by the de-anonymiser to reverse
 * either form.
 *
 * Note: synthetic values can collide with strings naturally appearing in
 * model output ("Riley Bennett" might also be the name of a real person
 * the user is asking about). Caller must use word-boundary matching to
 * minimise false positives — see `de-anonymizer.ts` for the wrapping.
 */
export function buildReverseIndex(
  data: IdentityVaultData,
): Map<string, IdentityRecord> {
  const map = new Map<string, IdentityRecord>();
  for (const record of data.records) {
    map.set(record.placeholder, record);
    if (record.syntheticValue) {
      // Last-write-wins on synthetic collisions across records: rare,
      // but possible if two PERSON records were assigned the same name.
      // The vault counter is supposed to prevent this; we log it for
      // defensive tracing.
      if (map.has(record.syntheticValue)) {
        console.warn(
          '[PG:vault] synthetic value collision',
          record.syntheticValue,
        );
      }
      map.set(record.syntheticValue, record);
    }
  }
  return map;
}
