#!/usr/bin/env node
/**
 * Gateway NER conformance runner.
 *
 * Runs the compiled gateway with the real Transformers.js provider and
 * compares its findings against a frozen golden file. This cannot be a Jest
 * test: Jest's vm realm breaks onnxruntime-node's native typed-array checks.
 *
 * Prerequisites: `npm run build:gateway` plus model assets under `models/` and
 * `vendor/onnxruntime-web/` (see docs/developer/model-assets.md). The run is
 * skipped when those are missing. Regenerate the golden deliberately with
 * `PG_UPDATE_GOLDEN=1` and review the diff before committing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const goldenPath = path.join(root, 'gateway-service/conformance/gateway-ner-golden.json');
const distServer = path.join(root, 'dist-gateway/gateway-service/src/server.js');
const requiredAssets = [
  'models/ner/bardsai-eu-pii-anonimization-multilang/onnx/model_quantized.onnx',
  'vendor/onnxruntime-web/ort-wasm-simd-threaded.wasm',
];
// Regex spans must match exactly; NER spans may drift by this many UTF-8 bytes.
const NER_TOLERANCE_BYTES = 4;

const corpus = JSON.parse(readFileSync(path.join(root, 'conformance/corpus.json'), 'utf8'));

function skip(reason) {
  console.log(`[conformance] skipped: ${reason}`);
  process.exit(0);
}

if (!existsSync(distServer)) skip('dist-gateway missing; run npm run build:gateway');
const missing = requiredAssets.filter((asset) => !existsSync(path.join(root, asset)));
if (missing.length > 0) {
  skip(`model assets missing (${missing.join(', ')}); see docs/developer/model-assets.md`);
}

// The provider resolves assets relative to this root regardless of cwd.
process.env.PG_GATEWAY_ASSET_ROOT = process.env.PG_GATEWAY_ASSET_ROOT ?? root;

const { createGatewayServer } = await import(distServer);
const server = createGatewayServer({ ner: 'transformers', accessLog: false });
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

async function analyze(text) {
  const response = await fetch(`http://127.0.0.1:${port}/v1/analyze`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) throw new Error(`/v1/analyze returned ${response.status}`);
  const body = await response.json();
  return body.findings.map(({ entity_type, start_byte, end_byte, source }) => ({
    entity_type,
    start_byte,
    end_byte,
    source,
  }));
}

const records = [];
for (const entry of corpus) {
  records.push({ id: entry.id, text: entry.text, findings: await analyze(entry.text) });
}
await new Promise((resolve) => server.close(resolve));

if (process.env.PG_UPDATE_GOLDEN === '1') {
  mkdirSync(path.dirname(goldenPath), { recursive: true });
  writeFileSync(goldenPath, `${JSON.stringify(records, null, 2)}\n`);
  console.log(`[conformance] wrote ${path.relative(root, goldenPath)}`);
  process.exit(0);
}

if (!existsSync(goldenPath)) {
  console.error('[conformance] golden file missing; run with PG_UPDATE_GOLDEN=1 once');
  process.exit(1);
}

const golden = JSON.parse(readFileSync(goldenPath, 'utf8'));
const problems = [];
for (const expected of golden) {
  const actual = records.find((record) => record.id === expected.id);
  if (!actual) {
    problems.push(`${expected.id}: missing from run`);
    continue;
  }
  for (const want of expected.findings) {
    const matches = actual.findings.some((got) =>
      got.entity_type === want.entity_type &&
      got.source === want.source &&
      (want.source === 'regex'
        ? got.start_byte === want.start_byte && got.end_byte === want.end_byte
        : Math.abs(got.start_byte - want.start_byte) <= NER_TOLERANCE_BYTES &&
          Math.abs(got.end_byte - want.end_byte) <= NER_TOLERANCE_BYTES)
    );
    if (!matches) problems.push(`${expected.id}: missing ${JSON.stringify(want)}`);
  }
  for (const got of actual.findings.filter((finding) => finding.source === 'regex')) {
    const expectedRegex = expected.findings.some(
      (want) =>
        want.source === 'regex' &&
        want.entity_type === got.entity_type &&
        want.start_byte === got.start_byte &&
        want.end_byte === got.end_byte
    );
    if (!expectedRegex) problems.push(`${expected.id}: unexpected ${JSON.stringify(got)}`);
  }
}

if (problems.length > 0) {
  console.error(`[conformance] ${problems.length} mismatch(es):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`[conformance] ok: ${golden.length} texts match the golden set`);
