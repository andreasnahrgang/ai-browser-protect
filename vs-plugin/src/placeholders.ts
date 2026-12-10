/**
 * Typed placeholders for the quick fix and paste redaction.
 *
 * Mirrors redact.ts's PlaceholderMap (same value → same placeholder, per-type
 * numbering from 1) — that class is not exported, and mcp-server/src stays
 * untouched. The matched value is only used as a map key: it is never
 * returned, logged or persisted.
 */
import type { PiiSpan } from '../../src/shared/message-types';

/** Placeholder for every span, in document order. */
export function placeholdersFor(spans: PiiSpan[]): string[] {
  const byValue = new Map<string, string>();
  const counters = new Map<string, number>();
  return spans.map((span) => {
    let placeholder = byValue.get(span.text);
    if (placeholder === undefined) {
      const next = counters.get(span.entity_type) ?? 1;
      counters.set(span.entity_type, next + 1);
      placeholder = `[${span.entity_type}_${next}]`;
      byValue.set(span.text, placeholder);
    }
    return placeholder;
  });
}

/**
 * Placeholder for the span at `index`, with the numbering the document would
 * get from a full redaction pass. `undefined` when the index is out of range.
 */
export function placeholderAt(spans: PiiSpan[], index: number): string | undefined {
  return placeholdersFor(spans)[index];
}
