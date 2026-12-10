import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const SCRIPT = path.resolve(__dirname, '../../vs-plugin/templates/pre-commit.mjs');
const PGSCAN = path.resolve(__dirname, '../../crate/target/release/pgscan');
const describeGate = fs.existsSync(PGSCAN) ? describe : describe.skip;

const IBAN = 'DE89 3704 0044 0532 0130 00';

let repo: string;

beforeEach(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-gate-'));
  execFileSync('git', ['init', '--quiet'], { cwd: repo });
});

afterEach(() => {
  fs.rmSync(repo, { recursive: true, force: true });
});

function stage(file: string, content: string): void {
  fs.writeFileSync(path.join(repo, file), content);
  execFileSync('git', ['add', file], { cwd: repo });
}

function runGate() {
  return spawnSync(process.execPath, [SCRIPT], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, PGSCAN_PATH: PGSCAN },
  });
}

describeGate('pre-commit gate template', () => {
  test('blocks staged high-severity findings with a metadata-only message', () => {
    stage('notes.txt', `Konto ${IBAN}`);

    const result = runGate();

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/blocked by 1 finding/);
    expect(result.stderr).not.toContain(IBAN);
  });

  test('passes a clean staged file', () => {
    stage('notes.txt', 'hello world');

    expect(runGate().status).toBe(0);
  });

  test('fails closed when pgscan is unavailable', () => {
    stage('notes.txt', 'hello world');

    const result = spawnSync(process.execPath, [SCRIPT], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, PGSCAN_PATH: path.join(repo, 'missing-pgscan') },
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Guardrail unavailable/);
  });
});
