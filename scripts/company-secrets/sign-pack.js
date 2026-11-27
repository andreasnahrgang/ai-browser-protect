#!/usr/bin/env node
// Sign a Company Secrets pack with an Ed25519 private key.
//
// The signature covers the exact bytes written to disk, and the pack's keyId is
// the fingerprint of the signing key, so the key id is part of the signed bytes.
// Only `node:crypto` is used; the tool adds no dependency.

'use strict';

const { createHash, createPrivateKey, createPublicKey, sign } = require('crypto');
const fs = require('fs');
const path = require('path');

const USAGE = 'Usage: node scripts/company-secrets/sign-pack.js <pack.json> <private-key.pem>';

function fail(message) {
  process.stderr.write(`${message}\n${USAGE}\n`);
  process.exit(1);
}

// The raw key is the last 32 bytes of the DER SubjectPublicKeyInfo.
function fingerprintOf(publicKey) {
  const der = publicKey.export({ type: 'spki', format: 'der' });
  return createHash('sha256').update(der.subarray(-32)).digest('hex').slice(0, 32);
}

function signaturePath(packPath) {
  // The signature sits next to the pack under the name the host looks for:
  // the host opens `<packPath>.sig`.
  return `${packPath}.sig`;
}

function main() {
  const [packPath, privateKeyPath] = process.argv.slice(2);
  if (!packPath || !privateKeyPath) fail('A pack path and a private key are required.');

  let privateKeyPem;
  try {
    privateKeyPem = fs.readFileSync(privateKeyPath);
  } catch (error) {
    fail(`Cannot read the private key ${privateKeyPath}: ${error.message}`);
  }

  let privateKey;
  try {
    privateKey = createPrivateKey(privateKeyPem);
  } catch (error) {
    fail(`Cannot parse the private key ${privateKeyPath}: ${error.message}`);
  }
  if (privateKey.asymmetricKeyType !== 'ed25519') {
    fail(`Expected an Ed25519 private key, got ${privateKey.asymmetricKeyType}.`);
  }

  let pack;
  try {
    pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
  } catch (error) {
    fail(`Cannot read or parse the pack ${packPath}: ${error.message}`);
  }
  if (typeof pack !== 'object' || pack === null || Array.isArray(pack)) {
    fail(`The pack ${packPath} is not a JSON object.`);
  }

  const keyId = fingerprintOf(createPublicKey(privateKey));
  // Write keyId before signing: it lives inside the signed bytes.
  pack.keyId = keyId;
  const packBytes = Buffer.from(`${JSON.stringify(pack, null, 2)}\n`);

  try {
    fs.writeFileSync(packPath, packBytes);
  } catch (error) {
    fail(`Cannot write the pack ${packPath}: ${error.message}`);
  }

  // Ed25519 takes no digest algorithm.
  const signature = sign(null, packBytes, privateKey);
  const outputPath = signaturePath(packPath);
  fs.writeFileSync(outputPath, `PG-SIG-1 ${keyId} ${signature.toString('base64')}\n`, {
    mode: 0o644,
  });

  process.stdout.write(
    `Signed ${packPath}\n  signature: ${outputPath}\n  keyId: ${keyId}\n  bytes: ${packBytes.length}\n`,
  );
}

main();
