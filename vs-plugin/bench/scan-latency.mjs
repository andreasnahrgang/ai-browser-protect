#!/usr/bin/env node
/**
 * GB1 latency bench for the VS Code extension scan path (zero deps).
 *
 * Compares the full-scan baseline with the incremental save scan on the ADR
 * 0015 corpus (same generator as vs-plugin/spike/latency-spike.mjs). The
 * incremental run applies one small edit per save iteration (toggle a filler
 * word in the middle of the document), so it measures the real save path.
 *
 * Usage:
 *   npm run build:vs
 *   node vs-plugin/bench/scan-latency.mjs            # JSON on stdout
 *   node vs-plugin/bench/scan-latency.mjs --check    # exit 1 if target missed
 *
 * Targets (WP-10): incremental p95 <150 ms at 47.6 KB/6 findings and
 * <300 ms at 49.6 KB/48 findings.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FULL_RUNS = Number(process.env.FULL_RUNS ?? 20);
const INCREMENTAL_RUNS = Number(process.env.INCREMENTAL_RUNS ?? 100);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

const { detectPii } = require(path.join(root, 'dist-mcp', 'mcp-server', 'src', 'engine.js'));
const { scanFullState, scanDocumentState } = require(
  path.join(root, 'vs-plugin', 'dist-vs', 'vs-plugin', 'src', 'incremental.js')
);

const OPTIONS = { ner_provider: 'off', ner_enabled: false };
const FILLER = 'Protokollnotiz: Die Lieferung wurde geprüft, freigegeben und archiviert.';
const PII_BLOCK = [
  'Kontakt: max.mustermann@example.com, Konto DE89 3704 0044 0532 0130 00,',
  'Rückruf +49 30 901820, Adresse: Musterstraße 12, 10115 Berlin. 😊',
].join('\n');
const SAMPLES = [
  { label: 'small', lines: 64, piiEvery: 40, targetMs: null },
  { label: 'large', lines: 640, piiEvery: 40, targetMs: 300 },
  { label: 'large_sparse', lines: 640, piiEvery: 320, targetMs: 150 },
];

function makeSample(lines, piiEvery) {
  const out = [];
  for (let i = 0; i < lines; i++) {
    out.push(FILLER);
    if (i % piiEvery === 0) out.push(PII_BLOCK);
  }
  return out.join('\n');
}

function percentile(sorted, p) {
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[index].toFixed(2));
}

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    runs: samples.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    min: Number(sorted[0].toFixed(2)),
    max: Number(sorted[sorted.length - 1].toFixed(2)),
  };
}

/** One small edit in the middle of the document (toggle one word). */
function editedText(text) {
  const middle = Math.floor(text.length / 2);
  const at = text.indexOf('Protokollnotiz', middle);
  if (at < 0) throw new Error('corpus edit anchor not found');
  const long = text.startsWith('Protokollnotizen', at);
  const from = long ? 'Protokollnotizen' : 'Protokollnotiz';
  const to = long ? 'Protokollnotiz' : 'Protokollnotizen';
  return text.slice(0, at) + to + text.slice(at + from.length);
}

const results = [];
let exitCode = 0;

try {
  await detectPii('warmup max.mustermann@example.com', OPTIONS); // engine init is one-off
  for (const { label, lines, piiEvery, targetMs } of SAMPLES) {
    const sample = makeSample(lines, piiEvery);

    const full = [];
    let findings = 0;
    for (let run = 0; run < FULL_RUNS; run++) {
      const started = performance.now();
      const state = await scanFullState(sample, OPTIONS, detectPii);
      full.push(performance.now() - started);
      findings = state.findings.length;
    }

    let state = await scanFullState(sample, OPTIONS, detectPii);
    let text = sample;
    const incremental = [];
    let fallbacks = 0;
    for (let run = 0; run < INCREMENTAL_RUNS; run++) {
      text = editedText(text);
      const started = performance.now();
      const outcome = await scanDocumentState(state, text, OPTIONS, detectPii);
      incremental.push(performance.now() - started);
      if (!outcome.incremental) fallbacks += 1;
      state = outcome.state;
    }

    const unchanged = [];
    for (let run = 0; run < INCREMENTAL_RUNS; run++) {
      const started = performance.now();
      await scanDocumentState(state, text, OPTIONS, detectPii);
      unchanged.push(performance.now() - started);
    }

    const row = {
      sample: label,
      bytes: Buffer.byteLength(sample, 'utf8'),
      findings,
      full_scan: stats(full),
      incremental_save: { ...stats(incremental), fallbacks },
      unchanged_save: stats(unchanged),
      target_ms: targetMs,
      target_met: targetMs === null ? null : stats(incremental).p95 < targetMs,
    };
    results.push(row);
    if (row.target_met === false) exitCode = 1;
  }
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
}

const output = {
  command: ['node vs-plugin/bench/scan-latency.mjs', ...process.argv.slice(2)].join(' '),
  node: process.version,
  platform: process.platform,
  full_runs: FULL_RUNS,
  incremental_runs: INCREMENTAL_RUNS,
  options: OPTIONS,
  results,
  exit_code: process.argv.includes('--check') ? exitCode : 0,
};
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
if (process.argv.includes('--check')) {
  for (const row of results) {
    if (row.target_ms === null) continue;
    process.stderr.write(
      `${row.sample}: incremental p95 ${row.incremental_save.p95} ms (target <${row.target_ms} ms) -> ${
        row.target_met ? 'MET' : 'MISSED'
      }\n`
    );
  }
  process.exit(exitCode);
}
