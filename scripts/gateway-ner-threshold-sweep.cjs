#!/usr/bin/env node
/**
 * Per-entity threshold sweep over a stored OpenPII quality run.
 *
 * Uses the real harness scorer (benchmark/span-matching.ts) instead of an
 * approximate overlap matcher: every example is re-scored for each threshold
 * with scoreExample(), so TP/FP/FN match the benchmark's matching rules.
 */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      resolveJsonModule: true,
      skipLibCheck: true,
    },
    fileName: filename,
  });
  module._compile(outputText, filename);
};

const { scoreExample, DEFAULT_OPTIONS } = require('../benchmark/span-matching.ts');

const rawPath = path.resolve('benchmarks/cache/gateway-ner-quality.json');
const raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
const goldById = new Map(raw.sourceExamples.map((example) => [example.id, example]));
const thresholds = [0.5, 0.6, 0.7, 0.8, 0.9];

function emptyStats() {
  return { tp: 0, fp: 0, fn: 0 };
}

function bump(stats, type, key) {
  const entry = stats.get(type) ?? emptyStats();
  entry[key] += 1;
  stats.set(type, entry);
}

function scoreAt(thresholdFor) {
  const stats = new Map();
  const negatives = { examples: 0, passed: 0 };
  for (const example of raw.examples ?? []) {
    const source = goldById.get(example.id);
    if (!source) continue;
    const spans = example.spans.filter(
      (span) => span.score >= (thresholdFor(span.entity_type) ?? 0.5)
    );
    const result = scoreExample(source, spans, DEFAULT_OPTIONS);
    for (const match of result.matches) bump(stats, match.gold.entity_type, 'tp');
    for (const fp of result.falsePositives) bump(stats, fp.detected.entity_type, 'fp');
    for (const fn of result.falseNegatives) bump(stats, fn.gold.entity_type, 'fn');
    if ((source.goldSpans ?? []).length === 0) {
      negatives.examples += 1;
      if (result.falsePositives.length === 0) negatives.passed += 1;
    }
  }
  return { stats, negatives };
}

function metrics({ tp, fp, fn }) {
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1 };
}

function pct(value) {
  return `${(value * 100).toFixed(1)}%`;
}

const perThreshold = new Map();
for (const threshold of thresholds) {
  perThreshold.set(threshold, scoreAt(() => threshold));
}

const types = new Set();
for (const { stats } of perThreshold.values()) {
  for (const type of stats.keys()) types.add(type);
}

console.log(`corpus: ${rawPath}`);
console.log(`examples: ${raw.examples?.length ?? 0}, gold examples: ${goldById.size}`);
console.log('');

for (const type of [...types].sort()) {
  const rows = thresholds.map((threshold) => {
    const entry = perThreshold.get(threshold).stats.get(type) ?? emptyStats();
    const m = metrics(entry);
    return `${threshold.toFixed(1)}: p=${pct(m.precision)} r=${pct(m.recall)} f1=${pct(m.f1)} tp=${entry.tp} fp=${entry.fp} fn=${entry.fn}`;
  });
  const best = thresholds
    .map((threshold) => {
      const entry = perThreshold.get(threshold).stats.get(type) ?? emptyStats();
      return { threshold, ...metrics(entry), support: entry.tp + entry.fn };
    })
    .filter((row) => row.support > 0)
    .sort((a, b) => b.f1 - a.f1)[0];
  const bestText = best ? `best f1=${pct(best.f1)} @ ${best.threshold.toFixed(1)}` : 'no gold support';
  console.log(
    `${type}: ${bestText}\n  ${rows.map((row) => `\n  ${row}`).join('')}`
  );
}

console.log('');
for (const threshold of thresholds) {
  const { negatives } = perThreshold.get(threshold);
  console.log(
    `negatives @ ${threshold.toFixed(1)}: ${negatives.passed}/${negatives.examples} passed`
  );
}
