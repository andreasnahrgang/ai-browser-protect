/**
 * Characterization tests for gateway-service route arms in server.ts that were
 * previously untested: GET /metrics, the non-POST 404 guard, fallback POST 404,
 * GET /v1/ready, POST /v1/mcp/scan validation, and the breaker-open 503 gate.
 *
 * Pins the current (IST) behavior only. Bugs are recorded as BUG(pinned)
 * comments, not fixed.
 *
 * Documented test gaps (not black-box reachable):
 * - /v1/ready `degraded: true`: reachable only while the breaker is open. The
 *   readiness route bypasses the 503 gate and reports degradation without
 *   mutating the breaker (isRecovering() is a read-only view).
 * - Breaker open is reachable deterministically via the 503 from
 *   POST /v1/restore/stream without a vault plus an injected
 *   `circuitBreaker.failureThreshold: 1`. The 504 request-budget timeout path
 *   (another >=500 route into recordFailure) is not exercised.
 */
import type { AddressInfo } from 'node:net';

import { createGatewayServer } from '../../gateway-service/src/server';

const TOKEN = 'test-token';
let server: ReturnType<typeof createGatewayServer>;
let base: string;

async function listen(instance: ReturnType<typeof createGatewayServer>): Promise<string> {
  await new Promise<void>((resolve) => instance.listen(0, '127.0.0.1', resolve));
  const { port } = instance.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

async function close(instance: ReturnType<typeof createGatewayServer>): Promise<void> {
  await new Promise<void>((resolve) => instance.close(() => resolve()));
}

const post = (
  targetBase: string,
  path: string,
  body: unknown,
  token: string | null = TOKEN
) =>
  fetch(`${targetBase}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  server = createGatewayServer({
    token: TOKEN,
    maxBodyBytes: 1024,
    accessLog: false,
    vault: { masterKey: new Uint8Array(32).fill(7) },
    ner: 'fixture',
    tenantId: 'test-tenant',
  });
  base = await listen(server);
});

afterAll(async () => {
  await close(server);
});

describe('gateway route characterization', () => {
  it('serves GET /metrics without auth in Prometheus text format', async () => {
    // Probe route unique to this test so its metric values are deterministic.
    const probe = await fetch(`${base}/v1/metrics-probe-delete`, { method: 'DELETE' });
    expect(probe.status).toBe(404);
    await probe.text();

    const res = await fetch(`${base}/metrics`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/plain; version=0.0.4');
    const body = await res.text();
    expect(body.endsWith('\n')).toBe(true);

    const lines = body.split('\n').slice(0, -1);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line).toMatch(
        /^pg_gateway_(requests_total|request_duration_ms_sum)\{route="[^"]*",status="\d{3}"\} \d+$/
      );
    }
    expect(body).toContain(
      'pg_gateway_requests_total{route="DELETE /v1/metrics-probe-delete",status="404"} 1'
    );
    expect(body).toMatch(
      /pg_gateway_request_duration_ms_sum\{route="DELETE \/v1\/metrics-probe-delete",status="404"\} \d+/
    );
  });

  it('returns the 404 JSON shape for non-POST routes without auth', async () => {
    const res = await fetch(`${base}/v1/analyze`, { method: 'DELETE' });
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    await expect(res.json()).resolves.toEqual({ error: 'not found' });
  });

  it('reports ready status with engine, breaker and ner fields', async () => {
    const res = await fetch(`${base}/v1/ready`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    await expect(res.json()).resolves.toEqual({
      ready: true,
      engine: 'lazy',
      degraded: false,
      ner: true,
      company: null,
    });
  });

  it('parses the body before answering the fallback 404 for unknown POSTs', async () => {
    const valid = await post(base, '/v1/nope', { a: 1 });
    expect(valid.status).toBe(404);
    expect(valid.headers.get('content-type')).toBe('application/json; charset=utf-8');
    await expect(valid.json()).resolves.toEqual({ error: 'not found' });

    // BUG(pinned): Ex E15 — unbekannte POST-Routen parsen erst den Body
    // (server.ts L238 readBody/parseObject) und antworten erst danach 404.
    // Ein non-Object-Body liefert deshalb 400 statt 404.
    const nonObject = await post(base, '/v1/nope', []);
    expect(nonObject.status).toBe(400);
    await expect(nonObject.json()).resolves.toEqual({ error: 'bad request' });

    const unauthenticated = await post(base, '/v1/nope', { a: 1 }, null);
    expect(unauthenticated.status).toBe(401);
    await expect(unauthenticated.json()).resolves.toEqual({ error: 'unauthorized' });
  });

  it('scans valid MCP hook input and rejects invalid phase or non-object bodies', async () => {
    const review = await post(base, '/v1/mcp/scan', {
      phase: 'request',
      tool: 'send_email',
      payload: { to: 'max@example.com' },
    });
    expect(review.status).toBe(200);
    const reviewBody = (await review.json()) as Record<string, unknown>;
    expect(Object.keys(reviewBody).sort()).toEqual([
      'decision',
      'findings',
      'scanned_strings',
      'truncated',
    ]);
    expect(reviewBody).toMatchObject({
      decision: 'review',
      scanned_strings: 1,
      truncated: false,
    });
    const findings = reviewBody.findings as Array<Record<string, unknown>>;
    expect(findings).toHaveLength(1);
    expect(Object.keys(findings[0]).sort()).toEqual([
      'end',
      'entity_type',
      'path',
      'score',
      'source',
      'start',
    ]);
    expect(findings[0]).toMatchObject({
      path: '$.to',
      entity_type: 'EMAIL',
      start: 0,
      end: 15,
    });
    expect(typeof findings[0].score).toBe('number');
    expect(typeof findings[0].source).toBe('string');

    const allow = await post(base, '/v1/mcp/scan', {
      phase: 'response',
      payload: { text: 'Alles erledigt.' },
    });
    expect(allow.status).toBe(200);
    await expect(allow.json()).resolves.toEqual({
      decision: 'allow',
      findings: [],
      scanned_strings: 1,
      truncated: false,
    });

    const badPhase = await post(base, '/v1/mcp/scan', { phase: 'nope', payload: {} });
    expect(badPhase.status).toBe(400);
    await expect(badPhase.json()).resolves.toEqual({ error: 'bad request' });

    for (const nonObject of [[], null]) {
      const res = await post(base, '/v1/mcp/scan', nonObject);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({ error: 'bad request' });
    }
  });
});

describe('breaker-open gate characterization', () => {
  let breakerServer: ReturnType<typeof createGatewayServer>;
  let breakerBase: string;

  beforeAll(async () => {
    // No vault: POST /v1/restore/stream deterministically answers 503, which
    // counts as a failure and opens the breaker after one request.
    breakerServer = createGatewayServer({
      token: TOKEN,
      maxBodyBytes: 1024,
      accessLog: false,
      ner: 'fixture',
      circuitBreaker: { failureThreshold: 1, cooldownMs: 60_000 },
      tenantId: 'test-tenant',
    });
    breakerBase = await listen(breakerServer);
  });

  afterAll(async () => {
    await close(breakerServer);
  });

  it('opens on a 503, reports degraded on ready, and still fails traffic fast', async () => {
    const trigger = await post(breakerBase, '/v1/restore/stream', {});
    expect(trigger.status).toBe(503);
    await expect(trigger.json()).resolves.toEqual({ error: 'vault is not configured' });

    // BUG(pinned): Ex E4 — Rate-Limit- und Breaker-Gate kehren vor
    // withTimeout(...).finally() zurück; sie schreiben Metrics/Access-Log von
    // Hand und überspringen audit.emit sowie breaker.recordSuccess/Failure.
    // Regression (fixed 2026-12-20): readiness now bypasses the 503 gate and
    // reports degradation without consuming or closing the breaker.
    const ready = await fetch(`${breakerBase}/v1/ready`);
    expect(ready.status).toBe(200);
    expect(ready.headers.get('content-type')).toBe('application/json; charset=utf-8');
    const readyBody = (await ready.json()) as { ready: boolean; engine: string; degraded: boolean; ner: boolean };
    expect(readyBody).toMatchObject({ ready: true, degraded: true, ner: true });
    // The engine flag reflects module-global state: earlier suites in this
    // file may have already loaded the WASM engine, so both values are valid.
    expect(['lazy', 'loaded']).toContain(readyBody.engine);

    // Gate runs before the route table, so even /metrics is gated while open.
    const metrics = await fetch(`${breakerBase}/metrics`);
    expect(metrics.status).toBe(503);
    await expect(metrics.json()).resolves.toEqual({ error: 'degraded' });
  });
});

describe('engine crash mapping', () => {
  let crashServer: ReturnType<typeof createGatewayServer>;
  let crashBase: string;

  beforeAll(async () => {
    // resolveNerProvider passes a full provider object through (ner.ts), so a
    // throwing detect() is the deterministic engine-crash seam.
    crashServer = createGatewayServer({
      token: TOKEN,
      maxBodyBytes: 1024,
      accessLog: false,
      vault: { masterKey: new Uint8Array(32).fill(7) },
      ner: { mode: 'fixture', detect: async () => { throw new Error('engine exploded'); } },
      tenantId: 'test-tenant',
    });
    crashBase = await listen(crashServer);
  });

  afterAll(async () => {
    await close(crashServer);
  });

  it('maps a crashing engine to 500 internal error', async () => {
    const res = await post(crashBase, '/v1/analyze', { text: 'Alice from Berlin' });
    // Regression (fixed 2026-12-20): engine crashes used to surface as 400 bad request.
    expect(res.status).toBe(500);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    await expect(res.json()).resolves.toEqual({ error: 'internal error' });
  });
});

describe('engine crash opens the breaker', () => {
  // Regression (fixed 2026-12-20): a 500-mapped engine crash counts as a
  // breaker failure in the .finally hook; before the 500 mapping it arrived
  // as 400 and recorded success instead.
  let crashServer: ReturnType<typeof createGatewayServer>;
  let crashBase: string;

  beforeAll(async () => {
    crashServer = createGatewayServer({
      token: TOKEN,
      maxBodyBytes: 1024,
      accessLog: false,
      vault: { masterKey: new Uint8Array(32).fill(7) },
      tenantId: 'test-tenant',
      circuitBreaker: { failureThreshold: 1, cooldownMs: 60_000 },
      ner: { mode: 'fixture', detect: async () => { throw new Error('engine exploded'); } },
    });
    crashBase = await listen(crashServer);
  });

  afterAll(async () => {
    await close(crashServer);
  });

  it('counts the crash as a breaker failure and degrades the next request', async () => {
    const first = await post(crashBase, '/v1/analyze', { text: 'Alice from Berlin' });
    expect(first.status).toBe(500);

    const second = await post(crashBase, '/v1/analyze', { text: 'Alice from Berlin' });
    expect(second.status).toBe(503);
    await expect(second.json()).resolves.toEqual({ error: 'degraded' });
  });
});
