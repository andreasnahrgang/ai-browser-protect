import {
  FALLBACK_MAX_CHUNK_CHARS,
  fitChunkToTokenBudget,
  planChunks,
  type NerTextChunk,
  type NerTokenizerLike,
} from '../../src/offscreen/ner-provider';
import { sliceTextByByteOffsets } from '../../src/shared/text-offsets';

/** Whitespace tokenizer that mimics Metaspace word-initial markers. */
function whitespaceTokenizer(modelMaxLength?: number): NerTokenizerLike {
  return {
    model_max_length: modelMaxLength,
    tokenize(text: string): string[] {
      return text.split(/(\s+)/).filter((part) => part.trim().length > 0).map((word) => `▁${word}`);
    },
  };
}

function words(count: number): string {
  return Array.from({ length: count }, (_, i) => `wort${i}`).join(' ');
}

describe('planChunks — character fallback', () => {
  test('clamps the caller character budget to the fallback cap', () => {
    const text = 'a'.repeat(2500);
    const chunks = planChunks(text, undefined, { maxChunkChars: 1000 });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(FALLBACK_MAX_CHUNK_CHARS);
      expect(chunk.text).toBe(text.slice(chunk.startChar, chunk.endChar));
      expect(sliceTextByByteOffsets(text, chunk.startByte, chunk.endByte)).toBe(chunk.text);
    }
    expect(chunks[0].startChar).toBe(0);
    expect(chunks[chunks.length - 1].endChar).toBe(text.length);
  });

  test('honours a smaller caller character budget', () => {
    const text = words(20);
    const chunks = planChunks(text, undefined, { maxChunkChars: 40 });

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.text.length <= 40)).toBe(true);
  });
});

describe('planChunks — token budgeting', () => {
  test('keeps every planned chunk inside the token limit plus special-token budget', () => {
    const tokenizer = whitespaceTokenizer(6);
    const text = words(12);
    const chunks = planChunks(text, tokenizer, undefined);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(tokenizer.tokenize(chunk.text).length).toBeLessThanOrEqual(6);
      expect(chunk.text).toBe(text.slice(chunk.startChar, chunk.endChar));
    }
    expect(chunks[chunks.length - 1].endChar).toBe(text.length);
  });

  test('propagates a tokenization failure as a Local AI input error', () => {
    const throwing: NerTokenizerLike = {
      tokenize() {
        throw new Error('tokenizer unavailable');
      },
    };

    expect(() => planChunks(words(5), throwing, undefined)).toThrow(
      'Unable to verify the Local AI input token limit.'
    );
  });
});

describe('fitChunkToTokenBudget', () => {
  test('returns the chunk unchanged when it already fits', () => {
    const text = words(3);
    const chunk: NerTextChunk = {
      text,
      startChar: 0,
      endChar: text.length,
      startByte: 0,
      endByte: text.length,
    };

    expect(fitChunkToTokenBudget(chunk, whitespaceTokenizer(512), 5)).toEqual([chunk]);
  });

  test('halves an oversized chunk until every part fits, preserving offsets', () => {
    const text = words(20);
    const chunk: NerTextChunk = {
      text,
      startChar: 0,
      endChar: text.length,
      startByte: 0,
      endByte: text.length,
    };
    const tokenizer = whitespaceTokenizer(512);

    const parts = fitChunkToTokenBudget(chunk, tokenizer, 3);

    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(tokenizer.tokenize(part.text).length).toBeLessThanOrEqual(3);
      expect(part.text).toBe(text.slice(part.startChar, part.endChar));
      expect(sliceTextByByteOffsets(text, part.startByte, part.endByte)).toBe(part.text);
    }
  });

  test('rejects a single character that exceeds the position limit', () => {
    const chunk: NerTextChunk = {
      text: 'a',
      startChar: 0,
      endChar: 1,
      startByte: 0,
      endByte: 1,
    };

    expect(() => fitChunkToTokenBudget(chunk, whitespaceTokenizer(512), 0)).toThrow(
      'A source character exceeds the Local AI input token limit.'
    );
  });
});
