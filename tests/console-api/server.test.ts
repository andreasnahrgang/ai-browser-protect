import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import { startConsoleApi } from '../../src/console-api/server';
import type { Authenticator, ConsoleSession } from '../../src/console-api/auth';
import { sessionFromClaims } from '../../src/console-api/auth';
import { createMemoryAuditHook, type AuditEntry } from '../../src/console-api/audit';
import type { FleetStatusSnapshot } from '../../src/shared/fleet-status';

// Content that must never surface in a response, an error, or the audit trail.
const SENTINEL = 'sk-live-SENTINEL-DO-NOT-ECHO';

const BUNDLE_HASH = 'b'.repeat(64);

// Test double for the OIDC boundary: the subject and group claim arrive as
// headers, everything after that is the real mapping and the real session.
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
    const session = sessionFor(subject, groups);
    // A dedicated subject to exercise the expiry branch without a fake clock.
    return subject === 'expired-user' ? { ...session, expiresAt: 1 } : session;
  },
};

const audit = createMemoryAuditHook();

const POLICY = {
  enabled: true,
  failClosed: true,
  companySecrets: {
    enabled: true,
    syncIntervalMinutes: 60,
    fallbackToCache: true,
    maxCacheAgeHours: 168,
    schemaVersion: 2,
    rules: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        pattern: 'PRJ-[A-Z]{3}',
        entityType: 'PROJECT_CODE',
        replacementTemplate: 'ANON_$1',
        priority: 150,
        enabled: true,
        source: 'intune',
        version: 1,
      },
    ],
  },
};

const FLEET_SNAPSHOT = {
  schemaVersion: 1,
  generatedAt: Date.now(),
  extensionVersion: '0.7.0',
  hostVersion: null,
  policySource: 'managed',
  policyHash: 'deadbeef',
  policyLockedFields: 2,
  policyErrors: 0,
  companyRulesEnabled: true,
  rulesSchemaVersion: 2,
  rulesCount: 12,
  rulesSkipped: 0,
  rulesKeyId: null,
  signatureValid: true,
  signatureRequired: false,
  lastRulesSyncAt: null,
  lastRulesSyncSuccess: null,
  lastRulesSyncSource: 'none',
  lastSuccessfulRulesSyncAt: null,
  protectionEnabled: true,
  failClosed: true,
};

let server: Server;
let base: string;

// Publish needs a signer (step 3.3b); the real contract is covered by
// publish-signer.test.ts, this suite only needs a valid answer.
const SIGNER_KEY_ID = '0123456789abcdef0123456789abcdef';
const SIGNATURE = Buffer.alloc(64, 1).toString('base64');

beforeAll(async () => {
  server = await startConsoleApi({
    port: 0,
    authenticator,
    audit,
    maxBodyBytes: 1024,
    rateLimit: { max: 500, windowMs: 60_000 },
    signerKeyId: SIGNER_KEY_ID,
    signer: {
      async sign(request) {
        return { keyId: request.keyId, signature: SIGNATURE, at: Date.now() };
      },
    },
    // `promptText` is not part of the fleet whitelist and must be dropped.
    fleet: [{ ...FLEET_SNAPSHOT, promptText: SENTINEL } as unknown as FleetStatusSnapshot],
  });
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

interface CallOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  subject?: string;
  groups?: readonly string[];
  /** Serialized as JSON; omit for a body-less request. */
  body?: unknown;
  /** Skip the CSRF header (default: send it). */
  csrf?: boolean;
  headers?: Record<string, string>;
}

async function call(path: string, options: CallOptions = {}) {
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = {};
  if (options.subject) headers['x-test-subject'] = options.subject;
  if (options.groups) headers['x-test-groups'] = options.groups.join(',');
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (method === 'POST' && options.subject && options.csrf !== false) {
    headers['x-csrf-token'] = sessionFor(options.subject, options.groups ?? []).csrfToken;
  }
  Object.assign(headers, options.headers);
  return fetch(`${base}${path}`, {
    method,
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

function entriesFor(actor: string): AuditEntry[] {
  return audit.entries().filter((entry) => entry.actor === actor);
}

describe('console API transport and hardening', () => {
  test('rejects a request without a session', async () => {
    const res = await call('/api/fleet');
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({ error: 'unauthenticated' });
  });

  test('rejects an expired session', async () => {
    const res = await call('/api/fleet', { subject: 'expired-user', groups: ['viewer'] });
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({ error: 'session-expired' });
  });

  test('sets security headers and never a CORS wildcard', async () => {
    const res = await call('/api/fleet');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  test('rejects an unknown role with 403', async () => {
    const res = await call('/api/fleet', { subject: 'carol', groups: ['wizard'] });
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ error: 'forbidden' });
    expect(entriesFor('carol').at(-1)).toMatchObject({ decision: 'deny', reason: 'forbidden' });
  });

  test('requires the CSRF token on POST', async () => {
    const missing = await call('/api/policy/validate', {
      subject: 'erin',
      groups: ['viewer'],
      body: { policy: POLICY },
      csrf: false,
    });
    expect(missing.status).toBe(403);
    await expect(missing.json()).resolves.toEqual({ error: 'csrf-invalid' });

    const wrong = await call('/api/policy/validate', {
      subject: 'erin',
      groups: ['viewer'],
      body: { policy: POLICY },
      headers: { 'x-csrf-token': 'not-the-session-token' },
    });
    expect(wrong.status).toBe(403);
  });

  test('rejects a foreign origin on POST', async () => {
    const res = await call('/api/policy/validate', {
      subject: 'erin',
      groups: ['viewer'],
      body: { policy: POLICY },
      headers: { origin: 'https://evil.example' },
    });
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ error: 'origin-rejected' });
  });

  test('rejects oversized bodies with 413', async () => {
    const res = await call('/api/policy/validate', {
      subject: 'erin',
      groups: ['viewer'],
      body: { policy: { filler: 'x'.repeat(2048) } },
    });
    expect(res.status).toBe(413);
  });

  test('rejects a foreign media type with 415 and broken JSON with 400', async () => {
    const wrongType = await fetch(`${base}/api/policy/validate`, {
      method: 'POST',
      headers: {
        'x-test-subject': 'erin',
        'x-test-groups': 'viewer',
        'x-csrf-token': sessionFor('erin', ['viewer']).csrfToken,
        'content-type': 'text/plain',
      },
      body: 'policy=1',
    });
    expect(wrongType.status).toBe(415);

    const arrayBody = await call('/api/policy/validate', {
      subject: 'erin',
      groups: ['viewer'],
      body: [{ policy: POLICY }],
    });
    expect(arrayBody.status).toBe(400);
  });

  test('answers unknown routes, wrong methods, and rate limits', async () => {
    expect((await call('/api/unknown', { subject: 'erin', groups: ['viewer'] })).status).toBe(404);
    expect((await call('/api/fleet', { subject: 'erin', groups: ['viewer'], method: 'DELETE' })).status)
      .toBe(405);

    const limited = await startConsoleApi({
      port: 0,
      authenticator,
      audit: createMemoryAuditHook(),
      rateLimit: { max: 2, windowMs: 60_000 },
    });
    const { port } = limited.address() as AddressInfo;
    const url = `http://127.0.0.1:${port}/api/fleet`;
    try {
      const statuses = [
        (await fetch(url)).status,
        (await fetch(url)).status,
        (await fetch(url)).status,
      ];
      expect(statuses).toEqual([401, 401, 429]);
    } finally {
      await new Promise<void>((resolve) => limited.close(() => resolve()));
    }
  });
});

describe('console API core results', () => {
  test('returns the policy validator result for a valid request', async () => {
    const res = await call('/api/policy/validate', {
      subject: 'erin',
      groups: ['viewer'],
      body: { policy: POLICY },
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      valid: true,
      errors: [],
      locked: ['companySecrets', 'enabled', 'failClosed'],
    });
  });

  test('diffs without values and simulates without echoing corpus text', async () => {
    const diff = await call('/api/policy/diff', {
      subject: 'erin',
      groups: ['viewer'],
      body: { before: POLICY, after: { ...POLICY, failClosed: false } },
    });
    expect(diff.status).toBe(200);
    const entries = (await diff.json()) as Array<Record<string, unknown>>;
    expect(entries).toEqual([
      expect.objectContaining({ path: 'failClosed', change: 'changed', note: 'value redacted' }),
    ]);

    const simulate = await call('/api/policy/simulate', {
      subject: 'erin',
      groups: ['viewer'],
      body: {
        policy: POLICY,
        corpus: [{ name: 'sample.txt', text: `PRJ-ABC ${SENTINEL}` }],
      },
    });
    expect(simulate.status).toBe(200);
    const body = await simulate.json();
    expect(body).toMatchObject({
      valid: true,
      corpus: { texts: 1, matches: 1 },
    });
    expect(JSON.stringify(body)).not.toContain(SENTINEL);
  });

  test('serves fleet metadata as self-reported and drops unknown fields', async () => {
    const res = await call('/api/fleet', { subject: 'erin', groups: ['viewer'] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      verification: 'self-reported',
      entries: [{ extensionVersion: '0.7.0', stale: false }],
    });
    expect(JSON.stringify(body)).not.toContain(SENTINEL);
  });

  test('denies the audit view to a role without audit.read', async () => {
    const res = await call('/api/audit', { subject: 'bob-audit', groups: ['author'] });
    expect(res.status).toBe(403);
    const viewer = await call('/api/audit', { subject: 'erin', groups: ['viewer'] });
    expect(viewer.status).toBe(200);
    const body = (await viewer.json()) as { entries: AuditEntry[] };
    expect(body.entries.length).toBeGreaterThan(0);
  });
});

describe('console API four eyes', () => {
  test('enforces separation across the whole lifecycle', async () => {
    const transition = (subject: string, groups: string[], action: string) =>
      call('/api/rules/lifecycle', {
        subject,
        groups,
        body: { bundleHash: BUNDLE_HASH, ruleIds: ['rule-1'], action },
      });

    const draft = await transition('bob', ['author'], 'draft');
    expect(draft.status).toBe(200);

    const selfReview = await transition('bob', ['author', 'reviewer'], 'review');
    expect(selfReview.status).toBe(403);
    await expect(selfReview.json()).resolves.toEqual({
      error: 'reviewer must differ from the author',
    });
    expect(entriesFor('bob').at(-1)).toMatchObject({
      decision: 'deny',
      reason: 'reviewer must differ from the author',
    });

    expect((await transition('alice', ['reviewer'], 'review')).status).toBe(200);

    const selfApprove = await transition('alice', ['reviewer', 'approver'], 'approve');
    expect(selfApprove.status).toBe(403);
    await expect(selfApprove.json()).resolves.toEqual({
      error: 'approver must differ from the reviewer',
    });

    expect((await transition('carol', ['approver'], 'approve')).status).toBe(200);

    const authorPublish = await transition('bob', ['author', 'publisher'], 'publish');
    expect(authorPublish.status).toBe(403);
    await expect(authorPublish.json()).resolves.toEqual({
      error: 'publisher must differ from the author',
    });

    const published = await transition('dave', ['publisher'], 'publish');
    expect(published.status).toBe(200);
    const record = (await published.json()) as { record: { state: string; actor: string; hash: string } };
    expect(record.record).toMatchObject({ state: 'published', actor: 'dave' });
    expect(record.record.hash).toMatch(/^[0-9a-f]{64}$/);

    const view = await call('/api/rules/lifecycle', { subject: 'erin', groups: ['viewer'] });
    expect(view.status).toBe(200);
    const ledger = (await view.json()) as { records: Array<{ action: string; actor: string }> };
    expect(ledger.records.map((entry) => entry.action)).toEqual([
      'draft',
      'review',
      'approve',
      'publish',
    ]);
    expect(JSON.stringify(ledger)).not.toContain('PRJ-');
  });

  test('rejects a transition the state machine does not allow', async () => {
    const bundleHash = 'c'.repeat(64);
    const draft = await call('/api/rules/lifecycle', {
      subject: 'bob',
      groups: ['author'],
      body: { bundleHash, ruleIds: ['rule-2'], action: 'draft' },
    });
    expect(draft.status).toBe(200);

    // Publish without review/approve: four eyes are satisfied, the state is not.
    const publish = await call('/api/rules/lifecycle', {
      subject: 'dave',
      groups: ['publisher'],
      body: { bundleHash, ruleIds: ['rule-2'], action: 'publish' },
    });
    expect(publish.status).toBe(400);
    await expect(publish.json()).resolves.toEqual({ error: 'lifecycle-rejected' });
  });

  test('rejects an unknown lifecycle action without echoing the body', async () => {
    const res = await call('/api/rules/lifecycle', {
      subject: 'bob',
      groups: ['author'],
      body: { bundleHash: BUNDLE_HASH, ruleIds: ['rule-1'], action: SENTINEL },
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toEqual({ error: 'invalid-action' });
    expect(JSON.stringify(body)).not.toContain(SENTINEL);
  });
});

describe('console API audit hook', () => {
  test('stores metadata only, never request content', async () => {
    await call('/api/policy/simulate', {
      subject: 'audit-user',
      groups: ['viewer'],
      body: {
        policy: { ...POLICY, note: SENTINEL },
        corpus: [{ name: 'sample.txt', text: SENTINEL }],
      },
    });

    const entries = entriesFor('audit-user');
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(Object.keys(entry).sort()).toEqual([
        'action',
        'actor',
        'at',
        'decision',
        'reason',
        'route',
      ]);
      for (const value of Object.values(entry)) {
        expect(String(value).length).toBeLessThanOrEqual(80);
      }
    }
    expect(JSON.stringify(audit.entries())).not.toContain(SENTINEL);
    expect(entries.at(-1)).toMatchObject({
      action: 'policy.read',
      decision: 'allow',
      route: 'POST /api/policy/simulate',
    });
  });
});
