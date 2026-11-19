#!/usr/bin/env node
// Sign a Company Secrets pack with an Ed25519 private key.
//
// The signature covers the exact bytes on disk. A pack that is reformatted,
// re-serialized, or touched by an editor is a different pack and will fail
// verification — that is the point. Only `node:crypto` is used; the signing
// tool adds no dependency to the extension or the host.

'use strict';

const { createPrivateKey, sign } = require('crypto');
const fs = require('fs');
const path = require('path');

const USAGE =
  'Usage: node scripts/company-secrets/sign-pack.js <pack.json> <private-key.pem> [--key-id <id>]';

function fail(message) {
  process.stderr.write(`${message}\n${USAGE}\n`);
  process.exit(1);
}

function signaturePath(packPath) {
  const extension = path.extname(packPath);
  return `${packPath.slice(0, packPath.length - extension.length)}.sig`;
}

function defaultKeyId(privateKeyPath) {
  return path.basename(privateKeyPath).replace(/\.pem$/i, '');
}

function parseArgs(argv) {
  const positional = [];
  let keyId;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--key-id') {
      keyId = argv[index + 1];
      index += 1;
    } else if (arg.startsWith('--key-id=')) {
      keyId = arg.slice('--key-id='.length);
    } else if (arg === '--help' || arg === '-h') {
      process.stdout.write(`${USAGE}\n`);
      process.exit(0);
    } else {
      positional.push(arg);
    }
  }
  return { positional, keyId };
}

function main() {
  const { positional, keyId: requestedKeyId } = parseArgs(process.argv.slice(2));
  const [packPath, privateKeyPath] = positional;
  if (!packPath || !privateKeyPath) fail('A pack path and a private key are required.');

  const keyId = requestedKeyId ?? defaultKeyId(privateKeyPath);
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(keyId)) {
    fail(`Invalid key id "${keyId}"; use 1-64 letters, digits, dots, dashes, or underscores.`);
  }

  let packBytes;
  let privateKeyPem;
  try {
    packBytes = fs.readFileSync(packPath);
    privateKeyPem = fs.readFileSync(privateKeyPath);
  } catch (error) {
    fail(`Cannot read input: ${error.message}`);
  }

  let privateKey;
  try {
    privateKey = createPrivateKey(privateKeyPem);
  } catch (error) {
    fail(`Cannot parse the private key: ${error.message}`);
  }
  if (privateKey.asymmetricKeyType !== 'ed25519') {
    fail(`Expected an Ed25519 private key, got ${privateKey.asymmetricKeyType}.`);
  }

  const signature = sign(null, packBytes, privateKey);
  const outputPath = signaturePath(packPath);
  // One trailing newline keeps the file friendly to text tooling; the verifier
  // trims it before base64-decoding.
  fs.writeFileSync(outputPath, `${signature.toString('base64')}\n`, { mode: 0o644 });

  process.stdout.write(
    `Signed ${packPath}\n  signature: ${outputPath}\n  keyId: ${keyId}\n  bytes: ${packBytes.length}\n`,
  );
}

main();
