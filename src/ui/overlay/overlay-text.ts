/**
 * Privacy Guardrail — Review Overlay text renderers
 *
 * Pure builders for the highlighted-text and preview HTML shown by the
 * overlay, kept apart from the reactive span state in `overlay-model`.
 */

import type { PiiSpan } from '../../shared/message-types';
import { effectiveEntityLabel } from '../../shared/custom-entity-types';
import { byteOffsetToStringIndex } from '../../shared/text-offsets';
import type { PreviewResolver, SpanState } from './overlay-model';

export function truncate(text: string, maxLen: number): string {
  return text.length > maxLen ? text.slice(0, maxLen - 2) + '..' : text;
}

export function buildHighlightedHtml(
  originalText: string,
  states: SpanState[],
  manuals: PiiSpan[],
): string {
  type Marker =
    | { kind: 'detected'; index: number; state: SpanState }
    | { kind: 'manual'; span: PiiSpan };
  const markers: Marker[] = [];
  states.forEach((state, index) => {
    if (state.span.inCodeBlock) return;
    markers.push({ kind: 'detected', index, state });
  });
  manuals.forEach((span) => markers.push({ kind: 'manual', span }));
  markers.sort((a, b) => {
    const sa = a.kind === 'detected' ? a.state.span.start : a.span.start;
    const sb = b.kind === 'detected' ? b.state.span.start : b.span.start;
    return sa - sb;
  });

  let result = '';
  let cursor = 0;
  for (const marker of markers) {
    const span = marker.kind === 'detected' ? marker.state.span : marker.span;
    const type =
      marker.kind === 'detected' ? marker.state.entityType : span.entity_type;
    const start = byteOffsetToStringIndex(originalText, span.start);
    const end = byteOffsetToStringIndex(originalText, span.end);
    if (start < cursor) continue;
    result += escapeHtml(originalText.slice(cursor, start));
    const enabled = marker.kind === 'detected' ? marker.state.enabled : true;
    const classes = ['pg-highlight', `pg-highlight-${cssToken(type)}`];
    if (!enabled) classes.push('pg-highlight-off');
    const dataAttr =
      marker.kind === 'detected' ? ` data-pg-span-index="${marker.index}"` : '';
    result +=
      `<span class="${classes.join(' ')}"${dataAttr} ` +
      `title="${escapeHtml(type)} (${(span.score * 100).toFixed(0)}%)">` +
      `${escapeHtml(span.text)}</span>`;
    cursor = end;
  }
  result += escapeHtml(originalText.slice(cursor));
  return result;
}

export function buildPreview(
  originalText: string,
  states: SpanState[],
  manuals: PiiSpan[],
  resolver: PreviewResolver | null,
): string {
  const enabled = states
    .filter((s) => s.enabled)
    .map((s) => ({ ...s.span, entity_type: s.entityType }));
  const all = [...enabled, ...manuals].sort((a, b) => a.start - b.start);
  const counters: Record<string, number> = {};
  let result = '';
  let cursor = 0;
  for (const span of all) {
    const start = byteOffsetToStringIndex(originalText, span.start);
    const end = byteOffsetToStringIndex(originalText, span.end);
    if (start < cursor) continue;
    result += escapeHtml(originalText.slice(cursor, start));
    const label = effectiveEntityLabel(span);
    counters[label] = (counters[label] || 0) + 1;
    const token = resolver
      ? resolver(span)
      : `[${label}_${counters[label]}]`;
    result +=
      `<span class="pg-highlight pg-highlight-${cssToken(span.entity_type)}" ` +
      `title="${escapeHtml(label)} (${(span.score * 100).toFixed(0)}%)">` +
      `${escapeHtml(token)}</span>`;
    cursor = end;
  }
  result += escapeHtml(originalText.slice(cursor));
  return result;
}

/** Keep a type/label value safe inside a class attribute. */
function cssToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]/g, '');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
