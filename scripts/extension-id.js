const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { loadManifest } = require('./build-manifest');

/**
 * Stable extension IDs derived from the RSA public keys in the public and
 * enterprise manifests. Rotating a key changes its ID and breaks every
 * deployed policy path.
 */
const EXPECTED_PUBLIC_EXTENSION_ID = 'gpjhocajjbfabmaamiabdnnmckfapbkl';
const EXPECTED_ENTERPRISE_EXTENSION_ID = 'kbjpjdaankeccmhcpkcleimcmhlahhlk';
const EXPECTED_EXTENSION_ID = EXPECTED_PUBLIC_EXTENSION_ID;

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

function verifyManifest(label, manifest, expectedId) {
  if (!manifest.key) {
    return `${label} has no "key"; the extension ID is not stable.`;
  }

  let id;
  try {
    id = extensionIdFromKey(manifest.key);
  } catch (error) {
    return `${label} key is invalid: ${error.message}`;
  }

  if (id !== expectedId) {
    return [
      `${label} extension ID ${id} does not match the expected ${expectedId}.`,
      'Rotating the key changes the ID and breaks deployed policy paths.',
    ].join('\n');
  }

  console.log(`${label} extension ID: ${id}`);
  return null;
}

function main() {
  const rootDir = process.cwd();
  const checks = [
    ['manifest.json', () => readManifest(rootDir), EXPECTED_PUBLIC_EXTENSION_ID],
    [
      'manifest.enterprise.json',
      () => loadManifest({ rootDir, enterprise: true }),
      EXPECTED_ENTERPRISE_EXTENSION_ID,
    ],
  ];
  let failed = false;

  for (const [label, load, expectedId] of checks) {
    let manifest;
    try {
      manifest = load();
    } catch (error) {
      console.error(`${label} is invalid: ${error.message}`);
      failed = true;
      continue;
    }

    const error = verifyManifest(label, manifest, expectedId);
    if (error) {
      console.error(error);
      failed = true;
    }
  }

  if (failed) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  EXPECTED_PUBLIC_EXTENSION_ID,
  EXPECTED_ENTERPRISE_EXTENSION_ID,
  EXPECTED_EXTENSION_ID,
  extensionIdFromKey,
  readManifest,
};
