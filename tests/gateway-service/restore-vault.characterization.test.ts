import * as http from 'node:http';
import type { AddressInfo } from 'node:net';

import { createGatewayServer } from '../../gateway-service/src/server';

const TOKEN = 'test-token';
const MASTER_KEY = new Uint8Array(32).fill(7);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function start(options: Parameters<typeof createGatewayServer>[0]): Promise<{
  server: http.Server;
  base: string;
}> {
  const server = createGatewayServer(options);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

function stop(server: http.Server): Promise<void> {
  return new Promise<void>((resolve) => server.close(() => resolve()));
}

describe('gateway restore / vault / analyze characterization (vault configured)', () => {
  let server: http.Server;
  let base: string;

  beforeAll(async () => {
    ({ server, base } = await start({
      token: TOKEN,
      maxBodyBytes: 1024,
      accessLog: false,
      vault: { masterKey: MASTER_KEY },
      ner: 'fixture',
      tenantId: 'tenant-a',
    }));
  });

  afterAll(async () => {
    await stop(server);
  });

  async function post(pathname: string, payload: unknown = {}): Promise<Response> {
    return fetch(`${base}${pathname}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  async function mappingIdFor(text: string): Promise<string> {
    const response = await post('/v1/anonymize', { text });
    const body = (await response.json()) as { mapping_id: string };
    return body.mapping_id;
  }

  it('rejects POST /v1/restore/sse without mapping_id with 400', async () => {
    const response = await post('/v1/restore/sse', {});
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'mapping_id is required' });
  });

  it('rejects POST /v1/restore/sse with an unknown mapping with 404', async () => {
    const response = await post('/v1/restore/sse?mapping_id=missing', {});
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'mapping not found or expired' });
  });

  it('rejects POST /v1/restore without mapping_id in the body with 400', async () => {
    const response = await post('/v1/restore', { text: 'Kontakt: [EMAIL_1]' });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'mapping_id is required' });
  });

  it('rejects POST /v1/restore with an unknown body mapping with 404', async () => {
    const response = await post('/v1/restore', {
      text: 'Kontakt: [EMAIL_1]',
      mapping_id: 'missing',
    });
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'mapping not found or expired' });
  });

  it('filters /v1/analyze findings by the entities allowlist and drops unmatched types', async () => {
    const text = 'Kontakt: max@example.com';
    const all = await post('/v1/analyze', { text });
    expect(all.status).toBe(200);
    const allBody = (await all.json()) as {
      findings: Array<Record<string, unknown>>;
      count: number;
    };
    expect(Object.keys(allBody).sort()).toEqual(['count', 'findings']);
    expect(allBody.count).toBe(1);
    expect(Object.keys(allBody.findings[0]).sort()).toEqual([
      'end',
      'end_byte',
      'end_char',
      'entity_type',
      'score',
      'source',
      'start',
      'start_byte',
      'start_char',
    ]);
    expect(allBody.findings[0]).toMatchObject({
      entity_type: 'EMAIL',
      start: 9,
      end: 24,
      start_char: 9,
      end_char: 24,
      start_byte: 9,
      end_byte: 24,
    });

    const allowed = await post('/v1/analyze', { text, entities: ['EMAIL'] });
    const allowedBody = (await allowed.json()) as {
      findings: Array<{ entity_type: string }>;
      count: number;
    };
    expect(allowedBody.count).toBe(1);
    expect(allowedBody.findings.map((f) => f.entity_type)).toEqual(['EMAIL']);

    const unmatched = await post('/v1/analyze', { text, entities: ['EMAIL_ADDRESS'] });
    await expect(unmatched.json()).resolves.toEqual({ findings: [], count: 0 });
  });

  it('POST /v1/anonymize stores a vault mapping and returns mapping_id when PII was replaced', async () => {
    const response = await post('/v1/anonymize', { text: 'Kontakt: max@example.com' });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['by_type', 'mapping_id', 'replaced', 'text']);
    expect(body.text).toBe('Kontakt: [EMAIL_1]');
    expect(body.replaced).toBe(1);
    expect(body.by_type).toEqual({ EMAIL: 1 });
    expect(body.mapping_id).toEqual(expect.stringMatching(UUID));
  });

  it('POST /v1/anonymize omits mapping_id when no PII was replaced', async () => {
    const response = await post('/v1/anonymize', { text: 'nur text' });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['by_type', 'replaced', 'text']);
    expect(body).toEqual({ text: 'nur text', replaced: 0, by_type: {} });
    expect(body).not.toHaveProperty('mapping_id');
  });

  // BUG(pinned): E5 — /v1/restore/stream and /v1/restore/sse never pass maxBodyBytes
  // to a body reader, so oversized chunked uploads are accepted (documented, not fixed).
  it('pins that /v1/restore/stream ignores maxBodyBytes while /v1/restore enforces it', async () => {
    const mappingId = await mappingIdFor('max@example.com');
    const oversized = `[EMAIL_1]${'x'.repeat(2048)}`;
    const streamed = await new Promise<{ status: number; data: string }>((resolve, reject) => {
      const request = http.request(
        `${base}/v1/restore/stream?mapping_id=${mappingId}`,
        { method: 'POST', headers: { authorization: `Bearer ${TOKEN}` } },
        (response) => {
          let data = '';
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => (data += chunk));
          response.on('end', () => resolve({ status: response.statusCode ?? 0, data }));
        }
      );
      request.on('error', reject);
      request.end(oversized);
    });
    expect(streamed.status).toBe(200);
    expect(streamed.data).toBe(`max@example.com${'x'.repeat(2048)}`);

    const jsonRestore = await post('/v1/restore', {
      text: oversized,
      mapping_id: mappingId,
    });
    expect(jsonRestore.status).toBe(413);
    await expect(jsonRestore.json()).resolves.toEqual({ error: 'payload too large' });
  });

  function abortedUpload(pathname: string): Promise<{
    status: number | null;
    ended: boolean;
  }> {
    return new Promise((resolve) => {
      let settled = false;
      let status: number | null = null;
      let ended = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve({ status, ended });
      };
      const request = http.request(`${base}${pathname}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${TOKEN}`, 'transfer-encoding': 'chunked' },
      });
      request.on('response', (response) => {
        status = response.statusCode ?? null;
        response.setEncoding('utf8');
        response.on('data', () => undefined);
        response.on('end', () => {
          ended = true;
          finish();
        });
        response.on('aborted', finish);
        response.on('error', finish);
        response.on('close', finish);
      });
      request.on('error', finish);
      request.on('close', finish);
      request.write('Kontakt: [EMA');
      request.destroy();
    });
  }

  it('destroys the response without completing it when a /v1/restore/stream upload aborts', async () => {
    const mappingId = await mappingIdFor('max@example.com');
    const outcome = await abortedUpload(`/v1/restore/stream?mapping_id=${mappingId}`);
    expect(outcome.ended).toBe(false);
    expect(outcome.status === null || outcome.status === 200).toBe(true);
    const health = await fetch(`${base}/v1/health`);
    expect(health.status).toBe(200);
  });

  it('destroys the response without completing it when a /v1/restore/sse upload aborts', async () => {
    const mappingId = await mappingIdFor('max@example.com');
    const outcome = await abortedUpload(`/v1/restore/sse?mapping_id=${mappingId}`);
    expect(outcome.ended).toBe(false);
    expect(outcome.status === null || outcome.status === 200).toBe(true);
    const health = await fetch(`${base}/v1/health`);
    expect(health.status).toBe(200);
  });
});

describe('gateway restore / vault characterization (no vault configured)', () => {
  let server: http.Server;
  let base: string;
  let savedVaultKey: string | undefined;

  beforeAll(async () => {
    savedVaultKey = process.env.PG_GATEWAY_VAULT_KEY;
    delete process.env.PG_GATEWAY_VAULT_KEY;
    ({ server, base } = await start({
      token: TOKEN,
      accessLog: false,
      ner: 'fixture',
      // vault option deliberately omitted: resolveVault returns null
    }));
  });

  afterAll(async () => {
    await stop(server);
    if (savedVaultKey === undefined) delete process.env.PG_GATEWAY_VAULT_KEY;
    else process.env.PG_GATEWAY_VAULT_KEY = savedVaultKey;
  });

  async function post(pathname: string, payload: unknown = {}): Promise<Response> {
    return fetch(`${base}${pathname}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  it('returns 503 from POST /v1/restore/stream without a vault', async () => {
    const response = await post('/v1/restore/stream?mapping_id=any', {});
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: 'vault is not configured' });
  });

  it('returns 503 from POST /v1/restore/sse without a vault', async () => {
    const response = await post('/v1/restore/sse?mapping_id=any', {});
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: 'vault is not configured' });
  });

  it('returns 503 from POST /v1/restore without a vault', async () => {
    const response = await post('/v1/restore', { text: 'x', mapping_id: 'any' });
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: 'vault is not configured' });
  });
});
