/**
 * Tool-level tests for the MCP server. The scan/redact/policy tests assert
 * the GA1 core guarantee: matched values never appear in any response field.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

import {
  policyCheckHandler,
  redactHandler,
  scanFilesHandler,
  scanTextHandler,
} from '../../mcp-server/src/server';

const WASM_BINARY = path.resolve(__dirname, '../../crate/pkg/privacy_guardrail_wasm_bg.wasm');
const SERVER_JS = path.resolve(__dirname, '../../dist-mcp/mcp-server/src/server.js');
const describeWasm = fs.existsSync(WASM_BINARY) ? describe : describe.skip;

const SECRETS = [
  'max.mustermann@example.com',
  'DE89 3704 0044 0532 0130 00',
  '+49 30 901820',
];
const SAMPLE =
  'Kunde Max (max.mustermann@example.com, Tel +49 30 901820) zahlt auf DE89 3704 0044 0532 0130 00.';

describeWasm('scan_text / redact / policy_check (metadata-only)', () => {
  test('scan_text returns findings without any original value', async () => {
    const response = await scanTextHandler({ text: SAMPLE });
    const serialized = JSON.stringify(response);
    for (const secret of SECRETS) {
      expect(serialized).not.toContain(secret);
    }
    const body = response.structuredContent as Record<string, any>;
    expect(body.ok).toBe(true);
    expect(body.count).toBeGreaterThanOrEqual(2);
    expect(body.by_type.EMAIL).toBeGreaterThanOrEqual(1);
    expect(body.reasons.length).toBeGreaterThan(0);
  });

  test('redact replaces identical values with the same placeholder', async () => {
    const text =
      'Schreib an max.mustermann@example.com oder an max.mustermann@example.com zurück.';
    const response = await redactHandler({ text });
    const body = response.structuredContent as Record<string, any>;
    expect(body.replaced).toBe(2);
    expect((String(body.text).match(/\[EMAIL_1\]/g) ?? []).length).toBe(2);
    expect(JSON.stringify(response)).not.toContain('max.mustermann@example.com');
  });

  test('policy_check maps modes to decisions without leaking values', async () => {
    const blocked = await policyCheckHandler({ text: SAMPLE, enforcementMode: 'block' });
    expect((blocked.structuredContent as any).policy.decision).toBe('block');
    const warned = await policyCheckHandler({ text: SAMPLE, enforcementMode: 'warn' });
    expect((warned.structuredContent as any).policy.decision).toBe('confirm');
    const advised = await policyCheckHandler({ text: SAMPLE });
    expect((advised.structuredContent as any).policy.decision).toBe('review');
    const clean = await policyCheckHandler({ text: 'Danke für die Zusammenfassung.' });
    expect((clean.structuredContent as any).policy.decision).toBe('allow');
    const modeOnly = await policyCheckHandler({});
    expect((modeOnly.structuredContent as any).policy.decision).toBeNull();
    for (const secret of SECRETS) {
      expect(JSON.stringify([blocked, warned, advised, clean, modeOnly])).not.toContain(secret);
    }
  });
});

describeWasm('scan_files', () => {
  test('reports per-file metadata, size limits and read errors', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-mcp-'));
    try {
      const goodFile = path.join(dir, 'note.txt');
      fs.writeFileSync(goodFile, 'Kontakt: max.mustermann@example.com');
      const bigFile = path.join(dir, 'big.txt');
      fs.writeFileSync(bigFile, Buffer.alloc(1048576 + 2048, 0x41)); // 'A' * 1 MiB + 2k
      const missing = path.join(dir, 'missing.txt');

      const response = await scanFilesHandler({ paths: [goodFile, missing, bigFile] });
      const body = response.structuredContent as any;
      const files = body.files as Record<string, any>[];

      expect(files[0].ok).toBe(true);
      expect(files[0].count).toBeGreaterThanOrEqual(1);
      expect(files[0].by_type.EMAIL).toBeGreaterThanOrEqual(1);

      expect(files[1].ok).toBe(false);
      expect(files[1].error).toBe('not readable');

      expect(files[2].ok).toBe(true);
      expect(files[2].truncated).toBe(true);
      expect(files[2].scanned_bytes).toBe(1048576);

      expect(JSON.stringify(response)).not.toContain('max.mustermann@example.com');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

const describeServer =
  fs.existsSync(SERVER_JS) && fs.existsSync(WASM_BINARY) ? describe : describe.skip;
describeServer('stdio protocol smoke (built server over MCP client)', () => {
  test('lists the four tools and answers scan_text over stdio', async () => {
    const client = new Client({ name: 'pg-mcp-test', version: '0.0.1' });
    const transport = new StdioClientTransport({ command: 'node', args: [SERVER_JS] });
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        'policy_check',
        'redact',
        'scan_files',
        'scan_text',
      ]);
      const result = await client.callTool({
        name: 'scan_text',
        arguments: { text: SAMPLE },
      });
      const serialized = JSON.stringify(result);
      for (const secret of SECRETS) {
        expect(serialized).not.toContain(secret);
      }
      expect((result as any).structuredContent.ok).toBe(true);
    } finally {
      await client.close();
    }
  });
});
