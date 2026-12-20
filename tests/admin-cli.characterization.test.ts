/**
 * Characterization pins for scripts/admin-cli.ts behavior before refactor.
 * BUG(pinned) marker mapping:
 *   F1  parseArgs split('=', 2) truncates inline values containing '='
 *   F2  rules status fails loudly on a corrupt ledger (fixed 2026-12-20)
 *   F3  rules verify-ledger treats a missing ledger as a valid empty ledger
 *   F6  verify exits 2 on key-id mismatch but 1 on crypto mismatch
 *   F9  flags irrelevant to the active command are accepted and ignored;
 *       (note: truly unknown options still throw "Unknown option --x", exit 2)
 *   F10 --help/-h anywhere in argv overrides the command
 *   F11 runRules validates the bundle before rejecting an unknown action
 */
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { main } from '../scripts/admin-cli';

interface RunResult {
  code: number;
  out: string;
  err: string;
}

async function run(argv: string[], env: Record<string, string> = {}): Promise<RunResult> {
  const out: string[] = [];
  const err: string[] = [];
  const saved = { ...process.env };
  Object.assign(process.env, env);

  const log = jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    out.push(args.join(' '));
  });
  const write = jest.spyOn(process.stdout, 'write').mockImplementation(((chunk: unknown) => {
    out.push(String(chunk));
    return true;
  }) as never);
  const error = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    err.push(args.join(' '));
  });

  try {
    const code = await main(argv);
    return { code, out: out.join('\n'), err: err.join('\n') };
  } finally {
    log.mockRestore();
    write.mockRestore();
    error.mockRestore();
    process.env = saved;
  }
}

const validRule = {
  id: '00000000-0000-4000-8000-000000000001',
  pattern: 'PRJ-[A-Z]{3}',
  entityType: 'PROJECT_CODE',
  replacementTemplate: 'ANON_$1',
  priority: 150, enabled: true, source: 'intune', version: 1,
};

const validPolicy = {
  enabled: true, failClosed: true,
  companySecrets: {
    enabled: true, syncIntervalMinutes: 60, fallbackToCache: true, maxCacheAgeHours: 168,
    schemaVersion: 2, rules: [validRule],
  },
};

let dir: string;

function file(name: string): string {
  return join(dir, name);
}

function writeJson(name: string, value: unknown): string {
  const path = file(name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
}

function keyPair(): { seed: string; publicKey: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pkcs8 = privateKey.export({ type: 'pkcs8', format: 'der' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  return {
    seed: Buffer.from(pkcs8.subarray(pkcs8.length - 32)).toString('base64'),
    publicKey: Buffer.from(spki.subarray(spki.length - 32)).toString('base64'),
  };
}

function keyIdOf(publicKeyBase64: string): string {
  return createHash('sha256').update(Buffer.from(publicKeyBase64, 'base64'))
    .digest().subarray(0, 16).toString('hex');
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pg-admin-cli-char-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('admin CLI characterization', () => {
  // BUG(pinned): F1 — split('=', 2) cuts inline values at a second '='.
  test('F1: inline flag values are truncated at a second "="', async () => {
    const { seed } = keyPair();
    const policy = writeJson('policy.json', validPolicy);
    const sigPath = file('sig.out');

    const signed = await run(['sign', policy, '--key', seed, `--out=${sigPath}=tail`, '--json']);
    expect(signed.code).toBe(0);
    expect(JSON.parse(signed.out)).toMatchObject({ signature: sigPath });
    expect(readFileSync(sigPath, 'utf8')).toMatch(/^PG-SIG-1 /);
    expect(() => readFileSync(`${sigPath}=tail`, 'utf8')).toThrow();
  });

  // BUG(pinned): F10 — --help/-h anywhere wins, even after a real command.
  test('F10: --help/-h anywhere overrides the command', async () => {
    const policy = writeJson('policy.json', validPolicy);
    for (const flag of ['--help', '-h']) {
      const result = await run(['validate', policy, flag]);
      expect(result.code).toBe(0);
      expect(result.out).toContain('Usage: admin-cli');
      expect(result.out).not.toContain('Policy:');
    }
  });

  // BUG(pinned): F9 — irrelevant known flags are silently ignored; unknown options throw.
  test('F9: irrelevant flags are ignored while unknown options error', async () => {
    const policy = writeJson('policy.json', validPolicy);
    const plain = await run(['validate', policy, '--json']);
    const withExtras = await run([
      'validate', policy, '--json', '--actor', 'mallory', '--ledger', file('x'), '--last-counter', '3',
    ]);
    expect(withExtras.code).toBe(0);
    expect(withExtras.out).toBe(plain.out);

    const unknown = await run(['validate', '--nonsense=1', policy]);
    expect(unknown.code).toBe(2);
    expect(unknown.err).toBe('Error: Unknown option --nonsense');
  });

  test('arity errors: exact wording and exit 2', async () => {
    const cases: Array<[string[], string]> = [
      [['validate'], 'Error: validate requires one policy file'],
      [['sign'], 'Error: sign requires one policy file'],
      [['rules'], 'Error: rules requires <action> <bundle.json>'],
      [['rules', 'status'], 'Error: rules requires <action> <bundle.json>'],
    ];
    for (const [argv, message] of cases) {
      const result = await run(argv);
      expect(result.code).toBe(2);
      expect(result.err).toBe(message);
      expect(result.out).toBe('');
    }
  });

  // Regression (fixed 2026-12-20): status no longer masks ledger corruption as "State: none".
  test('F2: rules status fails loudly on a corrupt ledger', async () => {
    const bundle = writeJson('rules.json', { schemaVersion: 2, rules: [validRule] });
    const corruptLedger = file('rules.ledger.json');
    writeFileSync(corruptLedger, '{ not-json');

    const result = await run(['rules', 'status', bundle, '--ledger', corruptLedger]);
    expect(result.code).toBe(2);
    expect(result.err).toMatch(/^Error: /);
    expect(result.out).toBe('');
  });

  // BUG(pinned): F3 — missing ledger is accepted as a valid empty ledger.
  test('F3: rules verify-ledger accepts a missing ledger file', async () => {
    const bundle = writeJson('rules.json', { schemaVersion: 2, rules: [validRule] });
    const missing = file('does-not-exist.ledger.json');

    const result = await run(['rules', 'verify-ledger', bundle, '--ledger', missing]);
    expect(result.code).toBe(0);
    expect(result.out).toBe('Ledger valid (0 records)');
  });

  // BUG(pinned): F6 — key-id mismatch exits 2; matching id with bad crypto exits 1.
  test('F6: verify exit-code asymmetry between key-id and crypto mismatch', async () => {
    const keyA = keyPair();
    const keyB = keyPair();
    const policy = writeJson('policy.json', validPolicy);
    const sig = file('policy.json.sig');
    await run(['sign', policy, '--key', keyA.seed, '--out', sig]);

    const idMismatch = await run(['verify', policy, '--sig', sig, '--public-key', keyB.publicKey]);
    expect(idMismatch.code).toBe(2);
    expect(idMismatch.err).toBe(
      `Error: signature uses key id ${keyIdOf(keyA.publicKey)}, expected ${keyIdOf(keyB.publicKey)}`,
    );

    // Rewrite header to keyB's id; signature bytes remain from keyA.
    const raw = readFileSync(sig, 'utf8');
    writeFileSync(sig, raw.replace(keyIdOf(keyA.publicKey), keyIdOf(keyB.publicKey)));
    const cryptoMismatch = await run(['verify', policy, '--sig', sig, '--public-key', keyB.publicKey]);
    expect(cryptoMismatch.code).toBe(1);
    expect(cryptoMismatch.out).toBe('Invalid signature');
  });

  // BUG(pinned): F11 — bundle validation runs before unknown-action dispatch.
  test('F11: rules validates the bundle before dispatching the action', async () => {
    const corrupt = file('corrupt.rules.json');
    writeFileSync(corrupt, '{ not-json');

    const badBundle = await run(['rules', 'bogus', corrupt]);
    expect(badBundle.code).toBe(2);
    expect(badBundle.err).toMatch(/^Error: /);
    expect(badBundle.err).not.toContain('unknown rule action');

    const validBundle = writeJson('rules.json', { schemaVersion: 2, rules: [validRule] });
    const unknownAction = await run(['rules', 'bogus', validBundle]);
    expect(unknownAction.code).toBe(2);
    expect(unknownAction.err).toBe('Error: unknown rule action bogus');
  });
});
