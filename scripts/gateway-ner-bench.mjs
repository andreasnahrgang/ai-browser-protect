#!/usr/bin/env node
// Gateway NER latency benchmark. Needs dist-gateway plus local model/runtime assets:
//   npm run build:gateway && npm run assets:gateway
// Prints one JSON line per run; repeat the command to see run-to-run spread.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverPath = path.join(root, 'dist-gateway/gateway-service/src/server.js');
const requiredAssets = [
  'models/ner/bardsai-eu-pii-anonimization-multilang/onnx/model_q4f16.onnx',
  'vendor/onnxruntime-web/ort-wasm-simd-threaded.wasm',
];

if (!existsSync(serverPath)) {
  console.log('[bench] skip: run npm run build:gateway first');
  process.exit(0);
}
const missing = requiredAssets.filter((asset) => !existsSync(path.join(root, asset)));
if (missing.length > 0) {
  console.log(`[bench] skip: missing assets (${missing.join(', ')})`);
  process.exit(0);
}

process.env.PG_GATEWAY_ASSET_ROOT ??= root;
const { createGatewayServer } = await import(serverPath);

const paragraph =
  'Die Kundin Anna Müller aus München arbeitet bei der Beispiel GmbH. ' +
  'Ihre E-Mail ist anna.mueller@example.com und ihre IBAN lautet DE89 3704 0044 0532 0130 00. ';
let longText = '';
while (Buffer.byteLength(longText) < 1024) longText += paragraph;

const texts = [
  'Anna Müller wohnt in München.',
  'Die Beispiel GmbH sitzt in Berlin und beschäftigt 40 Mitarbeiter.',
  'Kontakt: max@example.com, IBAN DE89 3704 0044 0532 0130 00.',
  'Telefon +49 30 12345678, Karte 4111 1111 1111 1111.',
  '192.168.0.1 am 03.04.2025',
  'Ada Lovelace und David Smith treffen sich in Berlin.',
  'Max Mustermann, Beispiel GmbH, max.mustermann@example.com',
  '+49 30 12345678 oder +49 89 7654321',
  longText,
];

const server = createGatewayServer({
  ner: 'transformers',
  accessLog: false,
  rateLimit: { max: 100_000, windowMs: 60_000 },
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const endpoint = `http://127.0.0.1:${port}/v1/analyze`;

const post = async (text) => {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) throw new Error(`analyze failed with ${response.status}`);
  return response.json();
};

const percentile = (values, quantile) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(quantile * sorted.length) - 1)];
};

// The NER provider logs per-detect diagnostics; keep the benchmark output machine-readable.
const { log, error } = console;
console.log = () => {};
console.error = () => {};
try {
  await post('Warmup: Anna Müller wohnt in München.');

  const latencies = [];
  for (let i = 0; i < 40; i += 1) {
    const started = performance.now();
    await post(texts[i % texts.length]);
    latencies.push(performance.now() - started);
  }

  const oneKiB = [];
  for (let i = 0; i < 5; i += 1) {
    const started = performance.now();
    await post(longText);
    oneKiB.push(performance.now() - started);
  }

  log(
    JSON.stringify({
      requests: latencies.length,
      p50: Number(percentile(latencies, 0.5).toFixed(1)),
      p95: Number(percentile(latencies, 0.95).toFixed(1)),
      max: Number(Math.max(...latencies).toFixed(1)),
      oneKiB: Number(percentile(oneKiB, 0.95).toFixed(1)),
    })
  );
} finally {
  console.log = log;
  console.error = error;
  await new Promise((resolve) => server.close(resolve));
}
