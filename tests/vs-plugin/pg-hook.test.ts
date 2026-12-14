import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const HOOK = path.resolve(__dirname, '../../vs-plugin/src/hook/pg-hook.mjs');
// CI builds the Rust binary and exports PGSCAN_PATH; a skip there would hide a
// broken gate, so an explicitly set PGSCAN_PATH always runs the suite.
const PGSCAN =
  process.env.PGSCAN_PATH ?? path.resolve(__dirname, '../../crate/target/release/pgscan');
const describeHook =
  process.env.PGSCAN_PATH || fs.existsSync(PGSCAN) ? describe : describe.skip;

const IBAN = 'DE89 3704 0044 0532 0130 00';
const EMAIL = 'max.mustermann@example.com';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-hook-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function runHook(input: unknown, env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [HOOK], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, PGSCAN_PATH: PGSCAN, PG_HOOK_LOG: path.join(tmpDir, 'audit.jsonl'), ...env },
  });
}

function auditLine(): Record<string, unknown> {
  const line = fs.readFileSync(path.join(tmpDir, 'audit.jsonl'), 'utf8').trim();
  return JSON.parse(line);
}

describeHook('pg-hook.mjs (Copilot preToolUse)', () => {
  test('denies high-severity PII and always exits 0', () => {
    const result = runHook({
      toolName: 'edit',
      toolArgs: { file: 'notes.txt', text: `Konto ${IBAN} von ${EMAIL}` },
    });

    expect(result.status).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.permissionDecision).toBe('deny');
    expect(output.permissionDecisionReason).toMatch(/at or above "high"/);
    expect(result.stdout).not.toContain(IBAN);
    expect(result.stdout).not.toContain(EMAIL);
  });

  test('allows clean arguments', () => {
    const result = runHook({ toolName: 'read', toolArgs: { path: 'README.md' } });

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ permissionDecision: 'allow' });
  });

  test('fails closed when PGSCAN_PATH points at a missing file', () => {
    const result = runHook(
      { toolName: 'write', toolArgs: { text: 'hello' } },
      { PGSCAN_PATH: path.join(tmpDir, 'missing-pgscan') }
    );

    expect(result.status).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.permissionDecision).toBe('deny');
    expect(output.permissionDecisionReason).toMatch(/not an executable file/);
    expect(auditLine().error_class).toBe('pgscan_unavailable');
  });

  test('fails closed when PGSCAN_PATH is not set', () => {
    const result = runHook(
      { toolName: 'write', toolArgs: { text: 'hello' } },
      { PGSCAN_PATH: '' }
    );

    expect(result.status).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.permissionDecision).toBe('deny');
    expect(output.permissionDecisionReason).toMatch(/PGSCAN_PATH is not set/);
    expect(auditLine().error_class).toBe('pgscan_unavailable');
  });

  test('fails closed when PGSCAN_PATH is not executable', () => {
    const binary = path.join(tmpDir, 'non-executable-pgscan');
    fs.writeFileSync(binary, '#!/bin/sh\nexit 0\n');
    fs.chmodSync(binary, 0o644);

    const result = runHook({ toolName: 'write', toolArgs: { text: 'hello' } }, { PGSCAN_PATH: binary });

    expect(result.status).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.permissionDecision).toBe('deny');
    expect(output.permissionDecisionReason).toMatch(/not an executable file/);
    expect(auditLine().error_class).toBe('pgscan_unavailable');
  });

  test('fails closed on its own scan timeout', () => {
    const slow = path.join(tmpDir, 'slow-pgscan');
    fs.writeFileSync(
      slow,
      '#!/usr/bin/env node\nsetTimeout(() => process.stdout.write("{}"), 2000);\n'
    );
    fs.chmodSync(slow, 0o755);

    const result = runHook(
      { toolName: 'write', toolArgs: { text: 'hello' } },
      { PGSCAN_PATH: slow, PG_HOOK_TIMEOUT_MS: '100' }
    );

    expect(result.status).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.permissionDecision).toBe('deny');
    expect(output.permissionDecisionReason).toMatch(/timed out/);
    expect(auditLine().error_class).toBe('timeout');
  });

  test('fails closed on malformed input', () => {
    const result = runHook('not json');

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).permissionDecision).toBe('deny');
    expect(auditLine().error_class).toBe('invalid-input');
  });

  test('writes a metadata-only audit line', () => {
    runHook({ toolName: 'edit', toolArgs: { text: `IBAN ${IBAN}` } });

    const line = fs.readFileSync(path.join(tmpDir, 'audit.jsonl'), 'utf8');
    expect(line).not.toContain(IBAN);
    expect(line).not.toContain(EMAIL);
    expect(auditLine()).toMatchObject({
      tool_name: 'edit',
      decision: 'deny',
      counts: { total: 1, by_type: { IBAN: 1 } },
      max_severity: 'high',
      error_class: null,
    });
  });
});
