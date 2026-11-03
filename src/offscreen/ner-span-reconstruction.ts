/**
 * Pure span reconstruction for NER output.
 *
 * Everything here operates on strings, byte offsets and already-decoded token
 * predictions — no model, runtime or extension API is touched. Keeping it
 * separate from the provider's pipeline bootstrap means these rules can be
 * exercised without loading ONNX Runtime or Transformers.js.
 */

import { DEFAULT_NER_MODEL } from '../shared/protocol/ner-catalog';
import type { PiiSpan } from '../shared/protocol/message-types';
import type { CatalogNerModelKey } from '../shared/protocol/settings-types';

import type { EntityType } from '../shared/protocol/entity-types';
import {
  byteLength,
  byteOffsetToStringIndex,
  sliceTextByByteOffsets,
  stringIndexToByteOffset,
} from '../shared/text-offsets';
import { isTokenCharacter, isWordChar } from '../shared/detection/placeholder/regex-utils';
import { mapTransformerLabelToEntityType, passesNerThreshold } from './ner-labels';
import type { TokenCharRange } from './token-offsets';

export type TokenClassificationItem = {
  word: string;
  score: number;
  entity?: string;
  entity_group?: string;
  start?: number;
  end?: number;
  /** Index into 'input_ids'; the join key onto the offset table. Raw output only. */
  index?: number;
};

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

function fallbackCharacterRange(
  text: string,
  item: TokenClassificationItem,
  searchFrom: number,
): { start: number; end: number } | null {
  if (typeof item.start === 'number' && typeof item.end === 'number') {
    return { start: item.start, end: item.end };
  }

  const words = normalizedSearchWords(item.word);

  // Transformers.js does not emit char offsets for token-classification, and
  // uncased models (e.g., distilbert-base-uncased) return lowercased words.
  // Recover the original-text range with a case-insensitive search.
  for (const word of words) {
    const start = text.toLowerCase().indexOf(word.toLowerCase(), searchFrom);
    if (start !== -1) return { start, end: start + word.length };
  }

  return null;
}

function normalizedSearchWords(rawWord: string): string[] {
  const trimmed = rawWord.replace(/^##/, '').trim();
  if (!trimmed) return [];

  const compactPunctuation = trimmed.replace(/\s*([_@:/.-])\s*/g, '$1');
  const compactAllSpaces = trimmed.replace(/\s+/g, '');
  const normalizedWhitespace = trimmed.replace(/\s+/g, ' ');

  return Array.from(
    new Set([trimmed, compactPunctuation, compactAllSpaces, normalizedWhitespace]),
  ).filter(Boolean);
}

function transformerItemToSpan(
  text: string,
  item: TokenClassificationItem,
  searchFrom: number,
  modelKey: CatalogNerModelKey,
): { span: PiiSpan; nextSearchFrom: number } | null {
  const rawLabel = item.entity_group ?? item.entity;
  const entityType = mapTransformerLabelToEntityType(rawLabel, modelKey);
  if (!entityType) return null;

  const range = fallbackCharacterRange(text, item, searchFrom);
  if (!range || range.start >= range.end) return null;

  const start = byteLength(text.slice(0, range.start));
  const end = byteLength(text.slice(0, range.end));
  return {
    span: {
      start,
      end,
      entity_type: entityType,
      score: item.score,
      text: text.slice(range.start, range.end),
      source: 'ner',
      ...(rawLabel ? { nerRawLabel: rawLabel } : {}),
    },
    nextSearchFrom: range.end,
  };
}

interface GapPolicy {
  /** Longest gap the policy accepts, in characters. */
  readonly maxLength: number;
  /** Every character the gap may contain (the empty gap always passes). */
  readonly allowed: RegExp;
}

/**
 * The named rules for whether text between two same-type NER pieces keeps them
 * one entity. They differ because they repair different splits:
 *
 * - `fragment`: two spans the model emitted separately. The tokenizer is why
 *   they are apart, so anything the model already crossed — a comma, a
 *   parenthesis, a line break — is part of the same value.
 * - `token`: consecutive token predictions being grouped into one span. Only
 *   separators that never end a value are crossed, so a comma or a real word
 *   starts a new span.
 * - `identifier`: two halves of one identifier whose middle fell below the
 *   threshold. Only identifier characters can bridge; a separator cannot.
 */
const GAP_POLICIES = {
  fragment: { maxLength: 4, allowed: /^[\s._@:/+\-(),]*$/ },
  token: { maxLength: 3, allowed: /^[ \t._@:/+\-]*$/ },
  identifier: { maxLength: 16, allowed: /^[\p{L}\p{N}_.\-+@]*$/u },
} satisfies Record<string, GapPolicy>;

function matchesGapPolicy(gap: string, policy: keyof typeof GAP_POLICIES): boolean {
  const { maxLength, allowed } = GAP_POLICIES[policy];
  return gap.length <= maxLength && allowed.test(gap);
}

function canMergeAdjacentNerFragments(text: string, previous: PiiSpan, next: PiiSpan): boolean {
  if (previous.entity_type !== next.entity_type || previous.end > next.start) return false;

  const gap = sliceTextByByteOffsets(text, previous.end, next.start);
  return matchesGapPolicy(gap, 'fragment');
}

function mergeAdjacentNerFragments(text: string, spans: PiiSpan[]): PiiSpan[] {
  const merged: PiiSpan[] = [];

  for (const span of spans) {
    const previous = merged[merged.length - 1];
    if (!previous || !canMergeAdjacentNerFragments(text, previous, span)) {
      merged.push(span);
      continue;
    }

    previous.end = span.end;
    previous.score = Math.max(previous.score, span.score);
    previous.text = sliceTextByByteOffsets(text, previous.start, previous.end);
  }

  return merged;
}

function expandSpanToTokenBoundaries(text: string, span: PiiSpan): PiiSpan {
  const originalStart = byteOffsetToStringIndex(text, span.start);
  const originalEnd = byteOffsetToStringIndex(text, span.end);
  let startChar = originalStart;
  let endChar = originalEnd;

  while (startChar > 0 && isTokenCharacter(text.charAt(startChar - 1))) {
    startChar -= 1;
  }
  while (endChar < text.length && isTokenCharacter(text.charAt(endChar))) {
    endChar += 1;
  }

  if (startChar === originalStart && endChar === originalEnd) {
    return span;
  }

  return {
    ...span,
    start: stringIndexToByteOffset(text, startChar),
    end: stringIndexToByteOffset(text, endChar),
    text: text.slice(startChar, endChar),
  };
}

function completePartialWord(text: string, range: TokenCharRange): TokenCharRange {
  let { start, end } = range;

  while (start > 0 && isWordChar(text.charAt(start)) && isWordChar(text.charAt(start - 1))) {
    start -= 1;
  }
  while (end < text.length && isWordChar(text.charAt(end - 1)) && isWordChar(text.charAt(end))) {
    end += 1;
  }

  return { start, end };
}

interface AlignedTokenPrediction {
  entityType: EntityType;
  rawLabel: string;
  score: number;
  range: TokenCharRange;
}

const EMAIL_DOMAIN_TAIL_TYPES: ReadonlySet<EntityType> = new Set<EntityType>([
  'ORGANIZATION',
  'URL',
  'LOCATION',
  'MISC',
]);

const INTRA_RUN_LOOKBACK_SPANS = 3;

/**
 * Clear the spans a widened absorber now covers.
 *
 * Everything after the absorber that ends inside its widened range is gone;
 * a span that still reaches past the absorber's end covers text the absorber
 * does not, so it survives in its original order.
 */
export function absorbTail(out: PiiSpan[], absorberIndex: number): void {
  const absorber = out[absorberIndex];
  const survivors = out.slice(absorberIndex + 1).filter((other) => other.end > absorber.end);
  out.length = absorberIndex + 1;
  out.push(...survivors);
}

/**
 * Rejoin same-type spans that a mislabelled slice split apart mid-identifier.
 *
 * When that middle falls under its own threshold, both ends are redacted and
 * 'tester' of 't.tester@example.invalid' is left in the clear.
 *
 * A span absorbed into an earlier same-type run drops the tail spans that end
 * inside its widened range. A tail span that still reaches past the absorber's
 * end covers text the absorber does not, so it survives as its own span.
 */
function closeIntraRunGaps(
  text: string,
  spans: PiiSpan[],
  modelKey: CatalogNerModelKey,
): PiiSpan[] {
  const out: PiiSpan[] = [];

  for (const span of spans) {
    let mergedInto = -1;

    for (let i = out.length - 1; i >= 0 && i >= out.length - INTRA_RUN_LOOKBACK_SPANS; i -= 1) {
      const candidate = out[i];
      if (candidate.entity_type !== span.entity_type || candidate.end > span.start) continue;

      // An empty bridge counts: the two halves can end up flush.
      if (!matchesGapPolicy(sliceTextByByteOffsets(text, candidate.end, span.start), 'identifier'))
        continue;

      // A confident conflicting label is independent evidence, not a gap to
      // repair. Keep it separate instead of replacing its identity with ours.
      const hasPassingMiddle = out
        .slice(i + 1)
        .some(
          (other) =>
            other.entity_type !== candidate.entity_type &&
            other.start < span.end &&
            other.end > candidate.start &&
            passesNerThreshold(other, modelKey),
        );
      if (hasPassingMiddle) continue;

      // Same-type evidence may support a repair over unlabelled or weak pieces.
      const score = Math.max(candidate.score, span.score);
      if (!passesNerThreshold({ ...candidate, score }, modelKey)) continue;
      candidate.score = score;
      candidate.end = span.end;
      candidate.text = sliceTextByByteOffsets(text, candidate.start, candidate.end);
      mergedInto = i;
      break;
    }

    if (mergedInto === -1) {
      out.push(span);
      continue;
    }

    absorbTail(out, mergedInto);
  }

  return out;
}

function stitchEmailDomains(
  text: string,
  spans: PiiSpan[],
  modelKey: CatalogNerModelKey,
): PiiSpan[] {
  const stitched: PiiSpan[] = [];

  for (const span of spans) {
    const previous = stitched[stitched.length - 1];
    if (
      previous &&
      previous.entity_type === 'EMAIL' &&
      EMAIL_DOMAIN_TAIL_TYPES.has(span.entity_type) &&
      previous.end <= span.start
    ) {
      const gap = sliceTextByByteOffsets(text, previous.end, span.start);
      const joinsAddress = gap === '@' || (gap === '' && previous.text.endsWith('@'));
      const domain = /^[\p{L}\p{N}](?:[\p{L}\p{N}.\-]*[\p{L}\p{N}])?/u.exec(span.text)?.[0];
      if (joinsAddress && domain && passesNerThreshold(previous, modelKey)) {
        previous.end = span.start + byteLength(domain);
        previous.text = sliceTextByByteOffsets(text, previous.start, previous.end);
        const remainder = span.text.slice(domain.length);
        const leadingSpace = /^\s*/u.exec(remainder)![0].length;
        const remainingText = remainder.slice(leadingSpace);
        if (/[\p{L}\p{N}]/u.test(remainingText)) {
          stitched.push({
            ...span,
            start: previous.end + byteLength(remainder.slice(0, leadingSpace)),
            text: remainingText,
          });
        }
        continue;
      }
    }

    stitched.push(span);
  }

  return stitched;
}

/**
 * Build spans from raw per-token predictions using real character offsets.
 *
 * 'ranges' must be the aligner's output for the tokenizer call the model saw, so
 * 'item.index' addresses it directly. Grouping is by entity type and source
 * adjacency, not the model's BIO prefixes.
 *
 * Use the opening score within each whitespace-delimited word, then average the
 * word scores. Email continuation scores decay, but a weak opening word must not
 * determine the confidence of an entire multiword name or organization.
 */
export function alignedTokensToSpans(
  text: string,
  output: readonly TokenClassificationItem[],
  ranges: readonly (TokenCharRange | null)[],
  modelKey: CatalogNerModelKey = DEFAULT_NER_MODEL,
): PiiSpan[] {
  const predictions: AlignedTokenPrediction[] = [];

  for (const item of output) {
    if (typeof item.index !== 'number') continue;

    const rawLabel = item.entity_group ?? item.entity;
    const entityType = mapTransformerLabelToEntityType(rawLabel, modelKey);
    if (!entityType || !rawLabel) continue;

    const range = ranges[item.index];
    if (!range || range.start >= range.end) continue;

    predictions.push({ entityType, rawLabel, score: item.score, range });
  }

  predictions.sort((a, b) => a.range.start - b.range.start || a.range.end - b.range.end);

  const grouped: PiiSpan[] = [];
  let current: { prediction: AlignedTokenPrediction; end: number; wordScores: number[] } | null =
    null;

  const flush = (): void => {
    if (!current) return;
    const range = completePartialWord(text, {
      start: current.prediction.range.start,
      end: current.end,
    });
    grouped.push({
      start: stringIndexToByteOffset(text, range.start),
      end: stringIndexToByteOffset(text, range.end),
      entity_type: current.prediction.entityType,
      score: current.wordScores.reduce((sum, score) => sum + score, 0) / current.wordScores.length,
      text: text.slice(range.start, range.end),
      source: 'ner',
      nerRawLabel: current.prediction.rawLabel,
    });
    current = null;
  };

  for (const prediction of predictions) {
    if (!current) {
      current = { prediction, end: prediction.range.end, wordScores: [prediction.score] };
      continue;
    }

    const sameType = current.prediction.entityType === prediction.entityType;
    const gap =
      prediction.range.start >= current.end ? text.slice(current.end, prediction.range.start) : '';

    if (
      sameType &&
      prediction.range.start >= current.prediction.range.start &&
      matchesGapPolicy(gap, 'token')
    ) {
      if (/\s/u.test(gap)) current.wordScores.push(prediction.score);
      current.end = Math.max(current.end, prediction.range.end);
      continue;
    }

    flush();
    current = { prediction, end: prediction.range.end, wordScores: [prediction.score] };
  }
  flush();

  return stitchEmailDomains(text, closeIntraRunGaps(text, grouped, modelKey), modelKey);
}

export function transformerOutputToSpans(
  text: string,
  output: TokenClassificationItem[],
  modelKey: CatalogNerModelKey = DEFAULT_NER_MODEL,
): PiiSpan[] {
  const spans: PiiSpan[] = [];
  let searchFrom = 0;

  for (const item of output) {
    const converted = transformerItemToSpan(text, item, searchFrom, modelKey);
    if (!converted) continue;

    spans.push(converted.span);
    searchFrom = converted.nextSearchFrom;
  }

  const sorted = spans.sort((a, b) => a.start - b.start);
  return mergeAdjacentNerFragments(text, sorted).map((span) =>
    expandSpanToTokenBoundaries(text, span),
  );
}
