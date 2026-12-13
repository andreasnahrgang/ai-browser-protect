#!/usr/bin/env node
/**
 * K3 invariant: release signing and customer rule signing never share keys or
 * trust paths.
 *
 * Fails when a tracked file contains private key material, when a release
 * surface references the Company Secrets trust root, or when the trust root
 * has no public key. Organizational controls (KMS/HSM custody, four eyes) are
 * documented in docs/security/company-secrets.md and are not checked here.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter((file) => !file.endsWith('.vsix'));

const failures = [];
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;

const TRUSTED_KEYS = 'native-messaging-host/trusted-keys';
const RELEASE_SURFACES = ['.github/workflows', 'scripts/package-release.js', 'scripts/generate-sbom.js'];

for (const file of files) {
  let content;
  try {
    content = readFileSync(path.join(root, file), 'utf8');
  } catch {
    continue;
  }
  if (PRIVATE_KEY.test(content)) failures.push(`${file}: contains private key material`);
}

for (const file of files) {
  if (!RELEASE_SURFACES.some((surface) => file === surface || file.startsWith(`${surface}/`))) {
    continue;
  }
  const content = readFileSync(path.join(root, file), 'utf8');
  if (content.includes('trusted-keys')) {
    failures.push(`${file}: release surface references the Company Secrets trust root`);
  }
}

if (!files.some((file) => file.startsWith(`${TRUSTED_KEYS}/`) && file.endsWith('.pub'))) {
  failures.push(`${TRUSTED_KEYS}: no trusted public key found`);
}

if (failures.length > 0) {
  console.error('Key separation check failed:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(
  `Key separation ok: ${files.length} tracked files, no private keys, release surfaces do not reference ${TRUSTED_KEYS}.`
);
