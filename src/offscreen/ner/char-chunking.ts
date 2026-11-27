import { MAX_TEXT_LENGTH } from '../../shared/constants';
import { byteLength } from '../../shared/text-offsets';
import type {
  NerChunkingOptions,
  NerTextChunk,
} from './types';

export const DEFAULT_NER_CHUNK_OVERLAP_CHARS = 256;

function chunkBoundaryEnd(text: string, start: number, targetEnd: number, maxChunkChars: number): number {
  if (targetEnd >= text.length) return text.length;

  const minEnd = Math.min(targetEnd, start + Math.max(1, Math.floor(maxChunkChars * 0.6)));
  for (let index = targetEnd; index > minEnd; index -= 1) {
    if (/\s/.test(text.charAt(index - 1))) {
      return index;
    }
  }

  return targetEnd;
}

function codePointBoundaryAtOrBefore(text: string, index: number): number {
  const current = text.charCodeAt(index);
  const previous = text.charCodeAt(index - 1);
  return current >= 0xdc00 && current <= 0xdfff && previous >= 0xd800 && previous <= 0xdbff
    ? index - 1
    : index;
}

export function chunkTextForNer(
  text: string,
  options: NerChunkingOptions = {}
): NerTextChunk[] {
  if (text.length === 0) return [];

  const maxChunkChars = options.maxChunkChars ?? MAX_TEXT_LENGTH;
  const overlapChars = options.overlapChars ?? DEFAULT_NER_CHUNK_OVERLAP_CHARS;
  if (maxChunkChars < 1) {
    throw new Error('NER maxChunkChars must be at least 1.');
  }
  if (overlapChars < 0) {
    throw new Error('NER overlapChars must be non-negative.');
  }

  const boundedOverlap = Math.min(overlapChars, Math.max(0, maxChunkChars - 1));
  const chunks: NerTextChunk[] = [];
  let startChar = 0;

  while (startChar < text.length) {
    const targetEnd = Math.min(text.length, startChar + maxChunkChars);
    const firstCodePointEnd = startChar + String.fromCodePoint(text.codePointAt(startChar)!).length;
    const endChar = Math.max(firstCodePointEnd, codePointBoundaryAtOrBefore(
      text, chunkBoundaryEnd(text, startChar, targetEnd, maxChunkChars)
    ));
    const startByte = byteLength(text.slice(0, startChar));
    const endByte = byteLength(text.slice(0, endChar));
    chunks.push({
      text: text.slice(startChar, endChar),
      startChar,
      endChar,
      startByte,
      endByte,
    });

    if (endChar >= text.length) break;
    startChar = codePointBoundaryAtOrBefore(text, Math.max(firstCodePointEnd, endChar - boundedOverlap));
  }

  return chunks;
}
