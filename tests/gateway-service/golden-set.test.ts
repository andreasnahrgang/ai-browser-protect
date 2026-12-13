import type { AddressInfo } from 'node:net';

import { createGatewayServer } from '../../gateway-service/src/server';
import { detectPii } from '../../mcp-server/src/engine';
import type { DetectionOptions } from '../../src/shared/message-types';

const TOKEN = 'golden-token';
const REGEX_ONLY: DetectionOptions = { ner_enabled: false, ner_provider: 'off' };

interface GatewayFinding {
  entity_type: string;
  start: number;
  end: number;
  start_char: number;
  end_char: number;
  start_byte: number;
  end_byte: number;
}

// Golden set: DE/EN texts with multibyte characters in front of and inside spans.
const TEXTS = [
  'Kontakt: anna.mueller@example.de oder +49 30 1234567',
  'IBAN: DE89 3704 0044 0532 0130 00',
  'Karte 4111 1111 1111 1111, IP 192.168.0.1',
  'Geboren am 12.03.1985 in München',
  '😀 mail max@example.com – Grüße',
  'Keine sensiblen Daten hier.',
  'US SSN 123-45-6789',
  'Termin am 2026-12-10 um 14:00',
];

function tuple(spans: Array<{ entity_type: string; start: number; end: number }>): string[] {
  return spans.map((s) => `${s.entity_type}:${s.start}-${s.end}`).sort();
}

describe('gateway golden set (parity with the engine)', () => {
  let server: ReturnType<typeof createGatewayServer>;
  let base = '';

  beforeAll(async () => {
    server = createGatewayServer({ token: TOKEN, accessLog: false });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('returns the same byte spans as a direct engine call', async () => {
    for (const text of TEXTS) {
      const expected = await detectPii(text, REGEX_ONLY);
      const res = await fetch(`${base}/v1/analyze`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
        body: JSON.stringify({ text }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { findings: GatewayFinding[] };

      expect(tuple(body.findings.map((f) => ({ ...f, start: f.start_byte, end: f.end_byte })))).toEqual(
        tuple(expected)
      );

      const bytes = new TextEncoder().encode(text);
      const decoder = new TextDecoder();
      for (const finding of body.findings) {
        // All three offset systems must select exactly the same substring.
        const utf16 = text.slice(finding.start, finding.end);
        const codePoints = Array.from(text).slice(finding.start_char, finding.end_char).join('');
        const utf8 = decoder.decode(bytes.slice(finding.start_byte, finding.end_byte));
        expect({ utf16, codePoints, utf8 }).toEqual({ utf16, codePoints: utf16, utf8: utf16 });
        expect(finding).not.toHaveProperty('text');
      }
    }
  });
});
