/**
 * Typed-placeholder redaction over the WASM engine.
 *
 * Mirrors the dedupe semantics of src/shared/entity-map.ts (same value →
 * same placeholder, per-type numbering from 1) without importing the
 * extension's constants chain, which is coupled to browser settings.
 * Original values stay in process memory only and are never returned.
 */
import type { DetectionOptions, PiiSpan } from '../../src/shared/message-types';
import { detectPii } from './engine';
import { McpFinding, byteSpansToUtf16, countByType, toMetadataFindings } from './findings';

export interface RedactResult {
  text: string;
  replaced: number;
  by_type: Record<string, number>;
  findings: McpFinding[];
  ms: number;
}

class PlaceholderMap {
  private byValue = new Map<string, string>();
  private counters = new Map<string, number>();

  add(span: PiiSpan): string {
    const existing = this.byValue.get(span.text);
    if (existing !== undefined) return existing;
    const idx = this.counters.get(span.entity_type) ?? 1;
    this.counters.set(span.entity_type, idx + 1);
    const placeholder = `[${span.entity_type}_${idx}]`;
    this.byValue.set(span.text, placeholder);
    return placeholder;
  }
}

export async function redactText(
  text: string,
  options?: DetectionOptions
): Promise<RedactResult> {
  const started = Date.now();
  const spans = await detectPii(text, options);
  const units = byteSpansToUtf16(text, spans);
  const map = new PlaceholderMap();
  const pieces: string[] = [];
  const usedSpans: PiiSpan[] = [];
  let cursor = 0;
  spans.forEach((span, index) => {
    const at = units[index];
    if (!at) return;
    if (at.start < cursor) return; // defensive: skip overlapping spans
    pieces.push(text.slice(cursor, at.start));
    pieces.push(map.add(span));
    usedSpans.push(span);
    cursor = at.end;
  });
  pieces.push(text.slice(cursor));
  return {
    text: pieces.join(''),
    replaced: usedSpans.length,
    by_type: countByType(toMetadataFindings(usedSpans)),
    findings: toMetadataFindings(usedSpans),
    ms: Date.now() - started,
  };
}
