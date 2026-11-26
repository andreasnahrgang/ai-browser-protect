const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/**
 * The stable extension ID derived from the RSA public key in manifest.json.
 * Rotating the key changes this ID and breaks every deployed policy path.
 */
const EXPECTED_EXTENSION_ID = 'gpjhocajjbfabmaamiabdnnmckfapbkl';

function extensionIdFromKey(keyBase64) {
  const der = Buffer.from(keyBase64, 'base64');
  if (der.length === 0) {
    throw new Error('Extension key is empty or not valid base64.');
  }

  // Throws when the bytes are not a DER SubjectPublicKeyInfo.
  crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });

  const hash = crypto.createHash('sha256').update(der).digest();
  let id = '';
  for (let i = 0; i < 16; i += 1) {
    id += String.fromCharCode(97 + (hash[i] >> 4));
    id += String.fromCharCode(97 + (hash[i] & 0x0f));
  }
  return id;
}

function readManifest(rootDir = process.cwd()) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
}

function main() {
  const manifest = readManifest();
  if (!manifest.key) {
    console.error('manifest.json has no "key"; the extension ID is not stable.');
    process.exitCode = 1;
    return;
  }

  let id;
  try {
    id = extensionIdFromKey(manifest.key);
  } catch (error) {
    console.error(`manifest.json key is invalid: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  if (id !== EXPECTED_EXTENSION_ID) {
    console.error(`Extension ID ${id} does not match the expected ${EXPECTED_EXTENSION_ID}.`);
    console.error('Rotating the key changes the ID and breaks deployed policy paths.');
    process.exitCode = 1;
    return;
  }

  console.log(`Extension ID: ${id}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  EXPECTED_EXTENSION_ID,
  extensionIdFromKey,
  readManifest,
};
