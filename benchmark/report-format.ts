import type { BenchmarkExample } from './contracts';
import type {
  BenchmarkPrecisionRecallF1,
  BenchmarkTypeAccuracy,
  BenchmarkUnmatchedDetectedSpan,
  BenchmarkUnmatchedGoldSpan,
} from './scorer';
import type { BenchmarkReport, BenchmarkReportSample } from './reporting';

export function formatBenchmarkReport(report: BenchmarkReport): string {
  return [
    'OpenPII benchmark',
    `Corpus: ${report.corpus.metadata.corpusId} (${report.corpus.exampleCount} examples, schema ${report.corpus.metadata.schemaVersion})`,
    `Source: ${report.corpus.metadata.source.datasetId}${report.corpus.metadata.source.revision ? ` @ ${report.corpus.metadata.source.revision}` : ''}`,
    `Offsets: ${report.corpus.metadata.spanOffsetUnit}; scoring: ${report.corpus.metadata.scoring}`,
    '',
    'Effective config',
    `Mode: ${report.mode}`,
    `Provider: ${report.config.ner_provider}; model: ${report.config.ner_model}; NER enabled: ${report.config.ner_enabled ? 'yes' : 'no'}`,
    `Min confidence: ${formatNumber(report.config.min_confidence)}; context boost: ${formatNumber(report.config.context_boost)}; context window: ${report.config.context_window}`,
    `Provider status: ${report.provider.state}${report.provider.message ? ` (${report.provider.message})` : ''}`,
    '',
    'Headline quality',
    `Micro span P/R/F1: ${formatPercent(report.score.headline.precision)} / ${formatPercent(report.score.headline.recall)} / ${formatPercent(report.score.headline.f1)} (${formatCounts(report.score.headline)})`,
    `Type accuracy on matched spans: ${formatTypeAccuracy(report.score.typeAccuracy)}`,
    '',
    'Breakdowns',
    `Language: ${formatMetricMap(report.score.byLanguage)}`,
    `Length: ${formatMetricMap(report.score.byLengthBucket)}`,
    `Entity: ${formatMetricMap(report.score.byEntityType, { onlyNonZero: true }) || 'no scored entity spans'}`,
    '',
    'Negative and miscellaneous',
    `Negative examples: ${report.score.negative.passed}/${report.score.negative.examples} passed (${formatPercent(report.score.negative.passRate)}); false positives/example ${formatNumber(report.score.negative.falsePositiveRate)}`,
    `Misc bucket: ${report.score.misc.examples} examples, ${report.score.misc.goldSpans} gold spans, F1 ${formatPercent(report.score.misc.metrics.f1)}, type accuracy ${formatTypeAccuracy(report.score.misc.typeAccuracy)}`,
    '',
    'Latency',
    `Total wall time: ${formatMs(report.latency.totalWallMs)}`,
    `Per example: avg ${formatMs(report.latency.perExampleMs.averageMs)}, p50 ${formatMs(report.latency.perExampleMs.p50Ms)}, p95 ${formatMs(report.latency.perExampleMs.p95Ms)}, max ${formatMs(report.latency.perExampleMs.maxMs)}`,
    report.latency.nerMs
      ? `NER timing: avg ${formatMs(report.latency.nerMs.averageMs)}, p50 ${formatMs(report.latency.nerMs.p50Ms)}, p95 ${formatMs(report.latency.nerMs.p95Ms)}, max ${formatMs(report.latency.nerMs.maxMs)}`
      : 'NER timing: unavailable',
    typeof report.latency.modelLoadMs === 'number'
      ? `Last provider model load: ${formatMs(report.latency.modelLoadMs)}`
      : 'Last provider model load: unavailable',
    '',
    'False negative samples',
    formatSamples(report.samples.falseNegatives, 'none'),
    '',
    'False positive samples',
    formatSamples(report.samples.falsePositives, 'none'),
  ].join('\n');
}

export function formatFalseNegativeSample(
  example: BenchmarkExample,
  sample: BenchmarkUnmatchedGoldSpan
): BenchmarkReportSample {
  return {
    exampleId: sample.exampleId,
    entityType: sample.gold.entity_type,
    spanText: sample.gold.text,
    start: sample.gold.start,
    end: sample.gold.end,
    context: compactContext(example.text, sample.gold.text),
  };
}

export function formatFalsePositiveSample(
  example: BenchmarkExample,
  sample: BenchmarkUnmatchedDetectedSpan
): BenchmarkReportSample {
  return {
    exampleId: sample.exampleId,
    entityType: sample.detected.entity_type,
    detectedEntityType: sample.detected.entity_type,
    spanText: sample.detected.text,
    start: sample.detected.start,
    end: sample.detected.end,
    score: sample.detected.score,
    context: compactContext(example.text, sample.detected.text),
  };
}

function compactContext(text: string, spanText: string, radius = 48): string {
  const compactText = text.replace(/\s+/g, ' ').trim();
  const compactSpan = spanText.replace(/\s+/g, ' ').trim();
  const index = compactSpan.length > 0 ? compactText.indexOf(compactSpan) : -1;
  if (index < 0) return truncate(compactText, radius * 2);

  const start = Math.max(0, index - radius);
  const end = Math.min(compactText.length, index + compactSpan.length + radius);
  return `${start > 0 ? '...' : ''}${compactText.slice(start, end)}${end < compactText.length ? '...' : ''}`;
}

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, Math.max(0, maxLength - 3))}...`;
}

function formatMetricMap<T extends string>(
  metrics: Record<T, BenchmarkPrecisionRecallF1>,
  options: { onlyNonZero?: boolean } = {}
): string {
  return (Object.entries(metrics) as [T, BenchmarkPrecisionRecallF1][])
    .filter(([, metric]) => !options.onlyNonZero || metric.truePositives + metric.falsePositives + metric.falseNegatives > 0)
    .map(([key, metric]) => `${key} ${formatPercent(metric.f1)} (${formatCounts(metric)})`)
    .join('; ');
}

function formatSamples(samples: readonly BenchmarkReportSample[], emptyText: string): string {
  if (samples.length === 0) return emptyText;
  return samples
    .map((sample) => {
      const detected = sample.detectedEntityType && sample.detectedEntityType !== sample.entityType
        ? `, detected ${sample.detectedEntityType}`
        : '';
      const score = typeof sample.score === 'number' ? `, score ${formatNumber(sample.score)}` : '';
      return `- ${sample.exampleId} ${sample.entityType} "${truncate(sample.spanText, 60)}" [${sample.start}-${sample.end}${detected}${score}] :: ${sample.context}`;
    })
    .join('\n');
}

function formatCounts(metric: BenchmarkPrecisionRecallF1): string {
  return `TP ${metric.truePositives}, FP ${metric.falsePositives}, FN ${metric.falseNegatives}`;
}

function formatTypeAccuracy(typeAccuracy: BenchmarkTypeAccuracy): string {
  return `${formatPercent(typeAccuracy.accuracy)} (${typeAccuracy.correct}/${typeAccuracy.matched})`;
}

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatNumber(value: number | undefined): string {
  return typeof value === 'number' ? Number(value.toFixed(3)).toString() : 'n/a';
}

function formatMs(value: number): string {
  return `${Math.round(value)} ms`;
}
