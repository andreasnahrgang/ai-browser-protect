import type { BenchmarkExample, BenchmarkGoldSpan } from './contracts';
import {
  scoreBenchmarkDetections,
  type BenchmarkMatchedSpan,
  type BenchmarkScoreResult,
  type BenchmarkUnmatchedDetectedSpan,
  type BenchmarkUnmatchedGoldSpan,
} from './scorer';
import type { BenchmarkDetectionRunResult } from './detection-harness';
import type { EntityType, PiiSpan } from '../src/shared/message-types';
import {
  formatBenchmarkReport,
  formatFalseNegativeSample,
  formatFalsePositiveSample,
} from './report-format';

export interface BenchmarkLatencySummary {
  totalWallMs: number;
  perExampleMs: LatencyDistribution;
  nerMs?: LatencyDistribution;
  modelLoadMs?: number;
}

export interface LatencyDistribution {
  count: number;
  totalMs: number;
  averageMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
}

export interface BenchmarkReportSample {
  exampleId: string;
  entityType: EntityType;
  spanText: string;
  start: number;
  end: number;
  context: string;
  detectedEntityType?: EntityType;
  score?: number;
}

export interface BenchmarkExampleReport {
  id: string;
  language: BenchmarkExample['language'];
  lengthBucket: BenchmarkExample['lengthBucket'];
  goldSpans: BenchmarkGoldSpan[];
  detectedSpans: PiiSpan[];
  timings: BenchmarkDetectionRunResult['examples'][number]['timings'];
  matches: BenchmarkMatchedSpan[];
  falseNegatives: BenchmarkUnmatchedGoldSpan[];
  falsePositives: BenchmarkUnmatchedDetectedSpan[];
}

export interface BenchmarkReport {
  corpus: BenchmarkDetectionRunResult['corpus'];
  mode: BenchmarkDetectionRunResult['mode'];
  config: BenchmarkDetectionRunResult['config'];
  provider: BenchmarkDetectionRunResult['provider'];
  score: BenchmarkScoreResult;
  latency: BenchmarkLatencySummary;
  samples: {
    falseNegatives: BenchmarkReportSample[];
    falsePositives: BenchmarkReportSample[];
  };
  examples: BenchmarkExampleReport[];
}

export function createBenchmarkReport(result: BenchmarkDetectionRunResult): BenchmarkReport {
  const detectionsByExampleId = new Map(
    result.examples.map((example) => [example.id, example.spans] as const)
  );
  const score = scoreBenchmarkDetections(result.sourceExamples, detectionsByExampleId);
  const examplesById = new Map(result.sourceExamples.map((example) => [example.id, example] as const));
  const matchesById = groupByExampleId(score.matches);
  const falseNegativesById = groupByExampleId(score.falseNegatives);
  const falsePositivesById = groupByExampleId(score.falsePositives);

  return {
    corpus: result.corpus,
    mode: result.mode,
    config: result.config,
    provider: result.provider,
    score,
    latency: summarizeLatency(result),
    samples: {
      falseNegatives: score.samples.falseNegatives.map((sample) =>
        formatFalseNegativeSample(requireExample(examplesById, sample.exampleId), sample)
      ),
      falsePositives: score.samples.falsePositives.map((sample) =>
        formatFalsePositiveSample(requireExample(examplesById, sample.exampleId), sample)
      ),
    },
    examples: result.sourceExamples.map((example) => {
      const detected = result.examples.find((item) => item.id === example.id);
      return {
        id: example.id,
        language: example.language,
        lengthBucket: example.lengthBucket,
        goldSpans: example.goldSpans,
        detectedSpans: detected?.spans ?? [],
        timings: detected?.timings ?? { totalMs: 0 },
        matches: matchesById.get(example.id) ?? [],
        falseNegatives: falseNegativesById.get(example.id) ?? [],
        falsePositives: falsePositivesById.get(example.id) ?? [],
      };
    }),
  };
}

function summarizeLatency(result: BenchmarkDetectionRunResult): BenchmarkLatencySummary {
  const nerValues = result.examples
    .map((example) => example.timings.nerMs)
    .filter((value): value is number => typeof value === 'number');

  return {
    totalWallMs: result.timings.totalWallMs,
    perExampleMs: distribution(result.examples.map((example) => example.timings.totalMs)),
    ...(nerValues.length > 0 ? { nerMs: distribution(nerValues) } : {}),
    ...(typeof result.provider.timings?.loadMs === 'number'
      ? { modelLoadMs: result.provider.timings.loadMs }
      : {}),
  };
}

function distribution(values: readonly number[]): LatencyDistribution {
  const sorted = [...values].sort((a, b) => a - b);
  const totalMs = sorted.reduce((sum, value) => sum + value, 0);
  return {
    count: sorted.length,
    totalMs,
    averageMs: sorted.length === 0 ? 0 : totalMs / sorted.length,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    maxMs: sorted.at(-1) ?? 0,
  };
}

function percentile(sortedValues: readonly number[], percentileRank: number): number {
  if (sortedValues.length === 0) return 0;
  const index = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil(sortedValues.length * percentileRank) - 1));
  return sortedValues[index];
}

function groupByExampleId<T extends { exampleId: string }>(items: readonly T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const bucket = grouped.get(item.exampleId) ?? [];
    bucket.push(item);
    grouped.set(item.exampleId, bucket);
  }
  return grouped;
}

function requireExample(examplesById: ReadonlyMap<string, BenchmarkExample>, id: string): BenchmarkExample {
  const example = examplesById.get(id);
  if (!example) throw new Error(`Missing benchmark example "${id}" while formatting report.`);
  return example;
}

export { formatBenchmarkReport };
