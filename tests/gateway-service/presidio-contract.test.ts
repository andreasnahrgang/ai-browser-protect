import { AddressInfo } from 'node:net';

import { createGatewayServer } from '../../gateway-service/src/server';

const TOKEN = 'contract-token';

let server: ReturnType<typeof createGatewayServer>;
let base: string;

beforeAll(async () => {
  server = createGatewayServer({ token: TOKEN, accessLog: false });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function post(route: string, body: unknown): Promise<Response> {
  return fetch(`${base}${route}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

type AnalyzerResult = { entity_type: string; start: number; end: number; score: number };
type AnonymizeItem = { start: number; end: number; entity_type: string; operator: string; text: string };

describe('Presidio contract', () => {
  it('returns analyzer results as code-point offsets with the documented shape', async () => {
    const text = '😀 Kontakt: max@example.com';
    const res = await post('/analyze', { text, language: 'de', entities: ['EMAIL_ADDRESS'] });
    expect(res.status).toBe(200);
    const results = (await res.json()) as AnalyzerResult[];
    expect(results).toHaveLength(1);
    expect(Object.keys(results[0]).sort()).toEqual(['end', 'entity_type', 'score', 'start']);
    expect(results[0].entity_type).toBe('EMAIL_ADDRESS');
    expect(Array.from(text).slice(results[0].start, results[0].end).join('')).toBe('max@example.com');
  });

  it('applies score_threshold, entities and allow_list', async () => {
    const text = 'max@example.com';
    await expect((await post('/analyze', { text, score_threshold: 0.99 })).json()).resolves.toEqual([]);
    await expect((await post('/analyze', { text, entities: ['PHONE_NUMBER'] })).json()).resolves.toEqual(
      []
    );
    await expect(
      (await post('/analyze', { text, allow_list: ['max@example.com'] })).json()
    ).resolves.toEqual([]);
  });

  it('accepts any language field without changing behaviour', async () => {
    const text = 'max@example.com';
    const de = (await (await post('/analyze', { text, language: 'de' })).json()) as AnalyzerResult[];
    const en = (await (await post('/analyze', { text, language: 'en' })).json()) as AnalyzerResult[];
    expect(de).toEqual(en);
    expect(de[0].entity_type).toBe('EMAIL_ADDRESS');
  });

  it('anonymizes with replace and returns code-point offsets', async () => {
    const text = '😀 max@example.com';
    const start = Array.from(text).indexOf('m');
    const res = await post('/anonymize', {
      text,
      analyzer_results: [{ entity_type: 'EMAIL_ADDRESS', start, end: start + 15, score: 0.9 }],
      anonymizers: { DEFAULT: { type: 'replace' } },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string; items: AnonymizeItem[] };
    expect(body.text).toBe('😀 <EMAIL_ADDRESS>');
    expect(body.items).toEqual([
      { start, end: start + 15, entity_type: 'EMAIL_ADDRESS', operator: 'replace', text: '<EMAIL_ADDRESS>' },
    ]);
  });

  it('masks with a per-entity masking_char and supports redact', async () => {
    const text = 'mail: max@example.com';
    const start = text.indexOf('max@example.com');
    const masked = await post('/anonymize', {
      text,
      analyzer_results: [{ entity_type: 'EMAIL_ADDRESS', start, end: start + 15, score: 0.9 }],
      anonymizers: { EMAIL_ADDRESS: { type: 'mask', masking_char: '#' } },
    });
    await expect(masked.json()).resolves.toMatchObject({ text: 'mail: ###############' });

    const redacted = await post('/anonymize', {
      text,
      analyzer_results: [{ entity_type: 'EMAIL_ADDRESS', start, end: start + 15, score: 0.9 }],
      anonymizers: { DEFAULT: { type: 'redact' } },
    });
    await expect(redacted.json()).resolves.toMatchObject({ text: 'mail: ' });
  });

  it('skips overlapping and out-of-range analyzer results', async () => {
    const text = 'abcdef';
    const res = await post('/anonymize', {
      text,
      analyzer_results: [
        { entity_type: 'A', start: 0, end: 4, score: 0.5 },
        { entity_type: 'B', start: 2, end: 5, score: 0.5 },
        { entity_type: 'C', start: 4, end: 99, score: 0.5 },
      ],
      anonymizers: { DEFAULT: { type: 'replace' } },
    });
    const body = (await res.json()) as { text: string; items: AnonymizeItem[] };
    expect(body.text).toBe('ab<B>f');
    expect(body.items.map((item) => item.entity_type)).toEqual(['B']);
  });
});
