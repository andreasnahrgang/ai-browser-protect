#!/usr/bin/env node
/**
 * Prepares the V4 gateway runtime assets:
 * - copies the ONNX runtime files used by transformers.js from
 *   node_modules/onnxruntime-web/dist into <root>/vendor/onnxruntime-web
 * - verifies their hashes against gateway-service/assets.lock.json
 * - checks that NER model assets exist under <root>/models
 *
 * --runtime-only  only copy/verify the ONNX runtime files
 * --update-lock   rewrite the lock file from the files currently installed
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const root = path.resolve(process.env.PG_GATEWAY_ASSET_ROOT ?? repoRoot);
const runtimeSource = path.join(repoRoot, 'node_modules/onnxruntime-web/dist');
const runtimeTarget = path.join(root, 'vendor/onnxruntime-web');
const lockPath = path.join(repoRoot, 'gateway-service/assets.lock.json');
const RUNTIME_FILES = [
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.asyncify.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
];

const args = new Set(process.argv.slice(2));
const runtimeOnly = args.has('--runtime-only');
const updateLock = args.has('--update-lock');

function fail(message) {
  console.error(`[gateway-assets] ${message}`);
  process.exit(1);
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

mkdirSync(runtimeTarget, { recursive: true });
const runtimeHashes = {};
for (const name of RUNTIME_FILES) {
  const source = path.join(runtimeSource, name);
  if (!existsSync(source)) fail(`missing ${path.relative(repoRoot, source)} – run npm ci first`);
  const target = path.join(runtimeTarget, name);
  copyFileSync(source, target);
  runtimeHashes[name] = sha256(target);
}

const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : { runtime: {} };
if (!updateLock) {
  for (const [name, hash] of Object.entries(runtimeHashes)) {
    if (lock.runtime?.[name] && lock.runtime[name] !== hash) {
      fail(
        `hash mismatch for ${name}: onnxruntime-web changed – review the upgrade, then run --update-lock`
      );
    }
  }
}

if (!runtimeOnly) {
  const modelDir = path.join(root, 'models');
  if (!existsSync(modelDir) || !statSync(modelDir).isDirectory()) {
    fail(
      `model assets missing at ${modelDir}. Prepare them with\n` +
        '  npm run prepare:model:bardsai -- --source-dir <dir>\n' +
        '(see docs/developer/model-assets.md) or set PG_GATEWAY_ASSET_ROOT.'
    );
  }
}

if (updateLock) {
  writeFileSync(lockPath, `${JSON.stringify({ runtime: runtimeHashes }, null, 2)}\n`);
  console.error(`[gateway-assets] wrote ${path.relative(repoRoot, lockPath)}`);
}
console.error(
  `[gateway-assets] runtime assets ready in ${runtimeTarget}${runtimeOnly ? ' (model check skipped)' : ''}`
);
