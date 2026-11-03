/**
 * Privacy Guardrail — Review Overlay rendering
 *
 * Pure functions that turn overlay state into the HTML the Svelte components
 * render. Kept free of stores and callbacks so the state model stays about
 * behaviour and this module stays trivially testable.
 */

import type { PiiSpan } from '../../../shared/protocol/message-types';
import type { EntityType } from '../../../shared/protocol/entity-types';
import { byteOffsetToStringIndex } from '../../../shared/text-offsets';
import { highlightClass } from '../shared/entity-group-style';

/** The slice of `SpanState` rendering needs; the model adds interaction flags. */
export interface RenderSpanState {
  span: PiiSpan;
  enabled: boolean;
  entityType: EntityType;
}

/**
 * Returns the replacement string the real anonymiser would emit for a
 * given span. Resolvers may hold per-pass state (e.g. dedup new identities
 * by normalised text), so a fresh resolver is built for every preview
 * rebuild via `PreviewResolverFactory`.
 */
export type PreviewResolver = (span: PiiSpan) => string;
export type PreviewResolverFactory = () => PreviewResolver;

export function truncate(text: string, maxLen: number): string {
  return text.length > maxLen ? text.slice(0, maxLen - 2) + '..' : text;
}

interface RenderSpan {
  span: PiiSpan;
  /** Markup for this span, inserted between the escaped plain-text segments. */
  render: () => string;
}

/**
 * Walk byte-offset spans in start order and stitch their markup into the
 * original text. Later spans that start inside an already-rendered span are
 * dropped: overlaps are handled at detection time, so a second mark there
 * would duplicate the replacement.
 */
function renderSpans(originalText: string, spans: readonly RenderSpan[]): string {
  const sorted = [...spans].sort((a, b) => a.span.start - b.span.start);
  let result = '';
  let cursor = 0;
  for (const { span, render } of sorted) {
    const start = byteOffsetToStringIndex(originalText, span.start);
    const end = byteOffsetToStringIndex(originalText, span.end);
    if (start < cursor) continue;
    result += escapeHtml(originalText.slice(cursor, start));
    result += render();
    cursor = end;
  }
  result += escapeHtml(originalText.slice(cursor));
  return result;
}

function highlightSpanMarkup(
  type: EntityType,
  score: number,
  content: string,
  options: { off?: boolean; dataAttr?: string } = {},
): string {
  const classes = ['pg-highlight', highlightClass(type)];
  if (options.off) classes.push('pg-highlight-off');
  return (
    `<span class="${classes.join(' ')}"${options.dataAttr ?? ''} ` +
    `title="${type} (${(score * 100).toFixed(0)}%)">` +
    `${content}</span>`
  );
}

export function buildHighlightedHtml(
  originalText: string,
  states: readonly RenderSpanState[],
  manuals: readonly PiiSpan[],
): string {
  const spans: RenderSpan[] = [];
  states.forEach((state, index) => {
    if (state.span.inCodeBlock) return;
    spans.push({
      span: state.span,
      render: () =>
        highlightSpanMarkup(state.entityType, state.span.score, escapeHtml(state.span.text), {
          off: !state.enabled,
          dataAttr: ` data-pg-span-index="${index}"`,
        }),
    });
  });
  for (const span of manuals) {
    spans.push({
      span,
      render: () => highlightSpanMarkup(span.entity_type, span.score, escapeHtml(span.text)),
    });
  }
  return renderSpans(originalText, spans);
}

export function buildPreview(
  originalText: string,
  states: readonly RenderSpanState[],
  manuals: readonly PiiSpan[],
  resolver: PreviewResolver,
): string {
  const spans: RenderSpan[] = [...collectApprovedSpans(states), ...manuals].map((span) => ({
    span,
    render: () => highlightSpanMarkup(span.entity_type, span.score, escapeHtml(resolver(span))),
  }));
  return renderSpans(originalText, spans);
}

/**
 * The detector spans the user has left enabled, retyped to the type they
 * approved. Shared by the preview and by `confirm()` so the text pasted and the
 * spans handed to the anonymiser are always the same set.
 */
export function collectApprovedSpans(states: readonly RenderSpanState[]): PiiSpan[] {
  return states
    .filter((state) => state.enabled)
    .map((state) => ({ ...state.span, entity_type: state.entityType }));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
