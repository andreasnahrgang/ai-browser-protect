#!/usr/bin/env node
/**
 * K6 supply-chain invariants.
 *
 * Checks that release signing, SBOM generation and the anti-downgrade counter
 * stay wired, and that no credential files are tracked. Cryptographic key
 * handling itself is checked by scripts/check-key-separation.mjs.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const failures = [];

function check(label, condition) {
  if (condition) {
    console.log(`[supply-chain] ok: ${label}`);
  } else {
    failures.push(label);
  }
}

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
check('sbom script is defined', typeof pkg.scripts?.sbom === 'string');
check('release packaging script exists', existsSync(path.join(root, 'scripts/package-release.js')));
check('sbom generator exists', existsSync(path.join(root, 'scripts/generate-sbom.js')));
check(
  'artifact verification guide exists',
  existsSync(path.join(root, 'docs/release/verifying-artifacts.md'))
);

const ci = readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
check('CI signs release artifacts', /cosign\s+sign-blob/.test(ci));
check('CI verifies release artifacts', /cosign\s+verify-blob/.test(ci));
check('CI signs the SBOM', /sign-blob[^\n]*sbom/i.test(ci));
check('CI uploads sigstore bundles', /sigstore\.json/.test(ci));

const protocol = readFileSync(path.join(root, 'native-messaging-host/protocol.go'), 'utf8');
check('anti-downgrade rollback counter in host protocol', /LastRollbackCounter/.test(protocol));

let tracked = [];
try {
  tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
} catch {
  failures.push('git ls-files failed');
}
const credentialFiles = tracked.filter((file) =>
  /(^|\/)\.npmrc$|\.p12$|\.pfx$|(^|\/)id_rsa$|(^|\/)id_ed25519$/.test(file)
);
check('no credential or private-key files are tracked', credentialFiles.length === 0);
if (credentialFiles.length > 0) console.error(`  tracked: ${credentialFiles.join(', ')}`);

if (failures.length > 0) {
  console.error(`[supply-chain] ${failures.length} check(s) failed: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('[supply-chain] ok');
