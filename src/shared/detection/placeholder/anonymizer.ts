import type { PiiSpan } from '../../protocol/message-types';
import type { ReplacementMode } from '../../protocol/settings-types';

import { EntityMap } from './entity-map';
import { byteOffsetToStringIndex } from '../../text-offsets';
import {
  type IdentityVaultData,
  type IdentityRecord,
  upsertEntity,
  activeReplacement,
} from '../../persistence/identity-vault';

export interface AnonymizeResult {
  text: string;
  entityMap: EntityMap;
  /**
   * The replacement rendered for each span, in span order. Callers that need
   * to know which tokens were emitted use this rather than searching `text`:
   * a replacement can be a substring of another, so containment in the
   * rendered text does not mean this pass applied it.
   */
  replacements: string[];
}

/**
 * Vault-aware anonymisation result. In addition to the rendered text and
 * the conversation EntityMap the caller stores for later resolution, it
 * returns the mutated vault data and, in span order, the records the pass
 * referenced. Callers persist `recordsTouched` plus the counters through
 * `recordVaultUsage` so a concurrent writer's records are not overwritten.
 */
export interface VaultAnonymizeResult extends AnonymizeResult {
  vaultData: IdentityVaultData;
  /** One entry per span, in start-offset order. */
  recordsTouched: IdentityRecord[];
}

/**
 * Anonymize text by replacing detected PII spans with typed placeholders,
 * remembering the replacements for this conversation only.
 *
 * This is the production path when `identityVaultEnabled` is off: with no
 * cross-session identity records, each conversation keeps its own
 * placeholder→original pairs. When the setting is on, the paste handler
 * calls `anonymizeWithVault` instead.
 *
 * `spans` must be non-overlapping; run the span merger first.
 */
export function anonymize(
  originalText: string,
  spans: PiiSpan[],
  existingMap?: EntityMap,
): AnonymizeResult {
  const entityMap = existingMap || new EntityMap();
  const { text, replacements } = renderSpans(originalText, spans, (span) => entityMap.add(span));
  return { text, entityMap, replacements };
}

/**
 * Render `spans` into `originalText` with one replacement each, in start
 * order. The resolver owns any bookkeeping its replacement needs — EntityMap
 * entries, vault records — and is called once per span.
 */
function renderSpans(
  originalText: string,
  spans: PiiSpan[],
  resolveReplacement: (span: PiiSpan) => string,
): { text: string; replacements: string[] } {
  if (spans.length === 0) return { text: originalText, replacements: [] };

  // Sort spans by start position (should already be sorted from merger)
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const replacements: string[] = [];

  let result = '';
  let cursor = 0;

  for (const span of sorted) {
    const start = byteOffsetToStringIndex(originalText, span.start);
    const end = byteOffsetToStringIndex(originalText, span.end);
    result += originalText.slice(cursor, start);
    const replacement = resolveReplacement(span);
    replacements.push(replacement);
    result += replacement;
    cursor = end;
  }

  result += originalText.slice(cursor);

  return { text: result, replacements };
}

/**
 * Vault-aware anonymisation. Looks up each detected span in the vault
 * (creating a new record on miss) and emits the record's active replacement
 * — either the typed placeholder or a realistic synthetic value, as decided
 * by that record's stored `replacementMode`.
 *
 * `defaultMode` is consulted only when creating a record, never when
 * rendering an existing one: a record's mode is fixed at creation and
 * edited per record afterwards, so changing the setting does not rewrite
 * identities the vault has already seen.
 *
 * Cross-session/cross-provider consistency is achieved naturally: the
 * vault is shared across all conversations and providers in
 * `chrome.storage.local`, so re-pasting the same identity always yields
 * the same replacement.
 *
 * The returned `entityMap` mirrors the chosen replacements so the
 * de-anonymisation banner can still operate without re-loading the
 * vault, and so the WASM-side merger view remains unaware of the vault.
 *
 * Mutates `vaultData` in place: the caller owns persisting `recordsTouched`
 * and the counters.
 */
export function anonymizeWithVault(
  originalText: string,
  spans: PiiSpan[],
  vaultData: IdentityVaultData,
  defaultMode: ReplacementMode,
  existingMap?: EntityMap,
): VaultAnonymizeResult {
  const entityMap = existingMap || new EntityMap();
  const recordsTouched: IdentityRecord[] = [];
  const { text, replacements } = renderSpans(originalText, spans, (span) => {
    const { record } = upsertEntity(vaultData, span, defaultMode);
    recordsTouched.push(record);

    const replacement = activeReplacement(record);
    entityMap.addExternal(replacement, record.originalText);
    return replacement;
  });

  return { text, entityMap, replacements, vaultData, recordsTouched };
}
