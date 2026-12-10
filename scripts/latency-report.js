#!/usr/bin/env node
/**
 * GA1 p95 latency report (local only, no network).
 *
 * Reads [pg-mcp] perf lines from a log file (or stdin when called with `-`)
 * and prints per-tool n / p50 / p95 / max over warm calls plus the one-time
 * engine init. Cold calls (first call after start, includes engine init)
 * are reported separately and excluded from percentiles.
 *
 * Usage: node scripts/latency-report.js <log-file|->
 */
const fs = require('node:fs');

const PREFIX = '[pg-mcp] perf ';

function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[idx];
}

const source = process.argv[2];
if (!source) {
  console.error('usage: node scripts/latency-report.js <log-file|->');
  process.exit(1);
}
const raw = source === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(source, 'utf8');

const warm = {}; // tool -> [ms]
const cold = {}; // tool -> [ms]
const inits = [];

for (const line of raw.split('\n')) {
  const at = line.indexOf(PREFIX);
  if (at === -1) continue;
  let record;
  try {
    record = JSON.parse(line.slice(at + PREFIX.length));
  } catch {
    continue; // tolerate unrelated stderr lines
  }
  if (record.event === 'engine_init') {
    inits.push(record.ms);
  } else if (record.tool) {
    const bucket = record.warm === false ? cold : warm;
    (bucket[record.tool] = bucket[record.tool] || []).push(record.ms);
  }
}

console.log(
  'engine_init (one per process):',
  inits.length ? `${inits.join(', ')} ms` : '(not in this log)'
);
for (const [tool, arr] of Object.entries(cold)) {
  console.log(`${tool}: ${arr.length} cold call(s) (incl. engine init), excluded from percentiles`);
}
const tools = [...new Set([...Object.keys(warm), ...Object.keys(cold)])].sort();
if (tools.length === 0) {
  console.log('no perf records found');
  process.exit(0);
}
for (const tool of tools) {
  const arr = (warm[tool] || []).sort((a, b) => a - b);
  if (arr.length === 0) continue;
  console.log(
    `${tool}: n=${arr.length} p50=${percentile(arr, 0.5)} p95=${percentile(arr, 0.95)} max=${arr[arr.length - 1]} ms (warm)`
  );
}
