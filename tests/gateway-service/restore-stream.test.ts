import * as http from 'node:http';
import type { AddressInfo } from 'node:net';

import { createGatewayServer } from '../../gateway-service/src/server';

const TOKEN = 'test-token';
const MASTER_KEY = new Uint8Array(32).fill(7);

describe('POST /v1/restore/stream', () => {
  let server: http.Server;
  let base: string;

  beforeAll(async () => {
    server = createGatewayServer({
      token: TOKEN,
      vault: { masterKey: MASTER_KEY },
      tenantId: 'tenant-a',
      accessLog: false,
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    base = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function post(pathname: string, payload: unknown): Promise<Response> {
    return fetch(`${base}${pathname}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  function streamRestore(pathname: string, chunks: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const request = http.request(
        `${base}${pathname}`,
        { method: 'POST', headers: { authorization: `Bearer ${TOKEN}` } },
        (response) => {
          let data = '';
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => (data += chunk));
          response.on('end', () => resolve(data));
        }
      );
      request.on('error', reject);
      for (const chunk of chunks) request.write(chunk);
      request.end();
    });
  }

  it('restores placeholders split across request chunks', async () => {
    const response = await post('/v1/anonymize', { text: 'Kontakt: max@example.com' });
    const body = (await response.json()) as { text: string; mapping_id: string };
    expect(body.text).toBe('Kontakt: [EMAIL_1]');

    const restored = await streamRestore(`/v1/restore/stream?mapping_id=${body.mapping_id}`, [
      'Kontakt: [EMA',
      'IL_1]',
    ]);
    expect(restored).toBe('Kontakt: max@example.com');
  });

  it('restores placeholders inside SSE JSON deltas', async () => {
    const response = await post('/v1/anonymize', { text: 'Kontakt: max@example.com' });
    const body = (await response.json()) as { mapping_id: string };
    const events =
      'data: {"choices":[{"delta":{"content":"Kontakt: [EMA"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"IL_1]"}}]}\n\n' +
      'data: [DONE]\n\n';

    const restored = await streamRestore(`/v1/restore/sse?mapping_id=${body.mapping_id}`, [
      events,
    ]);

    const contents = restored
      .split('\n')
      .filter((line) => line.startsWith('data: ') && !line.includes('[DONE]'))
      .map(
        (line) =>
          JSON.parse(line.slice(6)) as { choices: Array<{ delta: { content: string } }> }
      )
      .map((event) => event.choices[0].delta.content)
      .join('');
    expect(contents).toBe('Kontakt: max@example.com');
  });

  it('rejects an unknown mapping id', async () => {
    const response = await post('/v1/restore/stream?mapping_id=missing', {});
    expect(response.status).toBe(404);
  });

  it('requires a mapping id', async () => {
    const response = await post('/v1/restore/stream', {});
    expect(response.status).toBe(400);
  });
});
