import type { BenchmarkExample, BenchmarkGoldSpan } from './contracts';
import type { PiiSpan } from '../src/shared/message-types';
import type {
  BenchmarkMatchedSpan,
  BenchmarkScorerOptions,
  BenchmarkUnmatchedDetectedSpan,
  BenchmarkUnmatchedGoldSpan,
} from './scorer';

export interface ScoreExampleResult {
  matches: BenchmarkMatchedSpan[];
  falseNegatives: BenchmarkUnmatchedGoldSpan[];
  falsePositives: BenchmarkUnmatchedDetectedSpan[];
}

interface MatchCandidate {
  goldIndex: number;
  detectionIndex: number;
  overlapBytes: number;
  goldCoverage: number;
  detectionCoverage: number;
  boundaryDrift: number;
  lengthDelta: number;
}

export const DEFAULT_OPTIONS: Required<BenchmarkScorerOptions> = {
  boundaryToleranceBytes: 2,
  minGoldCoverage: 0.8,
  minDetectionCoverage: 0.5,
  sampleLimit: 5,
};

export function scoreExample(
  example: BenchmarkExample,
  detectedSpans: readonly PiiSpan[],
  options: Required<BenchmarkScorerOptions> = DEFAULT_OPTIONS
): ScoreExampleResult {
  const candidates = buildCandidates(example.goldSpans, detectedSpans, options).sort(compareCandidates);
  const usedGold = new Set<number>();
  const usedDetections = new Set<number>();
  const matches: BenchmarkMatchedSpan[] = [];

  for (const candidate of candidates) {
    if (usedGold.has(candidate.goldIndex) || usedDetections.has(candidate.detectionIndex)) continue;

    usedGold.add(candidate.goldIndex);
    usedDetections.add(candidate.detectionIndex);
    const gold = example.goldSpans[candidate.goldIndex];
    const detected = detectedSpans[candidate.detectionIndex];
    matches.push({
      exampleId: example.id,
      gold,
      detected,
      overlapBytes: candidate.overlapBytes,
      goldCoverage: candidate.goldCoverage,
      detectionCoverage: candidate.detectionCoverage,
      typeCorrect: gold.entity_type === detected.entity_type,
    });
  }

  return {
    matches,
    falseNegatives: example.goldSpans
      .map((gold, index) => ({ gold, index }))
      .filter(({ index }) => !usedGold.has(index))
      .map(({ gold }) => ({ exampleId: example.id, gold })),
    falsePositives: detectedSpans
      .map((detected, index) => ({ detected, index }))
      .filter(({ index }) => !usedDetections.has(index))
      .map(({ detected }) => ({ exampleId: example.id, detected })),
  };
}

function buildCandidates(
  goldSpans: readonly BenchmarkGoldSpan[],
  detectedSpans: readonly PiiSpan[],
  options: Required<BenchmarkScorerOptions>
): MatchCandidate[] {
  const candidates: MatchCandidate[] = [];

  goldSpans.forEach((gold, goldIndex) => {
    detectedSpans.forEach((detected, detectionIndex) => {
      const overlapBytes = spanOverlapBytes(gold, detected);
      if (overlapBytes <= 0) return;

      const goldLength = spanLength(gold);
      const detectionLength = spanLength(detected);
      const goldCoverage = overlapBytes / goldLength;
      const detectionCoverage = overlapBytes / detectionLength;
      const boundaryDrift = Math.max(
        Math.max(0, detected.start - gold.start),
        Math.max(0, gold.end - detected.end)
      );

      if (
        boundaryDrift > options.boundaryToleranceBytes ||
        goldCoverage < options.minGoldCoverage ||
        detectionCoverage < options.minDetectionCoverage
      ) {
        return;
      }

      candidates.push({
        goldIndex,
        detectionIndex,
        overlapBytes,
        goldCoverage,
        detectionCoverage,
        boundaryDrift,
        lengthDelta: Math.abs(detectionLength - goldLength),
      });
    });
  });

  return candidates;
}

function compareCandidates(a: MatchCandidate, b: MatchCandidate): number {
  return (
    b.goldCoverage - a.goldCoverage ||
    b.detectionCoverage - a.detectionCoverage ||
    a.boundaryDrift - b.boundaryDrift ||
    a.lengthDelta - b.lengthDelta ||
    a.goldIndex - b.goldIndex ||
    a.detectionIndex - b.detectionIndex
  );
}

function spanOverlapBytes(
  a: Pick<BenchmarkGoldSpan, 'start' | 'end'>,
  b: Pick<PiiSpan, 'start' | 'end'>
): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

function spanLength(span: Pick<BenchmarkGoldSpan | PiiSpan, 'start' | 'end'>): number {
  return Math.max(1, span.end - span.start);
}
