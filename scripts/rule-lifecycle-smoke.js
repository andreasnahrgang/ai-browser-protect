#!/usr/bin/env node
/**
 * Smoke test for the rule lifecycle CLI.
 * Uses the synthetic sample bundle and a temporary ledger.
 */

const { spawnSync } = require('node:child_process');
const { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const CLI = join(process.cwd(), 'dist-admin', 'scripts', 'admin-cli.js');
const SOURCE = join(process.cwd(), 'examples', 'sample-tenant', 'rules.json');

const dir = mkdtempSync(join(tmpdir(), 'pg-rule-lifecycle-'));
const bundle = join(dir, 'rules.json');
const ledger = join(dir, 'rules.lifecycle.json');

function run(args) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
}

function step(action, actor, expected = 0) {
  const result = run(['rules', action, bundle, '--actor', actor, '--ledger', ledger]);
  if (result.status !== expected) {
    throw new Error(
      `${action} by ${actor} exited ${result.status}: ${result.stderr || result.stdout}`,
    );
  }
  return result;
}

try {
  copyFileSync(SOURCE, bundle);

  step('draft', 'alice');
  step('review', 'bob');
  step('approve', 'alice', 1); // four eyes
  step('approve', 'carol');
  step('publish', 'dave');
  step('retire', 'eve');

  const verify = run(['rules', 'verify-ledger', bundle, '--ledger', ledger]);
  if (verify.status !== 0) {
    throw new Error(`ledger verification failed: ${verify.stderr || verify.stdout}`);
  }

  const data = JSON.parse(readFileSync(ledger, 'utf8'));
  data.records[0].actor = 'mallory';
  writeFileSync(ledger, `${JSON.stringify(data, null, 2)}\n`);
  const tampered = run(['rules', 'verify-ledger', bundle, '--ledger', ledger]);
  if (tampered.status !== 1) {
    throw new Error('tampered ledger was not rejected');
  }

  console.log('Rule lifecycle smoke test passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
