import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { AuditEntry } from '../../src/console-api/audit';
import type { Authenticator, ConsoleSession } from '../../src/console-api/auth';
import { sessionFromClaims } from '../../src/console-api/auth';
import { startConsoleApi, type ConsoleApiOptions } from '../../src/console-api/server';
import type { SignerClient, SignerRequest } from '../../src/console-api/signer';

const BUNDLE_HASH = 'a'.repeat(64);
const KEY_ID = '0123456789abcdef0123456789abcdef';
const SIGNATURE = Buffer.alloc(64, 7).toString('base64');
const AT = 1_800_000_000_000;

const sessions = new Map<string, ConsoleSession>();

function sessionFor(subject: string, groups: readonly string[] = []): ConsoleSession {
  const key = `${subject}|${groups.join(',')}`;
  const cached = sessions.get(key);
  if (cached) return cached;
  const created = sessionFromClaims({ sub: subject, groups });
  if (!created) throw new Error('test subject is invalid');
  sessions.set(key, created);
  return created;
}

const authenticator: Authenticator = {
  authenticate(req) {
    const subject = req.headers['x-test-subject'];
    if (typeof subject !== 'string' || subject === '') return null;
    const groups = String(req.headers['x-test-groups'] ?? '')
      .split(',')
      .filter(Boolean);
    return sessionFor(subject, groups);
  },
};

const dirs: string[] = [];

function newDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pg-console-publish-'));
  dirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

interface SignerDouble {
  calls: SignerRequest[];
  client: SignerClient;
}

function signerDouble(answer: (request: SignerRequest) => unknown = () => ({
  keyId: KEY_ID,
  signature: SIGNATURE,
  at: AT,
})): SignerDouble {
  const calls: SignerRequest[] = [];
  return {
    calls,
    client: {
      async sign(request) {
        calls.push(request);
        return answer(request) as Awaited<ReturnType<SignerClient['sign']>>;
      },
    },
  };
}

interface Harness {
  server: Server;
  base: string;
}

async function startApi(options: Partial<ConsoleApiOptions>): Promise<Harness> {
  const server = await startConsoleApi({
    port: 0,
    authenticator,
    maxBodyBytes: 64 * 1024,
    rateLimit: { max: 500, windowMs: 60_000 },
    ...options,
  });
  const { port } = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${port}` };
}

async function stop(harness: Harness): Promise<void> {
  await new Promise<void>((resolve) => harness.server.close(() => resolve()));
}

interface CallOptions {
  subject: string;
  groups: readonly string[];
  body?: unknown;
}

async function call(harness: Harness, path: string, options: CallOptions): Promise<Response> {
  const headers: Record<string, string> = {
    'x-test-subject': options.subject,
    'x-test-groups': options.groups.join(','),
  };
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    headers['x-csrf-token'] = sessionFor(options.subject, options.groups).csrfToken;
  }
  return fetch(`${harness.base}${path}`, {
    method: options.body === undefined ? 'GET' : 'POST',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

function transition(
  harness: Harness,
  who: { subject: string; groups: readonly string[] },
  action: string,
): Promise<Response> {
  return call(harness, '/api/rules/lifecycle', {
    ...who,
    body: { bundleHash: BUNDLE_HASH, ruleIds: ['rule-1'], action },
  });
}

const AUTHOR = { subject: 'bob', groups: ['author'] };
const REVIEWER = { subject: 'alice', groups: ['reviewer'] };
const APPROVER = { subject: 'carol', groups: ['approver'] };
const PUBLISHER = { subject: 'dave', groups: ['publisher'] };
const VIEWER = { subject: 'erin', groups: ['viewer'] };

async function approveBundle(harness: Harness): Promise<void> {
  for (const [who, action] of [
    [AUTHOR, 'draft'],
    [REVIEWER, 'review'],
    [APPROVER, 'approve'],
  ] as const) {
    const res = await transition(harness, who, action);
    expect(res.status).toBe(200);
  }
}

async function ledgerActors(harness: Harness): Promise<string[]> {
  const res = await call(harness, '/api/rules/lifecycle', VIEWER);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { records: Array<{ action: string; actor: string }> };
  return body.records.map((record) => `${record.action}:${record.actor}`);
}

describe('console API publish with the separate signer', () => {
  test('refuses to publish without a signer and leaves no published record', async () => {
    const dir = newDir();
    const first = await startApi({ persistence: { directory: dir } });
    try {
      await approveBundle(first);
      const refused = await transition(first, PUBLISHER, 'publish');
      expect(refused.status).toBe(503);
      await expect(refused.json()).resolves.toEqual({ error: 'signer-unavailable' });
      expect(await ledgerActors(first)).toEqual([
        'draft:bob',
        'review:alice',
        'approve:carol',
      ]);
    } finally {
      await stop(first);
    }

    // The refusal is durable: a restart still shows an approved, unpublished bundle.
    const second = await startApi({ persistence: { directory: dir } });
    try {
      expect((await transition(second, PUBLISHER, 'publish')).status).toBe(503);
      expect((await ledgerActors(second)).at(-1)).toBe('approve:carol');
    } finally {
      await stop(second);
    }
  });

  test('refuses a publish without four eyes even when the signer is ready', async () => {
    const dir = newDir();
    const signer = signerDouble();
    const harness = await startApi({
      persistence: { directory: dir },
      signer: signer.client,
      signerKeyId: KEY_ID,
    });
    try {
      await approveBundle(harness);

      // The author may not publish their own bundle.
      const selfPublish = await transition(harness, { subject: 'bob', groups: ['author', 'publisher'] }, 'publish');
      expect(selfPublish.status).toBe(403);
      await expect(selfPublish.json()).resolves.toEqual({
        error: 'publisher must differ from the author',
      });

      // An admin has no publish right at all, so the chain cannot be skipped.
      const adminPublish = await transition(harness, { subject: 'root', groups: ['admin'] }, 'publish');
      expect(adminPublish.status).toBe(403);
      await expect(adminPublish.json()).resolves.toEqual({ error: 'forbidden' });

      expect(signer.calls).toHaveLength(0);
      expect((await ledgerActors(harness)).at(-1)).toBe('approve:carol');
    } finally {
      await stop(harness);
    }
  });

  test('publishes with the signer double, persists the signature, and audits the decision', async () => {
    const dir = newDir();
    const firstSigner = signerDouble();
    const first = await startApi({
      persistence: { directory: dir },
      signer: firstSigner.client,
      signerKeyId: KEY_ID,
    });
    try {
      await approveBundle(first);
    } finally {
      await stop(first);
    }

    // Restart on the same directory: the four-eyes history is on disk.
    const secondSigner = signerDouble();
    const second = await startApi({
      persistence: { directory: dir },
      signer: secondSigner.client,
      signerKeyId: KEY_ID,
    });
    try {
      // The approved record on disk is the evidence the signer checks.
      const before = (await (await call(second, '/api/rules/lifecycle', VIEWER)).json()) as {
        records: Array<{ hash: string; action: string }>;
      };
      const approval = before.records.at(-1);
      expect(approval?.action).toBe('approve');

      const published = await transition(second, PUBLISHER, 'publish');
      expect(published.status).toBe(200);
      const body = (await published.json()) as {
        record: { action: string; actor: string; hash: string };
        signature: { keyId: string; signature: string; at: number };
      };
      expect(body.record).toMatchObject({ action: 'publish', actor: 'dave' });
      expect(body.signature).toEqual({ keyId: KEY_ID, signature: SIGNATURE, at: AT });

      // Only hash, key id, and the ledger approval go to the signer.
      expect(secondSigner.calls).toEqual([
        {
          action: 'publish',
          bundleHash: BUNDLE_HASH,
          keyId: KEY_ID,
          ledgerRecordHash: approval?.hash,
          at: expect.any(Number),
        },
      ]);
      // The request carries metadata only: hash, key id, ledger approval.
      expect(Object.keys(secondSigner.calls[0]).sort()).toEqual([
        'action',
        'at',
        'bundleHash',
        'keyId',
        'ledgerRecordHash',
      ]);

      expect(await ledgerActors(second)).toEqual([
        'draft:bob',
        'review:alice',
        'approve:carol',
        'publish:dave',
      ]);
    } finally {
      await stop(second);
    }

    // A further restart serves the ledger and the metadata-only audit trail.
    const third = await startApi({ persistence: { directory: dir } });
    try {
      expect(await ledgerActors(third)).toHaveLength(4);
      const auditRes = await call(third, '/api/audit', VIEWER);
      expect(auditRes.status).toBe(200);
      const { entries } = (await auditRes.json()) as { entries: AuditEntry[] };
      expect(entries).toContainEqual(
        expect.objectContaining({ action: 'bundle.publish', decision: 'allow', actor: 'dave' }),
      );
      expect(JSON.stringify(entries)).not.toContain(SIGNATURE);
    } finally {
      await stop(third);
    }
  });

  test('keeps the bundle unpublished when the signer fails or answers for another key', async () => {
    const dir = newDir();
    const failing: SignerClient = {
      async sign() {
        throw new Error('signer offline');
      },
    };
    const harness = await startApi({
      persistence: { directory: dir },
      signer: failing,
      signerKeyId: KEY_ID,
    });
    try {
      await approveBundle(harness);

      const failed = await transition(harness, PUBLISHER, 'publish');
      expect(failed.status).toBe(502);
      await expect(failed.json()).resolves.toEqual({ error: 'signer-failed' });
      expect((await ledgerActors(harness)).at(-1)).toBe('approve:carol');
    } finally {
      await stop(harness);
    }

    // A wrong key id is refused as well; a healthy signer can then publish.
    const wrongKey = await startApi({
      persistence: { directory: dir },
      signer: signerDouble(() => ({ keyId: 'f'.repeat(32), signature: SIGNATURE, at: AT })).client,
      signerKeyId: KEY_ID,
    });
    try {
      expect((await transition(wrongKey, PUBLISHER, 'publish')).status).toBe(502);
      expect((await ledgerActors(wrongKey)).at(-1)).toBe('approve:carol');
    } finally {
      await stop(wrongKey);
    }

    const healthy = await startApi({
      persistence: { directory: dir },
      signer: signerDouble().client,
      signerKeyId: KEY_ID,
    });
    try {
      expect((await transition(healthy, PUBLISHER, 'publish')).status).toBe(200);
      expect((await ledgerActors(healthy)).at(-1)).toBe('publish:dave');
    } finally {
      await stop(healthy);
    }
  });
});
