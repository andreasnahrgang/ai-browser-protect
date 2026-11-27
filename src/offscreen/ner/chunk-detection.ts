import { debugLog } from '../debug';
import { alignmentCoverage, alignTokensToText } from '../token-offsets';
import {
  MIN_ALIGNMENT_COVERAGE,
  planChunks,
  safeTokenize,
} from './chunking';
import {
  alignedTokensToSpans,
  mergeOverlappingNerSpans,
  shiftSpanToOriginalText,
  transformerOutputToSpans,
} from './spans';
import { throwIfAborted } from './errors';
import type {
  NerChunkingOptions,
  NerModelKey,
  PiiSpan,
  TokenClassificationPipeline,
} from './types';

export interface ChunkDetectionOptions {
  text: string;
  classifier: TokenClassificationPipeline;
  modelKey: NerModelKey;
  chunking: NerChunkingOptions | undefined;
  signal?: AbortSignal;
}

export async function detectChunkedSpans(
  options: ChunkDetectionOptions
): Promise<{ spans: PiiSpan[]; chunkCount: number }> {
  const { text, classifier, modelKey, chunking, signal } = options;
  throwIfAborted(signal);
  const tokenizer = classifier.tokenizer;
  const chunks = planChunks(text, tokenizer, chunking);
  debugLog('[PG:ner] detect: chunked text', {
    model: modelKey,
    textLength: text.length,
    chunkCount: chunks.length,
    chunkedBy: tokenizer ? 'tokens' : 'characters',
  });
  const spans: PiiSpan[] = [];

  for (let i = 0; i < chunks.length; i += 1) {
    throwIfAborted(signal);
    const chunk = chunks[i];

    // Transformers.js leaves 'start'/'end' undefined, and searching for each
    // predicted fragment puts spans on the wrong words (see token-offsets.ts).
    const pieces = tokenizer ? safeTokenize(tokenizer, chunk.text) : null;
    const ranges = pieces ? alignTokensToText(chunk.text, pieces) : null;
    const coverage = ranges && pieces ? alignmentCoverage(ranges, pieces) : 0;
    const useOffsets = ranges !== null && coverage >= MIN_ALIGNMENT_COVERAGE;

    const chunkStartedAt = performance.now();
    const output = await classifier(
      chunk.text,
      useOffsets ? { aggregation_strategy: 'none' } : { aggregation_strategy: 'simple' }
    );
    throwIfAborted(signal);
    const inferenceMs = Math.round(performance.now() - chunkStartedAt);

    const converted = (
      useOffsets
        ? alignedTokensToSpans(chunk.text, output, ranges, modelKey)
        : transformerOutputToSpans(chunk.text, output, modelKey)
    ).map((span) => shiftSpanToOriginalText(span, chunk));

    debugLog('[PG:ner] detect: chunk inference', {
      chunkIndex: i,
      chunkChars: chunk.text.length,
      tokenCount: pieces?.length,
      offsetMode: useOffsets ? 'aligned' : 'legacy-search',
      alignmentCoverage: Number(coverage.toFixed(3)),
      inferenceMs,
      rawItemCount: output.length,
      convertedSpanCount: converted.length,
    });

    if (!useOffsets) {
      console.warn('[PG:ner] detect: offset alignment unavailable, span positions are approximate', {
        chunkIndex: i,
        hasTokenizer: Boolean(tokenizer),
        alignmentCoverage: Number(coverage.toFixed(3)),
      });
    }

    spans.push(...converted);
  }

  return {
    spans: mergeOverlappingNerSpans(spans),
    chunkCount: chunks.length,
  };
}
