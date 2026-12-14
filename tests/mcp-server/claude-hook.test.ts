import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const HOOK = path.resolve(__dirname, '../../mcp-server/src/hook/pg-hook-claude.mjs');
const INSTALLER = path.resolve(__dirname, '../../scripts/install-claude-hook.mjs');
// CI builds the Rust binary and exports its absolute path; a skip there would
// hide a broken gate, so an explicitly set PGSCAN_PATH always runs the suite.
const PGSCAN =
  process.env.PGSCAN_PATH ?? path.resolve(__dirname, '../../crate/target/release/pgscan');
const describeHook =
  process.env.PGSCAN_PATH || fs.existsSync(PGSCAN) ? describe : describe.skip;

const IBAN = 'DE89 3704 0044 0532 0130 00';
const EMAIL = 'max.mustermann@example.com';
const PHONE = '+49 30 12345678';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-hook-claude-'));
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

/** The gate's stdout must be exactly one JSON object, starting with "{". */
function decisionOf(stdout: string): Record<string, any> {
  expect(stdout.trimStart().startsWith('{')).toBe(true);
  const parsed = JSON.parse(stdout);
  expect(parsed.hookSpecificOutput.hookEventName).toBe('PreToolUse');
  return parsed.hookSpecificOutput;
}

function event(toolName: string, toolInput: unknown) {
  return { hook_event_name: 'PreToolUse', tool_name: toolName, tool_input: toolInput };
}

function auditLines(): Array<Record<string, any>> {
  return fs
    .readFileSync(path.join(tmpDir, 'audit.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

describeHook('pg-hook-claude.mjs (Claude Code PreToolUse)', () => {
  test('denies Bash commands with high-severity PII, metadata only', () => {
    const result = runHook(event('Bash', { command: `echo ${IBAN} ${EMAIL}` }));

    expect(result.status).toBe(0);
    const decision = decisionOf(result.stdout);
    expect(decision.permissionDecision).toBe('deny');
    expect(decision.permissionDecisionReason).toMatch(/at or above "high" in tool "Bash"/);
    expect(decision.permissionDecisionReason).toMatch(/IBAN:1/);
    expect(result.stdout).not.toContain(IBAN);
    expect(result.stdout).not.toContain(EMAIL);

    const audit = auditLines()[0];
    expect(audit).toMatchObject({ tool_name: 'Bash', decision: 'deny', error_class: null });
    expect(fs.readFileSync(path.join(tmpDir, 'audit.jsonl'), 'utf8')).not.toContain(IBAN);
    expect(audit.counts.by_type).toEqual({ IBAN: 1, EMAIL: 1 });
  });

  test('allows a clean Write', () => {
    const result = runHook(event('Write', { file_path: '/tmp/notes.txt', content: 'hello world' }));

    expect(result.status).toBe(0);
    expect(decisionOf(result.stdout)).toEqual({
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
    });
  });

  test('denies an Edit whose new_string carries an e-mail address', () => {
    // EMAIL is medium in the type table; the threshold is what makes it block.
    const result = runHook(
      event('Edit', { file_path: '/tmp/a.txt', old_string: '', new_string: `mail ${EMAIL}` }),
      { PG_HOOK_DENY_ON: 'medium' },
    );

    expect(result.status).toBe(0);
    const decision = decisionOf(result.stdout);
    expect(decision.permissionDecision).toBe('deny');
    expect(decision.permissionDecisionReason).toMatch(/EMAIL:1/);
  });

  test('denies an undocumented shape through the generic fallback', () => {
    // NotebookEdit has no documented tool_input schema, so it takes the
    // recursive string harvest instead of a named field.
    const result = runHook(
      event('NotebookEdit', {
        cell_id: 'c1',
        new_source: `call ${PHONE}`,
        note: `Konto ${IBAN}`,
      }),
    );

    expect(result.status).toBe(0);
    const decision = decisionOf(result.stdout);
    expect(decision.permissionDecision).toBe('deny');
    expect(decision.permissionDecisionReason).toMatch(/PHONE:1/);
    expect(result.stdout).not.toContain(PHONE);
  });

  test('fails closed on unreadable stdin', () => {
    const result = runHook('not json');

    expect(result.status).toBe(0);
    const decision = decisionOf(result.stdout);
    expect(decision.permissionDecision).toBe('deny');
    expect(decision.permissionDecisionReason).toMatch(/unreadable/);
    expect(auditLines()[0].error_class).toBe('input_unreadable');
  });

  test('fails closed when pgscan is unavailable', () => {
    const result = runHook(event('Write', { content: 'hello' }), {
      PGSCAN_PATH: path.join(tmpDir, 'missing-pgscan'),
    });

    expect(result.status).toBe(0);
    const decision = decisionOf(result.stdout);
    expect(decision.permissionDecision).toBe('deny');
    expect(decision.permissionDecisionReason).toMatch(/scanner unavailable/);
    expect(auditLines()[0].error_class).toBe('pgscan_unavailable');
  });

  test('fails closed with a clear message when PGSCAN_PATH is not set', () => {
    const result = runHook(event('Write', { content: 'hello' }), { PGSCAN_PATH: '' });

    expect(result.status).toBe(0);
    const decision = decisionOf(result.stdout);
    expect(decision.permissionDecision).toBe('deny');
    expect(decision.permissionDecisionReason).toMatch(/PGSCAN_PATH is not set/);
    expect(decision.permissionDecisionReason).toMatch(/Failing closed/);
    expect(auditLines()[0].error_class).toBe('pgscan_unavailable');
  });

  // Windows ignores X_OK, so only POSIX can tell "present but not executable".
  const testPosix = process.platform === 'win32' ? test.skip : test;
  testPosix('fails closed when PGSCAN_PATH is not executable', () => {
    const notExecutable = path.join(tmpDir, 'not-executable-pgscan');
    fs.writeFileSync(notExecutable, '#!/bin/sh\n');
    fs.chmodSync(notExecutable, 0o644);

    const result = runHook(event('Write', { content: 'hello' }), { PGSCAN_PATH: notExecutable });

    expect(result.status).toBe(0);
    const decision = decisionOf(result.stdout);
    expect(decision.permissionDecision).toBe('deny');
    expect(decision.permissionDecisionReason).toMatch(/not an executable file/);
    expect(auditLines()[0].error_class).toBe('pgscan_unavailable');
  });

  test('denies a Task prompt with PII', () => {
    const result = runHook(event('Task', { prompt: `summarize ${IBAN}`, description: 'x' }));

    expect(result.status).toBe(0);
    const decision = decisionOf(result.stdout);
    expect(decision.permissionDecision).toBe('deny');
    expect(decision.permissionDecisionReason).toMatch(/IBAN:1/);
  });

  test('does not scan the file_path field', () => {
    const result = runHook(event('Write', { file_path: `/x/${IBAN}`, content: 'clean' }));

    expect(result.status).toBe(0);
    expect(decisionOf(result.stdout).permissionDecision).toBe('allow');
  });

  test('generic extraction skips path keys', () => {
    const result = runHook(event('mcp__files__put', { path: `/x/${IBAN}`, note: 'clean' }));

    expect(result.status).toBe(0);
    expect(decisionOf(result.stdout).permissionDecision).toBe('allow');
  });

  test('fails closed when the payload was truncated and the prefix is clean', () => {
    // The hook caps scanned bytes at 512 KiB; everything after the cut is
    // never scanned, so an allow would report a scan that did not happen.
    const result = runHook(event('Write', { content: 'A'.repeat(512 * 1024 + 1) }));

    expect(result.status).toBe(0);
    const decision = decisionOf(result.stdout);
    expect(decision.permissionDecision).not.toBe('allow');
    expect(decision.permissionDecisionReason).toMatch(/truncat/i);
    expect(decision.permissionDecisionReason).toMatch(/Failing closed/);
    expect(auditLines()[0]).toMatchObject({
      tool_name: 'Write',
      decision: 'deny',
      error_class: 'input_truncated',
      counts: { total: 0 },
    });
  });

  test('allows non-PreToolUse events without scanning', () => {
    const result = runHook({ hook_event_name: 'PostToolUse', tool_name: 'Bash' });

    expect(result.status).toBe(0);
    expect(decisionOf(result.stdout).permissionDecision).toBe('allow');
  });
});

describe('install-claude-hook.mjs (consent installer)', () => {
  function runInstaller(cwd: string, input: string) {
    return spawnSync(process.execPath, [INSTALLER], {
      cwd,
      input,
      encoding: 'utf8',
    });
  }

  function readSettings(cwd: string) {
    return JSON.parse(fs.readFileSync(path.join(cwd, '.claude', 'settings.json'), 'utf8'));
  }

  test('installs once, stays idempotent and keeps a backup', () => {
    const settingsDir = path.join(tmpDir, '.claude');
    fs.mkdirSync(settingsDir, { recursive: true });
    fs.writeFileSync(path.join(settingsDir, 'settings.json'), '{\n  "model": "keep-me"\n}\n');

    const first = runInstaller(tmpDir, 'y\n');
    expect(first.status).toBe(0);

    const settings = readSettings(tmpDir);
    expect(settings.model).toBe('keep-me');
    expect(settings.hooks.PreToolUse).toHaveLength(1);
    expect(settings.hooks.PreToolUse[0]).toMatchObject({
      matcher: 'Bash|PowerShell|Edit|Write|NotebookEdit|WebFetch|Task|mcp__.*',
      hooks: [{ type: 'command', timeout: 10, onFailure: 'block' }],
    });
    expect(settings.hooks.PreToolUse[0].hooks[0].command).toContain('pg-hook-claude.mjs');

    const second = runInstaller(tmpDir, 'y\n');
    expect(second.status).toBe(0);
    expect(second.stdout).toMatch(/Bereits installiert/);
    expect(readSettings(tmpDir).hooks.PreToolUse).toHaveLength(1);

    const backups = fs.readdirSync(settingsDir).filter((name) => name.startsWith('settings.json.bak-'));
    expect(backups).toHaveLength(1);
  });

  test('writes nothing without consent', () => {
    const result = runInstaller(tmpDir, 'n\n');

    expect(result.status).toBe(0);
    expect(fs.existsSync(path.join(tmpDir, '.claude', 'settings.json'))).toBe(false);
  });

  test('aborts on an unparsable settings file instead of overwriting it', () => {
    const settingsDir = path.join(tmpDir, '.claude');
    fs.mkdirSync(settingsDir, { recursive: true });
    fs.writeFileSync(path.join(settingsDir, 'settings.json'), '{ broken');

    const result = runInstaller(tmpDir, 'y\n');

    expect(result.status).toBe(1);
    expect(fs.readFileSync(path.join(settingsDir, 'settings.json'), 'utf8')).toBe('{ broken');
  });
});
