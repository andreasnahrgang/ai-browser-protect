#!/usr/bin/env node
/**
 * Measures NER quality on the in-repo hand-labelled DE/EN corpus.
 *
 * The corpus covers entity types the OpenPII benchmark does not label
 * (PERSON, ORGANIZATION, PHONE). It is not an external benchmark: labels were
 * written in this repository. Matching is same-type overlap, so a span that
 * covers the labelled value counts as a hit.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distServer = path.join(root, 'dist-gateway', 'gateway-service', 'src', 'server.js');
const model = path.join(
  root,
  'models',
  'ner',
  'bardsai-eu-pii-anonimization-multilang',
  'onnx',
  'model_quantized.onnx'
);
if (!existsSync(distServer) || !existsSync(model)) {
  console.log('[ner-labelled] skipped: build dist-gateway and prepare model assets first');
  process.exit(0);
}
process.env.PG_GATEWAY_ASSET_ROOT ??= root;

const corpus = JSON.parse(
  readFileSync(path.join(root, 'conformance', 'ner-labelled-corpus.json'), 'utf8')
);

function expectedSpans(example) {
  const spans = [];
  const used = new Map();
  for (const { entity_type, value } of example.spans) {
    const from = used.get(value) ?? 0;
    const start = example.text.indexOf(value, from);
    if (start < 0) throw new Error(`span not found in ${example.id}: ${value}`);
    used.set(value, start + 1);
    spans.push({
      entity_type,
      start: Buffer.byteLength(example.text.slice(0, start), 'utf8'),
      end: Buffer.byteLength(example.text.slice(0, start + value.length), 'utf8'),
    });
  }
  return spans;
}

const { createGatewayServer } = await import(distServer);
const server = createGatewayServer({
  ner: 'transformers',
  accessLog: false,
  rateLimit: { max: 100_000, windowMs: 60_000 },
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

const stats = new Map();
function bucket(type) {
  if (!stats.has(type)) stats.set(type, { tp: 0, fp: 0, fn: 0 });
  return stats.get(type);
}

try {
  for (const example of corpus.examples) {
    const response = await fetch(`${base}/v1/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: example.text }),
    });
    if (!response.ok) throw new Error(`gateway /v1/analyze failed: ${response.status}`);
    const { findings } = await response.json();
    const expected = expectedSpans(example);
    const unmatchedExpected = new Set(expected.map((_, index) => index));
    for (const finding of findings) {
      const hit = expected.findIndex(
        (span, index) =>
          unmatchedExpected.has(index) &&
          span.entity_type === finding.entity_type &&
          finding.start_byte < span.end &&
          span.start < finding.end_byte
      );
      if (hit >= 0) {
        unmatchedExpected.delete(hit);
        bucket(expected[hit].entity_type).tp += 1;
      } else {
        bucket(finding.entity_type).fp += 1;
      }
    }
    for (const index of unmatchedExpected) bucket(expected[index].entity_type).fn += 1;
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
}

const rows = [...stats.entries()].sort(([a], [b]) => a.localeCompare(b));
console.log('[ner-labelled] entity  tp  fp  fn  precision  recall  f1');
for (const [type, { tp, fp, fn }] of rows) {
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  console.log(
    `[ner-labelled] ${type.padEnd(13)} ${String(tp).padStart(2)}  ${String(fp).padStart(2)}  ${String(fn).padStart(2)}  ${(precision * 100).toFixed(1).padStart(8)}%  ${(recall * 100).toFixed(1).padStart(5)}%  ${(f1 * 100).toFixed(1).padStart(5)}%`
  );
}
console.log(
  `[ner-labelled] ${corpus.examples.length} examples, hand-labelled in-repo (not an external benchmark)`
);
