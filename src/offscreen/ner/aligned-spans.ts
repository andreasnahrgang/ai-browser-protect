import { DEFAULT_NER_MODEL } from '../../shared/constants';
import { byteLength, sliceTextByByteOffsets, stringIndexToByteOffset } from '../../shared/text-offsets';
import type { TokenCharRange } from '../token-offsets';
import { mapTransformerLabelToEntityType, passesNerThreshold } from './labels';
import type { EntityType, NerModelKey, PiiSpan, TokenClassificationItem } from './types';

/** A comma, bracket, line break or real word between two fragments ends the entity. */
const JOINABLE_GAP_PATTERN = /^[ \t._@:/+-]*$/;
const MAX_JOINABLE_GAP_CHARS = 3;

function isJoinableGap(gap: string): boolean {
  return gap.length <= MAX_JOINABLE_GAP_CHARS && JOINABLE_GAP_PATTERN.test(gap);
}

function isWordCharacter(char: string): boolean {
  return /^[\p{L}\p{N}_]$/u.test(char);
}

function completePartialWord(text: string, range: TokenCharRange): TokenCharRange {
  let { start, end } = range;

  while (start > 0 && isWordCharacter(text.charAt(start)) && isWordCharacter(text.charAt(start - 1))) {
    start -= 1;
  }
  while (end < text.length && isWordCharacter(text.charAt(end - 1)) && isWordCharacter(text.charAt(end))) {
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

const MAX_INTRA_RUN_GAP_CHARS = 16;

/** Excludes every separator, so a bridge cannot reach across two values. */
const INTRA_RUN_BRIDGE_PATTERN = /^[\p{L}\p{N}_.\-+@]*$/u;

function isBridgeableGap(bridge: string): boolean {
  return bridge.length <= MAX_INTRA_RUN_GAP_CHARS && INTRA_RUN_BRIDGE_PATTERN.test(bridge);
}

const INTRA_RUN_LOOKBACK_SPANS = 3;

/**
 * Rejoin same-type spans that a mislabelled slice split apart mid-identifier.
 *
 * When that middle falls under its own threshold, both ends are redacted and
 * 'tester' of 't.tester@example.invalid' is left in the clear.
 */
function closeIntraRunGaps(text: string, spans: PiiSpan[], modelKey: NerModelKey): PiiSpan[] {
  const out: PiiSpan[] = [];

  for (const span of spans) {
    let mergedInto = -1;

    for (let i = out.length - 1; i >= 0 && i >= out.length - INTRA_RUN_LOOKBACK_SPANS; i -= 1) {
      const candidate = out[i];
      if (candidate.entity_type !== span.entity_type || candidate.end > span.start) continue;

      // An empty bridge counts: the two halves can end up flush.
      if (!isBridgeableGap(sliceTextByByteOffsets(text, candidate.end, span.start))) continue;

      // A confident conflicting label is independent evidence, not a gap to
      // repair. Keep it separate instead of replacing its identity with ours.
      const hasPassingMiddle = out.slice(i + 1).some((other) =>
        other.entity_type !== candidate.entity_type &&
        other.start < span.end && other.end > candidate.start &&
        passesNerThreshold(other, modelKey)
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

    const absorber = out[mergedInto];
    out.splice(
      mergedInto + 1,
      out.length - mergedInto - 1,
      ...out.slice(mergedInto + 1).filter((other) => other.end > absorber.end)
    );
  }

  return out;
}

function stitchEmailDomains(text: string, spans: PiiSpan[], modelKey: NerModelKey): PiiSpan[] {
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
  modelKey: NerModelKey = DEFAULT_NER_MODEL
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
  let current: { prediction: AlignedTokenPrediction; end: number; wordScores: number[] } | null = null;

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
    const gap = prediction.range.start >= current.end
      ? text.slice(current.end, prediction.range.start)
      : '';

    if (sameType && prediction.range.start >= current.prediction.range.start && isJoinableGap(gap)) {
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
