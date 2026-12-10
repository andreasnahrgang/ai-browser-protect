#!/usr/bin/env node
/**
 * Spike B0.1 — editor save path: in-process WASM vs. `pgscan` CLI spawn.
 *
 * Measures p50/p95 of 100 in-process detection runs and 20 `pgscan` process
 * spawns over the same sample files (≈5 KB and ≈50 KB, ~1 finding per KB).
 * Numbers go into ADR 0015.
 *
 * Usage: npm run build:mcp && node vs-plugin/spike/latency-spike.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const IN_PROCESS_RUNS = 100;
const SPAWN_RUNS = 20;
const SAMPLES = [
  { label: 'small', lines: 64, piiEvery: 40 },
  { label: 'large', lines: 640, piiEvery: 40 },
  { label: 'large_sparse', lines: 640, piiEvery: 320 },
];
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

const FILLER = 'Protokollnotiz: Die Lieferung wurde geprüft, freigegeben und archiviert.';
const PII_BLOCK = [
  'Kontakt: max.mustermann@example.com, Konto DE89 3704 0044 0532 0130 00,',
  'Rückruf +49 30 901820, Adresse: Musterstraße 12, 10115 Berlin. 😊',
].join('\n');

/** Realistic prose with PII every `piiEvery` lines — no finding repeated 300 times. */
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

const enginePath = path.join(root, 'dist-mcp', 'mcp-server', 'src', 'engine.js');
const { detectPii } = require(enginePath);
const pgscan = path.join(root, 'crate', 'target', 'release', 'pgscan');
const dir = mkdtempSync(path.join(tmpdir(), 'pg-spike-'));
const results = [];

try {
  await detectPii('warmup max.mustermann@example.com'); // engine init is one-off

  for (const { label, lines, piiEvery } of SAMPLES) {
    const sample = makeSample(lines, piiEvery);
    const file = path.join(dir, `${label}.txt`);
    writeFileSync(file, sample, 'utf8');

    const inProcess = [];
    let findings = 0;
    for (let run = 0; run < IN_PROCESS_RUNS; run++) {
      const started = performance.now();
      const spans = await detectPii(sample, { ner_provider: 'off', ner_enabled: false });
      inProcess.push(performance.now() - started);
      findings = spans.length;
    }

    const spawns = [];
    for (let run = 0; run < SPAWN_RUNS; run++) {
      const started = performance.now();
      try {
        execFileSync(pgscan, [file], { stdio: 'pipe' });
      } catch (error) {
        if (error.status !== 2) throw error; // 2 = findings found
      }
      spawns.push(performance.now() - started);
    }

    results.push({
      sample: label,
      bytes: Buffer.byteLength(sample, 'utf8'),
      findings,
      in_process_wasm: stats(inProcess),
      pgscan_spawn: stats(spawns),
    });
  }

  console.log(JSON.stringify(results, null, 2));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
