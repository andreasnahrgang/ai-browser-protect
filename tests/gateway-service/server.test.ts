import type { AddressInfo } from 'node:net';

import { createGatewayServer, startGateway } from '../../gateway-service/src/server';

const TOKEN = 'test-token';
let server: ReturnType<typeof createGatewayServer>;
let base: string;

beforeAll(async () => {
  server = createGatewayServer({
    token: TOKEN,
    maxBodyBytes: 1024,
    accessLog: false,
    vault: { masterKey: new Uint8Array(32).fill(1) },
    tenantId: 'test-tenant',
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const post = (path: string, body: unknown, token: string | null = TOKEN) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

describe('gateway detection service', () => {
  it('serves health without auth', async () => {
    const res = await fetch(`${base}/v1/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    await expect(res.json()).resolves.toMatchObject({ status: 'ok', variant: 'gateway' });
  });

  it('rejects POSTs without a token', async () => {
    const res = await post('/v1/analyze', { text: 'a@b.de' }, null);
    expect(res.status).toBe(401);
  });

  it('returns metadata-only findings with UTF-16 offsets', async () => {
    const text = 'Grüße 😀 an max@example.com';
    const res = await post('/v1/analyze', { text });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { findings: Array<Record<string, unknown>> };
    const email = body.findings.find((f) => f.entity_type === 'EMAIL');
    expect(email).toBeDefined();
    expect(text.slice(email!.start as number, email!.end as number)).toBe('max@example.com');
    expect(Array.from(text).slice(email!.start_char as number, email!.end_char as number).join('')).toBe(
      'max@example.com'
    );
    const bytes = new TextEncoder().encode(text);
    expect(
      new TextDecoder().decode(bytes.slice(email!.start_byte as number, email!.end_byte as number))
    ).toBe('max@example.com');
    expect(email).not.toHaveProperty('text');
  });

  it('speaks the Presidio analyze format', async () => {
    const text = 'mail: max@example.com';
    const res = await post('/analyze', { text, language: 'en', entities: ['EMAIL_ADDRESS'] });
    expect(res.status).toBe(200);
    const results = (await res.json()) as Array<{ entity_type: string; start: number; end: number }>;
    expect(results[0].entity_type).toBe('EMAIL_ADDRESS');
    expect(text.slice(results[0].start, results[0].end)).toBe('max@example.com');
  });

  it('returns Presidio code-point offsets, not UTF-16 units', async () => {
    const text = '😀 mail: max@example.com';
    const res = await post('/analyze', { text, language: 'en' });
    const results = (await res.json()) as Array<{ start: number; end: number }>;
    expect(Array.from(text).slice(results[0].start, results[0].end).join('')).toBe('max@example.com');
  });

  it('speaks the Presidio anonymize format', async () => {
    const res = await post('/anonymize', {
      text: 'mail: max@example.com',
      analyzer_results: [{ entity_type: 'EMAIL_ADDRESS', start: 6, end: 21, score: 0.9 }],
      anonymizers: { DEFAULT: { type: 'replace' } },
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ text: 'mail: <EMAIL_ADDRESS>' });
  });

  it('applies Presidio anonymize offsets as code points', async () => {
    const text = '😀 max@example.com';
    const start = Array.from(text).indexOf('m');
    const res = await post('/anonymize', {
      text,
      analyzer_results: [
        { entity_type: 'EMAIL_ADDRESS', start, end: start + 'max@example.com'.length },
      ],
      anonymizers: { DEFAULT: { type: 'replace' } },
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ text: '😀 <EMAIL_ADDRESS>' });
  });

  it('redacts with typed placeholders on /v1/anonymize', async () => {
    const res = await post('/v1/anonymize', { text: 'mail: max@example.com' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string; replaced: number; mapping_id: string };
    expect(body.text).toBe('mail: [EMAIL_1]');
    expect(body.replaced).toBe(1);
    expect(body.mapping_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it('restores redacted text through the mapping vault', async () => {
    const original = 'mail: max@example.com';
    const redacted = (await (await post('/v1/anonymize', { text: original })).json()) as {
      text: string;
      mapping_id: string;
    };
    expect(redacted.text).toBe('mail: [EMAIL_1]');

    const restored = await post('/v1/restore', {
      text: redacted.text,
      mapping_id: redacted.mapping_id,
    });
    await expect(restored.json()).resolves.toMatchObject({ text: original, restored: 1 });
  });

  it('redacts NER spans when a provider is configured', async () => {
    const withNer = createGatewayServer({ token: TOKEN, ner: 'fixture', accessLog: false });
    await new Promise<void>((resolve) => withNer.listen(0, '127.0.0.1', resolve));
    const { port } = withNer.address() as AddressInfo;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/v1/anonymize`, {
        method: 'POST',
        headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Anna Müller mail max@example.com' }),
      });
      const body = (await response.json()) as { text: string };
      expect(body.text).toContain('[PERSON_1]');
      expect(body.text).toContain('[EMAIL_1]');
    } finally {
      await new Promise<void>((resolve) => withNer.close(() => resolve()));
    }
  });

  it('honors allow_list in the Presidio analyze facade', async () => {
    const res = await post('/analyze', {
      text: 'mail: max@example.com',
      allow_list: ['max@example.com'],
    });
    const results = (await res.json()) as Array<{ entity_type: string }>;
    expect(results.some((r) => r.entity_type === 'EMAIL_ADDRESS')).toBe(false);
  });

  it('supports the Presidio redact operator and per-entity mask characters', async () => {
    const redacted = await post('/anonymize', {
      text: 'mail: max@example.com',
      analyzer_results: [{ entity_type: 'EMAIL_ADDRESS', start: 6, end: 21 }],
      anonymizers: { DEFAULT: { type: 'redact' } },
    });
    await expect(redacted.json()).resolves.toMatchObject({ text: 'mail: ' });

    const masked = await post('/anonymize', {
      text: 'mail: max@example.com',
      analyzer_results: [{ entity_type: 'EMAIL_ADDRESS', start: 6, end: 21 }],
      anonymizers: { EMAIL_ADDRESS: { type: 'mask', masking_char: '#' } },
    });
    await expect(masked.json()).resolves.toMatchObject({ text: `mail: ${'#'.repeat(15)}` });
  });

  it('rejects oversized bodies', async () => {
    const res = await post('/v1/analyze', { text: 'x'.repeat(2048) });
    expect(res.status).toBe(413);
  });

  it('merges NER spans when a provider is configured', async () => {
    const withNer = createGatewayServer({ token: TOKEN, ner: 'fixture', accessLog: false });
    await new Promise<void>((resolve) => withNer.listen(0, '127.0.0.1', resolve));
    const { port } = withNer.address() as AddressInfo;
    try {
      const ready = await fetch(`http://127.0.0.1:${port}/v1/ready`);
      await expect(ready.json()).resolves.toMatchObject({ ner: true });

      const res = await fetch(`http://127.0.0.1:${port}/v1/analyze`, {
        method: 'POST',
        headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Anna Müller schreibt an max@example.com' }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        findings: Array<{ entity_type: string; source: string; start: number; end: number }>;
      };
      const person = body.findings.find((f) => f.entity_type === 'PERSON');
      expect(person).toBeDefined();
      expect(person!.source).toBe('ner');
      expect(body.findings.map((f) => f.entity_type)).toEqual(
        expect.arrayContaining(['PERSON', 'EMAIL'])
      );
    } finally {
      await new Promise<void>((resolve) => withNer.close(() => resolve()));
    }
  });

  it('rate limits per client', async () => {
    const limited = createGatewayServer({
      token: TOKEN,
      rateLimit: { max: 2, windowMs: 60_000 },
      accessLog: false,
    });
    await new Promise<void>((resolve) => limited.listen(0, '127.0.0.1', resolve));
    const { port } = limited.address() as AddressInfo;
    const url = `http://127.0.0.1:${port}/v1/health`;
    try {
      const statuses = [(await fetch(url)).status, (await fetch(url)).status, (await fetch(url)).status];
      expect(statuses).toEqual([200, 200, 429]);
    } finally {
      await new Promise<void>((resolve) => limited.close(() => resolve()));
    }
  });

  it('warms up the engine before accepting traffic', async () => {
    const warmed = await startGateway({
      token: TOKEN,
      host: '127.0.0.1',
      port: 0,
      warmup: true,
      accessLog: false,
    });
    expect(warmed.listening).toBe(true);
    await new Promise<void>((resolve) => warmed.close(() => resolve()));
  });

  it('refuses to start without a token on a non-loopback host', async () => {
    const saved = process.env.PG_GATEWAY_TOKEN;
    delete process.env.PG_GATEWAY_TOKEN;
    try {
      await expect(startGateway({ host: '0.0.0.0', port: 0, warmup: false })).rejects.toThrow(
        /PG_GATEWAY_TOKEN/
      );
    } finally {
      if (saved !== undefined) process.env.PG_GATEWAY_TOKEN = saved;
    }
  });
});
