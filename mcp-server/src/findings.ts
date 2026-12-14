/**
 * Metadata-only findings: every type that leaves the MCP server intentionally
 * carries NO matched text. `text` (the original value) is dropped at this
 * boundary — this is the GA1 core guarantee.
 */
import type { PiiSpan } from '../../src/shared/message-types';

/** What a tool response may reveal about a detection. Never the value itself. */
export interface McpFinding {
  type: string;
  start: number;
  end: number;
  score: number;
  source: string;
  rule_id?: string;
  custom_entity_type?: string;
  severity?: string;
}

/**
 * PiiSpan (with original values) → McpFinding (metadata only).
 * Sorted by offset so the same input yields the same response order.
 */
export function toMetadataFindings(spans: PiiSpan[]): McpFinding[] {
  return spans
    .map((span) => {
      const finding: McpFinding = {
        type: span.entity_type,
        // Offsets refer to the UTF-16 code units of the scanned text.
        start: span.start,
        end: span.end,
        score: Math.round(span.score * 1000) / 1000,
        source: span.source,
      };
      if (span.rule_id !== undefined && span.rule_id !== null) finding.rule_id = span.rule_id;
      if (span.custom_entity_type !== undefined && span.custom_entity_type !== null) {
        finding.custom_entity_type = span.custom_entity_type;
      }
      if (span.severity !== undefined && span.severity !== null) finding.severity = span.severity;
      return finding;
    })
    .sort((a, b) => a.start - b.start || a.end - b.end || a.type.localeCompare(b.type));
}

/** Counts per entity type, keys sorted by type name for stable output. */
export function countByType(findings: McpFinding[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const finding of findings) {
    counts[finding.type] = (counts[finding.type] ?? 0) + 1;
  }
  const sorted: Record<string, number> = {};
  for (const type of Object.keys(counts).sort()) sorted[type] = counts[type];
  return sorted;
}

/** Highest severity present, or null when nothing was found. */
export function maxSeverity(findings: McpFinding[]): string | null {
  if (findings.some((f) => f.severity === 'high')) return 'high';
  if (findings.some((f) => f.severity === 'medium')) return 'medium';
  if (findings.some((f) => f.severity === 'low')) return 'low';
  return null;
}

/** UTF-8 byte length of a single code point (1..4). */
function utf8ByteLength(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

export interface Utf16Span {
  start: number;
  end: number;
}

/**
 * The engine reports byte offsets over UTF-8; JavaScript strings are UTF-16.
 * Walks the text once, maps every byte offset to its UTF-16 unit offset and
 * returns spans clamped to the string, in input order.
 */
export function byteSpansToUtf16(text: string, spans: PiiSpan[]): Utf16Span[] {
  const byteToUnit = new Map<number, number>();
  byteToUnit.set(0, 0);
  let byte = 0;
  let unit = 0;
  for (let i = 0; i < text.length; ) {
    const code = text.codePointAt(i)!;
    const units = code > 0xffff ? 2 : 1;
    const width = utf8ByteLength(code);
    // Bytes inside a code point map to the unit where that code point starts.
    for (let b = 1; b < width; b++) byteToUnit.set(byte + b, unit);
    byte += width;
    unit += units;
    i += units;
    byteToUnit.set(byte, unit);
  }
  const lookup = (offset: number): number => {
    if (offset >= byte) return unit;
    return byteToUnit.get(offset) ?? unit;
  };
  return spans.map((span) => {
    const start = Math.min(lookup(span.start), text.length);
    const end = Math.min(Math.max(lookup(span.end), start), text.length);
    return { start, end };
  });
}
