import { DEFAULT_NER_MODEL } from '../../shared/constants';
import {
  byteLength,
  byteOffsetToStringIndex,
  sliceTextByByteOffsets,
  stringIndexToByteOffset,
} from '../../shared/text-offsets';
import { mapTransformerLabelToEntityType } from './labels';
import type { NerModelKey, PiiSpan, TokenClassificationItem } from './types';

function fallbackCharacterRange(
  text: string,
  item: TokenClassificationItem,
  searchFrom: number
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
    new Set([trimmed, compactPunctuation, compactAllSpaces, normalizedWhitespace])
  ).filter(Boolean);
}

function transformerItemToSpan(
  text: string,
  item: TokenClassificationItem,
  searchFrom: number,
  modelKey: NerModelKey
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

function canMergeAdjacentNerFragments(text: string, previous: PiiSpan, next: PiiSpan): boolean {
  if (previous.entity_type !== next.entity_type || previous.end > next.start) return false;

  const gap = sliceTextByByteOffsets(text, previous.end, next.start);
  return gap.length <= 4 && /^[\s._@:/+\-(),]*$/.test(gap);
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

function isTokenCharacter(char: string): boolean {
  return /^[\p{L}\p{N}_-]$/u.test(char);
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

export function transformerOutputToSpans(
  text: string,
  output: TokenClassificationItem[],
  modelKey: NerModelKey = DEFAULT_NER_MODEL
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
    expandSpanToTokenBoundaries(text, span)
  );
}
