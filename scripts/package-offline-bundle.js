#!/usr/bin/env node
// Assembles an offline (air-gap) installation bundle from an already-built
// Company Secrets staging directory plus the reviewed extension build ZIP.
//
// Fail-closed like build-intune.ps1: a bundle never ships a pack whose keyId
// has no staged trusted key, and never ships an unsigned pack.
// shortcut: this verifies presence and pairing, not the cryptography; the
// host verifies the pack signature at load time and the Node pack checker runs
// at authoring time. Upgrade: a host-side -verify CLI (see the deployment doc).

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// The Enterprise Chrome extension id from the two-track deployment doc. The
// Company Secrets host only allowlists the Enterprise extension; override with
// --extension-id for another deployment.
const DEFAULT_EXTENSION_ID = 'kbjpjdaankeccmhcpkcleimcmhlahhlk';

const REQUIRED_HOST_FILES = [
  'CompanySecretsHost.exe',
  'install.ps1',
  'install-pack.ps1',
  'uninstall.ps1',
  'detection.ps1',
  'company-secrets.json',
];

const PACK_FILE = 'company-secrets.json';
const SIGNATURE_SUFFIX = '.sig';

function sha256File(filePath) {
  const content = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(content).digest('hex');
}

function copyTree(source, target) {
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) {
      copyTree(from, to);
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

function listFiles(root, relative = '') {
  const found = [];
  for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
    const rel = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      found.push(...listFiles(root, rel));
    } else {
      found.push(rel);
    }
  }
  return found.sort();
}

function assertBundleInputs(options) {
  if (!fs.existsSync(options.nmhDir) || !fs.statSync(options.nmhDir).isDirectory()) {
    throw new Error(`BUNDLE_NMH_DIR_MISSING: ${options.nmhDir}`);
  }
  for (const file of REQUIRED_HOST_FILES) {
    if (!fs.existsSync(path.join(options.nmhDir, file))) {
      throw new Error(`BUNDLE_HOST_FILE_MISSING: ${file}`);
    }
  }
  if (!fs.existsSync(options.extensionZip) || !fs.statSync(options.extensionZip).isFile()) {
    throw new Error(`BUNDLE_EXTENSION_ZIP_MISSING: ${options.extensionZip}`);
  }

  const packPath = path.join(options.nmhDir, PACK_FILE);
  let pack;
  try {
    pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
  } catch (error) {
    throw new Error(`BUNDLE_PACK_MALFORMED: ${error.message}`);
  }
  if (!pack.packId || !pack.keyId) {
    throw new Error('BUNDLE_PACK_SCHEMA: the staged pack is not schema v2 (packId/keyId missing)');
  }
  if (!fs.existsSync(packPath + SIGNATURE_SUFFIX)) {
    throw new Error(`BUNDLE_SIGNATURE_MISSING: ${PACK_FILE}${SIGNATURE_SUFFIX}`);
  }
  const keyPath = path.join(options.nmhDir, 'trusted-keys', `${pack.keyId}.pub`);
  if (!fs.existsSync(keyPath)) {
    throw new Error(`BUNDLE_KEY_MISSING: trusted-keys/${pack.keyId}.pub`);
  }
}

function renderReadme(options, pack) {
  const id = options.extensionId;
  return `# Privacy Guardrail offline installation bundle

Version ${options.version}. Assembled ${new Date().toISOString()}.
Everything in this folder works without internet access to the vendor.

## Verify the bundle first

Every file is listed in SHA256SUMS (the extension ZIP contains the local
detection model assets, so its checksum also proves model integrity):

    sha256sum -c SHA256SUMS      # Linux
    shasum -a 256 -c SHA256SUMS  # macOS

Then verify the pack pair with the bundled host and trust root (elevated):

    .\CompanySecretsHost.exe -verify .\company-secrets.json -keys .\trusted-keys

Exit 0 prints the verified summary; exit 1 names the rejection code.

## Track 1: install the native messaging host (elevated PowerShell)

    cd host
    .\\install.ps1 -ExtensionId ${id} -RulesPath .\\company-secrets.json

install.ps1 registers the Chrome native messaging manifest with the extension
id, installs the signed pack under packs\\ with an active.json pointer, and
copies the trusted key. For a Chrome Web Store-installed Enterprise copy, the
uploaded manifest has no key and the store assigns a different item ID; append
that origin with -CwsExtensionId <CWS_ITEM_ID> or PG_CWS_EXTENSION_ID (the
local/development ID stays in -ExtensionId). If the item ID is unknown at
install time, add chrome-extension://<CWS_ITEM_ID>/ to allowed_origins in the
installed com.privacyguardrail.secrets.json and reinstall/repackage the host.
Rotation and rollback:

    .\\install-pack.ps1 -PackPath .\\new-company-secrets.json

Removing packs\\active.json returns the host to the flat legacy file.

## Track 2: force-install the extension (Chrome Enterprise policy)

The extension deploys through policy, not through this package:

    HKLM\\SOFTWARE\\Policies\\Google\\Chrome\\ExtensionInstallForcelist
    Value: ${id};https://clients2.google.com/service/update2/crx

In a network-isolated environment, use your Chrome update proxy or the
self-hosted CRX path instead; the extension/ ZIP in this bundle is the
reviewed build artifact (including the packaged detection model) for
reference and offline inspection.

## Verify on the endpoint

The extension options page (company rules pack card) must show pack id
${pack.packId}, the pack version, the enabled rule count, and a verified
signature. Any rejection shows a code from the failure table in
docs/release/company-secrets-deployment.md in the project repository.

## After the rollout

Run the kill-switch and tamper drills once per tenant before an incident has
to rely on them; both are described in the project repository under
docs/security/kill-switch.md and the deployment page.
`;
}

function buildOfflineBundle(options) {
  assertBundleInputs(options);

  const pack = JSON.parse(fs.readFileSync(path.join(options.nmhDir, PACK_FILE), 'utf8'));
  const bundleDir = path.join(options.out, `offline-bundle-${options.version}`);

  fs.mkdirSync(bundleDir, { recursive: true });
  copyTree(options.nmhDir, path.join(bundleDir, 'host'));
  if (options.mdmDir && fs.existsSync(options.mdmDir)) {
    copyTree(options.mdmDir, path.join(bundleDir, 'host', 'mdm'));
  }
  fs.mkdirSync(path.join(bundleDir, 'extension'), { recursive: true });
  fs.copyFileSync(options.extensionZip, path.join(bundleDir, 'extension', path.basename(options.extensionZip)));
  fs.writeFileSync(path.join(bundleDir, 'README-offline-install.md'), renderReadme(options, pack));

  // Checksums cover every file including the README; the extension ZIP
  // carries the packaged model assets, so its checksum proves model integrity.
  const sums = listFiles(bundleDir)
    .map((rel) => `${sha256File(path.join(bundleDir, rel))}  ${rel}`);
  fs.writeFileSync(path.join(bundleDir, 'SHA256SUMS'), `${sums.join('\n')}\n`);

  return { bundleDir, files: listFiles(bundleDir).length, packId: pack.packId };
}

function parseArgs(argv) {
  const options = {
    out: null,
    nmhDir: null,
    extensionZip: null,
    version: JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version,
    extensionId: DEFAULT_EXTENSION_ID,
    mdmDir: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--out') { options.out = next; i += 1; continue; }
    if (arg === '--nmh-dir') { options.nmhDir = next; i += 1; continue; }
    if (arg === '--extension-zip') { options.extensionZip = next; i += 1; continue; }
    if (arg === '--version') { options.version = next; i += 1; continue; }
    if (arg === '--extension-id') { options.extensionId = next; i += 1; continue; }
    if (arg === '--mdm-dir') { options.mdmDir = next; i += 1; continue; }
    throw new Error(`Unknown option: ${arg}`);
  }

  for (const required of ['out', 'nmhDir', 'extensionZip']) {
    if (!options[required]) {
      throw new Error(`--${required.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)} is required.`);
    }
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = buildOfflineBundle(options);
  console.log(`Offline bundle: ${result.bundleDir}`);
  console.log(`Files: ${result.files}, pack: ${result.packId}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  DEFAULT_EXTENSION_ID,
  REQUIRED_HOST_FILES,
  buildOfflineBundle,
  parseArgs,
  sha256File,
};
