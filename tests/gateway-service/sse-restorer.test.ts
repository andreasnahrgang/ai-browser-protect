import { SseRestoringTransformer } from '../../gateway-service/src/sse-restorer';

const event = (payload: unknown): string => `data: ${JSON.stringify(payload)}\n\n`;

describe('SseRestoringTransformer', () => {
  it('restores a placeholder split across SSE events', () => {
    const transformer = new SseRestoringTransformer(new Map([['[EMAIL_1]', 'max@example.com']]));

    const first = transformer.push(
      event({ choices: [{ delta: { content: 'Kontakt: [EMA' } }] })
    );
    const second = transformer.push(
      event({ choices: [{ delta: { content: 'IL_1] und Ende' } }] })
    );

    expect(first).toBe(event({ choices: [{ delta: { content: 'Kontakt: ' } }] }));
    expect(second).toBe(
      event({ choices: [{ delta: { content: 'max@example.com und Ende' } }] })
    );
  });

  it('keeps JSON escaping correct for restored values', () => {
    const transformer = new SseRestoringTransformer(
      new Map([['[PERSON_1]', 'O"Brien \\ Müller']])
    );

    const line = transformer.push(event({ choices: [{ delta: { content: '[PERSON_1]' } }] }));
    const payload = JSON.parse(line.slice('data: '.length)) as {
      choices: Array<{ delta: { content: string } }>;
    };

    expect(payload.choices[0].delta.content).toBe('O"Brien \\ Müller');
  });

  it('passes [DONE] and non-data lines through', () => {
    const transformer = new SseRestoringTransformer(new Map());

    const lines = transformer.push(': keep-alive\nevent: message\ndata: [DONE]\n');

    expect(lines).toContain(': keep-alive');
    expect(lines).toContain('event: message');
    expect(lines).toContain('data: [DONE]');
  });

  it('buffers an incomplete line across chunks', () => {
    const transformer = new SseRestoringTransformer(new Map([['[EMAIL_1]', 'max@example.com']]));

    expect(transformer.push('data: {"choices":[{"delta":{"content":"[EMAIL_1]')).toBe('');
    const rest = transformer.push('"}}]}\n');
    const payload = JSON.parse(rest.trim().slice('data: '.length)) as {
      choices: Array<{ delta: { content: string } }>;
    };

    expect(payload.choices[0].delta.content).toBe('max@example.com');
  });
});
