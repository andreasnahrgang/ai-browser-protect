import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
  priority: 150,
  enabled: true,
  source: 'intune',
  version: 1,
};

const validPolicy = {
  enabled: true,
  failClosed: true,
  companySecrets: {
    enabled: true,
    syncIntervalMinutes: 60,
    fallbackToCache: true,
    maxCacheAgeHours: 168,
    schemaVersion: 2,
    rules: [validRule],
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

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pg-admin-cli-test-'));
});

describe('admin CLI surface', () => {
  test('reports usage for unknown commands', async () => {
    const result = await run(['nope']);
    expect(result.code).toBe(2);
    expect(result.err).toContain('Usage: admin-cli');
  });

  test('validate: exit 0 for a valid policy, 1 for an invalid one', async () => {
    const good = writeJson('policy.json', validPolicy);
    const bad = writeJson('bad.json', { ...validPolicy, unexpected: true });

    const ok = await run(['validate', good, '--json']);
    expect(ok.code).toBe(0);
    expect(JSON.parse(ok.out)).toMatchObject({ valid: true, locked: ['companySecrets', 'enabled', 'failClosed'] });

    const fail = await run(['validate', bad]);
    expect(fail.code).toBe(1);
    expect(fail.out).toContain('ERROR Unknown policy key');
  });

  test('diff: redacted structural diff', async () => {
    const before = writeJson('before.json', validPolicy);
    const after = writeJson('after.json', { ...validPolicy, failClosed: false });

    const result = await run(['diff', before, after, '--json']);
    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.out) as { changes: Array<{ path: string }> };
    expect(parsed.changes).toEqual([expect.objectContaining({ path: 'failClosed' })]);

    const empty = await run(['diff', before, before]);
    expect(empty.out).toContain('No changes.');
  });

  test('simulate: effective settings and corpus dry run', async () => {
    const policy = writeJson('policy.json', validPolicy);
    const corpusDir = join(dir, 'corpus');
    mkdirSync(corpusDir);
    writeFileSync(join(corpusDir, 'sample.txt'), 'PRJ-ABC and PRJ-XYZ');

    const result = await run(['simulate', policy, '--corpus', corpusDir, '--json']);
    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.out) as { corpus: { matches: number } };
    expect(parsed.corpus.matches).toBe(2);
  });

  test('sign/verify: detached signature round trip and tamper detection', async () => {
    const { seed, publicKey } = keyPair();
    const policy = writeJson('policy.json', validPolicy);
    const sig = file('policy.json.sig');

    const signed = await run(['sign', policy, '--key', seed, '--out', sig, '--json']);
    expect(signed.code).toBe(0);
    const { keyId } = JSON.parse(signed.out) as { keyId: string };
    expect(keyId).toMatch(/^[0-9a-f]{32}$/);
    expect(readFileSync(sig, 'utf8')).toMatch(new RegExp(`^PG-SIG-1 ${keyId} `));

    const verified = await run(['verify', policy, '--sig', sig, '--public-key', publicKey]);
    expect(verified.code).toBe(0);
    expect(verified.out).toContain(`Valid signature (keyId ${keyId})`);

    writeFileSync(policy, `${JSON.stringify({ ...validPolicy, failClosed: false }, null, 2)}\n`);
    const tampered = await run(['verify', policy, '--sig', sig, '--public-key', publicKey]);
    expect(tampered.code).toBe(1);
    expect(tampered.out).toContain('Invalid signature');
  });

  test('bundle/verify-bundle: envelope, expiry, rollback, and signature', async () => {
    const { seed, publicKey } = keyPair();
    const policy = writeJson('policy.json', validPolicy);
    const bundlePath = file('policy.bundle.json');

    expect((await run(['bundle', policy])).code).toBe(2);
    const bundled = await run([
      'bundle', policy,
      '--version', '3',
      '--issued', '1800000000000',
      '--expires', '1800086400000',
      '--counter', '4',
      '--out', bundlePath,
    ]);
    expect(bundled.code).toBe(0);
    const envelope = JSON.parse(readFileSync(bundlePath, 'utf8')) as Record<string, unknown>;
    expect(envelope).toMatchObject({ policyVersion: 3, rollbackCounter: 4, issuedAt: 1_800_000_000_000 });

    await run(['sign', bundlePath, '--key', seed, '--out', `${bundlePath}.sig`]);
    const verified = await run([
      'verify-bundle', bundlePath, '--public-key', publicKey, '--last-counter', '3', '--json',
    ]);
    expect(verified.code).toBe(0);
    expect(JSON.parse(verified.out))
      .toMatchObject({ valid: true, policyVersion: 3, rollbackCounter: 4 });

    const rolledBack = await run([
      'verify-bundle', bundlePath, '--public-key', publicKey, '--last-counter', '5',
    ]);
    expect(rolledBack.code).toBe(1);
    expect(rolledBack.out).toContain('rollback rejected');

    const expired = writeJson('expired.bundle.json', {
      ...envelope, issuedAt: 1_700_000_000_000, expiresAt: 1_700_000_000_001,
    });
    const expiredResult = await run(['verify-bundle', expired, '--public-key', publicKey]);
    expect(expiredResult.code).toBe(1);
    expect(expiredResult.out).toContain('expired');
  });

  test('rules: four-eyes lifecycle, status, and ledger verification', async () => {
    const bundlePath = writeJson('rules.json', { schemaVersion: 2, rules: [validRule] });
    const ledgerPath = file('rules.ledger.json');
    const args = (action: string, actor: string) => [
      'rules', action, bundlePath, '--actor', actor, '--ledger', ledgerPath, '--json',
    ];

    expect((await run(['rules', 'draft', bundlePath, '--ledger', ledgerPath])).code).toBe(2);

    const drafted = await run(args('draft', 'alice'));
    expect(drafted.code).toBe(0);
    expect(JSON.parse(drafted.out)).toMatchObject({ record: { action: 'draft', state: 'draft' } });

    expect((await run(args('review', 'alice'))).code).toBe(1);
    expect((await run(args('review', 'bob'))).code).toBe(0);
    expect((await run(args('approve', 'alice'))).code).toBe(1);
    expect((await run(args('approve', 'carol'))).code).toBe(0);
    expect((await run(args('publish', 'dave'))).code).toBe(0);
    expect((await run(args('retire', 'eve'))).code).toBe(0);

    const status = await run(['rules', 'status', bundlePath, '--ledger', ledgerPath, '--json']);
    expect(JSON.parse(status.out)).toMatchObject({ state: { state: 'retired', actor: 'eve' } });

    const verified = await run(['rules', 'verify-ledger', bundlePath, '--ledger', ledgerPath]);
    expect(verified.code).toBe(0);
    expect(verified.out).toContain('Ledger valid (5 records)');

    const tampered = JSON.parse(readFileSync(ledgerPath, 'utf8')) as {
      records: Array<{ actor: string }>;
    };
    tampered.records[0].actor = 'mallory';
    writeFileSync(ledgerPath, `${JSON.stringify(tampered, null, 2)}\n`);
    const broken = await run(['rules', 'verify-ledger', bundlePath, '--ledger', ledgerPath]);
    expect(broken.code).toBe(1);
    expect(broken.out).toContain('ERROR record 0: hash does not match the record');
  });
});
