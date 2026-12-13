import { scanMcpHookInput } from '../../gateway-service/src/mcp-hooks';
import { detectWithOptionalNer } from '../../mcp-server/src/detector';

describe('MCP hook surface', () => {
  const detect = (text: string) =>
    detectWithOptionalNer(text, { ner_enabled: false, ner_provider: 'off' });

  test('scans nested tool arguments and returns metadata with JSON paths', async () => {
    const result = await scanMcpHookInput(
      {
        phase: 'request',
        tool: 'send_email',
        payload: { to: 'max@example.com', note: 'IBAN DE89 3704 0044 0532 0130 00' },
      },
      { detect }
    );

    expect(result.decision).toBe('block');
    expect(result.findings.find((finding) => finding.entity_type === 'EMAIL')).toMatchObject({
      path: '$.to',
    });
    expect(
      result.findings.some((finding) => finding.path === '$.note' && finding.entity_type === 'IBAN')
    ).toBe(true);

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('max@example.com');
    expect(serialized).not.toContain('DE89');
  });

  test('allows clean payloads', async () => {
    const result = await scanMcpHookInput(
      { phase: 'response', payload: { text: 'Alles erledigt.' } },
      { detect }
    );
    expect(result).toEqual({
      decision: 'allow',
      findings: [],
      scanned_strings: 1,
      truncated: false,
    });
  });

  test('bounds the walk and reports truncation', async () => {
    const payload = { items: Array.from({ length: 30 }, (_, index) => `value ${index}`) };
    const result = await scanMcpHookInput({ phase: 'request', payload }, { detect });
    expect(result.truncated).toBe(true);
    expect(result.scanned_strings).toBe(20);
  });

  test('rejects an invalid phase', async () => {
    await expect(
      scanMcpHookInput({ phase: 'nope' as never, payload: {} }, { detect })
    ).rejects.toThrow(/phase/);
  });
});
