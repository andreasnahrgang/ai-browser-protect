import type { EntityType, PiiSpan } from './types';

export function shiftSpanToOriginalText(span: PiiSpan, chunk: { startByte: number }): PiiSpan {
  return {
    ...span,
    start: span.start + chunk.startByte,
    end: span.end + chunk.startByte,
  };
}

function spansOverlap(a: PiiSpan, b: PiiSpan): boolean {
  return a.start < b.end && b.start < a.end;
}

function betterNerSpan(a: PiiSpan, b: PiiSpan): PiiSpan {
  if (b.score !== a.score) return b.score > a.score ? b : a;

  const aLength = a.end - a.start;
  const bLength = b.end - b.start;
  if (bLength !== aLength) return bLength > aLength ? b : a;

  if (b.start !== a.start) return b.start < a.start ? b : a;
  return b.end < a.end ? b : a;
}

export function mergeOverlappingNerSpans(spans: PiiSpan[]): PiiSpan[] {
  const spansByType = new Map<EntityType, PiiSpan[]>();

  for (const span of spans) {
    const byType = spansByType.get(span.entity_type) ?? [];
    byType.push(span);
    spansByType.set(span.entity_type, byType);
  }

  const merged: PiiSpan[] = [];
  for (const byType of spansByType.values()) {
    const sorted = [...byType].sort((a, b) => a.start - b.start || a.end - b.end);
    let current: PiiSpan | null = null;

    for (const span of sorted) {
      if (!current) {
        current = span;
        continue;
      }

      if (spansOverlap(current, span)) {
        current = betterNerSpan(current, span);
        continue;
      }

      merged.push(current);
      current = span;
    }

    if (current) merged.push(current);
  }

  return merged.sort((a, b) => a.start - b.start || a.end - b.end);
}
