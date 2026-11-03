import { MAX_TEXT_LENGTH } from '../shared/protocol/constants';
import { byteLength } from '../shared/text-offsets';
import { createDebugLogger } from '../shared/logging';
import { isDebugEnabled } from './debug';
import { alignTokensToText, alignmentCoverage, type TokenCharRange } from './token-offsets';

const logger = createDebugLogger('PG:ner', isDebugEnabled);

export interface NerTokenizerLike {
  tokenize(text: string, options?: { add_special_tokens?: boolean }): string[];
  readonly model_max_length?: number;
}

export interface NerTextChunk {
  text: string;
  startChar: number;
  endChar: number;
  startByte: number;
  endByte: number;
}

export interface NerChunkingOptions {
  maxChunkChars?: number;
  overlapChars?: number;
}

export const DEFAULT_NER_CHUNK_OVERLAP_CHARS = 256;

export const DEFAULT_NER_MAX_TOKENS_PER_CHUNK = 480;
export const DEFAULT_NER_CHUNK_OVERLAP_TOKENS = 64;

export const FALLBACK_MAX_CHUNK_CHARS = 800;

function chunkBoundaryEnd(
  text: string,
  start: number,
  targetEnd: number,
  maxChunkChars: number,
): number {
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

export function chunkTextForNer(text: string, options: NerChunkingOptions = {}): NerTextChunk[] {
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
    const endChar = Math.max(
      firstCodePointEnd,
      codePointBoundaryAtOrBefore(
        text,
        chunkBoundaryEnd(text, startChar, targetEnd, maxChunkChars),
      ),
    );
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
    startChar = codePointBoundaryAtOrBefore(
      text,
      Math.max(firstCodePointEnd, endChar - boundedOverlap),
    );
  }

  return chunks;
}

export interface NerTokenChunkingOptions {
  maxTokens?: number;
  overlapTokens?: number;
}

/** Below this share of placed tokens, fall back to the legacy search. */
export const MIN_ALIGNMENT_COVERAGE = 0.8;

/** Positions reserved for '<s>' / '</s>' (or '[CLS]' / '[SEP]'). */
export const SPECIAL_TOKEN_BUDGET = 2;

export function safeTokenize(
  tokenizer: NerTokenizerLike,
  text: string,
  options: { addSpecialTokens?: boolean } = {},
): string[] | null {
  try {
    return tokenizer.tokenize(text, { add_special_tokens: options.addSpecialTokens ?? true });
  } catch {
    // Nothing from the thrown value is logged: the tokenizer's error may echo
    // the text it was given, which is the very PII this extension protects.
    logger.debug('subword split failed');
    return null;
  }
}

export function tokenLimitFor(tokenizer: NerTokenizerLike): number {
  const modelMax = tokenizer.model_max_length;
  if (
    typeof modelMax !== 'number' ||
    !Number.isFinite(modelMax) ||
    modelMax <= SPECIAL_TOKEN_BUDGET
  ) {
    return DEFAULT_NER_MAX_TOKENS_PER_CHUNK;
  }

  return Math.min(DEFAULT_NER_MAX_TOKENS_PER_CHUNK, modelMax - SPECIAL_TOKEN_BUDGET);
}

/** 'index' may itself be unplaced, so scan forward for the first placed token. */
function chunkStartChar(ranges: readonly (TokenCharRange | null)[], index: number): number {
  for (let i = index; i < ranges.length; i += 1) {
    const range = ranges[i];
    if (range) return range.start;
  }
  return 0;
}

/**
 * The boundary must sit on a placed token. Taking the last one at or before the
 * budget keeps the chunk within it; only an unplaced run filling the whole window
 * makes us step past, which costs a few positions but drops no characters.
 */
function chunkBoundaryIndex(
  ranges: readonly (TokenCharRange | null)[],
  tokenStart: number,
  tokenEnd: number,
): number {
  for (let i = Math.min(tokenEnd, ranges.length - 1); i > tokenStart; i -= 1) {
    if (ranges[i]) return i;
  }
  for (let i = tokenEnd + 1; i < ranges.length; i += 1) {
    if (ranges[i]) return i;
  }
  return ranges.length;
}

/**
 * Split text on token boundaries so no chunk exceeds the encoder's position limit.
 * Boundaries come from the aligner, so no chunk cuts a word and no character is
 * dropped between them.
 */
export function chunkTextByTokens(
  text: string,
  tokenizer: NerTokenizerLike,
  options: NerTokenChunkingOptions = {},
): NerTextChunk[] | null {
  if (text.length === 0) return [];

  const maxTokens = options.maxTokens ?? DEFAULT_NER_MAX_TOKENS_PER_CHUNK;
  const overlapTokens = Math.min(
    options.overlapTokens ?? DEFAULT_NER_CHUNK_OVERLAP_TOKENS,
    maxTokens - 1,
  );
  if (maxTokens < 1) throw new Error('NER maxTokens must be at least 1.');
  if (overlapTokens < 0) throw new Error('NER overlapTokens must be non-negative.');

  const pieces = safeTokenize(tokenizer, text, { addSpecialTokens: false });
  if (!pieces) return null;

  const ranges = alignTokensToText(text, pieces, { addSpecialTokens: false });
  if (!ranges.some((range) => range !== null)) return null;

  if (alignmentCoverage(ranges, pieces) < MIN_ALIGNMENT_COVERAGE) return null;
  if (pieces.length <= maxTokens) {
    return [
      {
        text,
        startChar: 0,
        endChar: text.length,
        startByte: 0,
        endByte: byteLength(text),
      },
    ];
  }

  const chunks: NerTextChunk[] = [];
  let tokenStart = 0;

  // Budget in every piece, not just placed ones: an unplaced piece still occupies
  // an encoder position, so counting only placed ones lets a chunk overrun.
  while (tokenStart < pieces.length) {
    const tokenEnd = Math.min(pieces.length, tokenStart + maxTokens);
    // Close on the *next* chunk's first token: characters between tokens have no
    // boundary of their own and would otherwise land in no chunk at all.
    const boundary =
      tokenEnd >= pieces.length ? pieces.length : chunkBoundaryIndex(ranges, tokenStart, tokenEnd);
    const startChar = tokenStart === 0 ? 0 : chunkStartChar(ranges, tokenStart);
    const endChar = boundary >= pieces.length ? text.length : ranges[boundary]!.start;

    chunks.push({
      text: text.slice(startChar, endChar),
      startChar,
      endChar,
      startByte: byteLength(text.slice(0, startChar)),
      endByte: byteLength(text.slice(0, endChar)),
    });

    if (boundary >= pieces.length) break;
    tokenStart = Math.max(tokenStart + 1, boundary - overlapTokens);
  }

  return chunks;
}

/** Retokenize the exact input: slicing and failed alignment can change its budget. */
export function fitChunkToTokenBudget(
  chunk: NerTextChunk,
  tokenizer: NerTokenizerLike,
  maxPositions: number,
): NerTextChunk[] {
  const pieces = safeTokenize(tokenizer, chunk.text);
  if (!pieces) throw new Error('Unable to verify the Local AI input token limit.');
  if (pieces.length <= maxPositions) return [chunk];

  const characters = Array.from(chunk.text);
  if (characters.length < 2) {
    throw new Error('A source character exceeds the Local AI input token limit.');
  }
  const middle = Math.floor(characters.length / 2);
  const overlap = Math.min(
    Math.floor(DEFAULT_NER_CHUNK_OVERLAP_CHARS / 2),
    Math.floor(characters.length / 4),
  );
  const leftEnd = characters.slice(0, middle + overlap).join('').length;
  const rightStart = characters.slice(0, middle - overlap).join('').length;

  return [
    [0, leftEnd],
    [rightStart, chunk.text.length],
  ].flatMap(([start, end]) => {
    const part: NerTextChunk = {
      text: chunk.text.slice(start, end),
      startChar: chunk.startChar + start,
      endChar: chunk.startChar + end,
      startByte: chunk.startByte + byteLength(chunk.text.slice(0, start)),
      endByte: chunk.startByte + byteLength(chunk.text.slice(0, end)),
    };
    return fitChunkToTokenBudget(part, tokenizer, maxPositions);
  });
}
