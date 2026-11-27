#!/usr/bin/env node
/**
 * Smoke test for the admin CLI signature path.
 *
 * Uses a fixed, test-only Ed25519 seed. Never use this key for real policies.
 */

const { spawnSync } = require('node:child_process');
const { appendFileSync, copyFileSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const CLI = join(process.cwd(), 'dist-admin', 'scripts', 'admin-cli.js');
const SOURCE = join(process.cwd(), 'examples', 'sample-tenant', 'policy.json');
const TEST_SEED = 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=';
const TEST_PUBLIC_KEY = '6kpsY+KcUgq+9VB7Ey7F+ZVHdq6+vnuSQh7qaRRG0iw=';

const dir = mkdtempSync(join(tmpdir(), 'pg-admin-cli-'));
const policy = join(dir, 'policy.json');

function run(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
}

try {
  copyFileSync(SOURCE, policy);

  const signed = run(['sign', policy], { PG_POLICY_SIGNING_KEY: TEST_SEED });
  if (signed.status !== 0) {
    throw new Error(`sign failed: ${signed.stderr || signed.stdout}`);
  }

  const valid = run(['verify', policy], { PG_POLICY_PUBLIC_KEY: TEST_PUBLIC_KEY });
  if (valid.status !== 0 || !valid.stdout.includes('Valid signature')) {
    throw new Error(`verify failed: ${valid.stderr || valid.stdout}`);
  }

  appendFileSync(policy, ' ');
  const tampered = run(['verify', policy], { PG_POLICY_PUBLIC_KEY: TEST_PUBLIC_KEY });
  if (tampered.status !== 1) {
    throw new Error('tampered policy was not rejected');
  }

  console.log('Admin CLI signature smoke test passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
