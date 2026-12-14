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
  MAX_FILE_BYTES,
  MAX_TEXT_BYTES,
  policyCheckHandler,
  redactHandler,
  sanitizeErrorMessage,
  scanFilesHandler,
  scanTextHandler,
  timed,
} from '../../mcp-server/src/server';
import { updateCompanyRules } from '../../mcp-server/src/engine';
import type { WasmCompanyRule } from '../../src/shared/message-types';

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

  test('same input yields the same response and a stable order', async () => {
    const first = await scanTextHandler({ text: SAMPLE });
    const second = await scanTextHandler({ text: SAMPLE });
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));

    const body = first.structuredContent as Record<string, any>;
    const starts = (body.findings as Array<{ start: number }>).map((finding) => finding.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    const types = Object.keys(body.by_type);
    expect(types).toEqual([...types].sort());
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

  test('redact returns only the redacted text and counts — no offsets, no values', async () => {
    const response = await redactHandler({ text: SAMPLE });
    const body = response.structuredContent as Record<string, any>;
    expect(body.ok).toBe(true);
    expect(body.tool).toBe('redact');
    // Metadata beyond per-type counts (offsets, findings) must not be returned.
    expect(body.findings).toBeUndefined();
    expect(body.text).not.toContain('start');
    expect(body.by_type.EMAIL).toBeGreaterThanOrEqual(1);
    expect(body.replaced).toBe(
      Object.values(body.by_type as Record<string, number>).reduce((sum, n) => sum + n, 0)
    );
    const serialized = JSON.stringify(response);
    for (const secret of SECRETS) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).not.toContain(SAMPLE);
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

const PROJECT_RULE: WasmCompanyRule = {
  id: 'policy-project-code',
  pattern: 'PRJ-[0-9]{4}',
  entity_type: 'PROJECT_CODE',
  replacement: '[PROJECT_CODE]',
  priority: 150,
  source: 'company-secret',
  severity: 'high',
};

describeWasm('policy_check (company policy metadata only)', () => {
  afterEach(async () => {
    // The engine keeps rules per process; clear them so later tests start clean.
    await updateCompanyRules([]);
  });

  test('reports rule ids, types, counts and severity without values', async () => {
    const text = 'Projekt PRJ-4711 für max.mustermann@example.com.';
    const response = await policyCheckHandler({ text, companyRules: [PROJECT_RULE] });
    const body = response.structuredContent as Record<string, any>;
    expect(body.ok).toBe(true);
    expect(body.tool).toBe('policy_check');
    expect(body.count).toBeGreaterThanOrEqual(2);
    expect(body.by_type.PROJECT_CODE).toBe(1);
    expect(body.rule_ids).toEqual(['policy-project-code']);
    expect(body.max_severity).toBe('high');
    expect(body.policy.decision).toBe('review');
    expect(body.findings).toBeUndefined();
    const serialized = JSON.stringify(response);
    expect(serialized).not.toContain('PRJ-4711');
    expect(serialized).not.toContain('max.mustermann@example.com');
  });

  test('mode-only query keeps the same metadata shape', async () => {
    const response = await policyCheckHandler({ enforcementMode: 'warn' });
    const body = response.structuredContent as Record<string, any>;
    expect(body.policy).toEqual({ enforcementMode: 'warn', decision: null });
    expect(body.rule_ids).toEqual([]);
    expect(body.by_type).toEqual({});
  });

  test('rule ids are sorted regardless of the order rules arrive in', async () => {
    const alpha: WasmCompanyRule = { ...PROJECT_RULE, id: 'policy-alpha', pattern: 'ALPHA-[0-9]{2}' };
    const zeta: WasmCompanyRule = { ...PROJECT_RULE, id: 'policy-zeta', pattern: 'ZETA-[0-9]{2}' };
    const response = await policyCheckHandler({
      text: 'ALPHA-11 und ZETA-22',
      companyRules: [zeta, alpha],
    });
    const body = response.structuredContent as Record<string, any>;
    expect(body.rule_ids).toEqual(['policy-alpha', 'policy-zeta']);
  });
});

describeWasm('tool error responses and input limits', () => {
  test('oversized text fails as an MCP error, not a crash', async () => {
    const oversized = 'A'.repeat(MAX_TEXT_BYTES + 1);
    for (const handler of [scanTextHandler, redactHandler, policyCheckHandler]) {
      const response = await handler({ text: oversized });
      expect(response.isError).toBe(true);
      const body = response.structuredContent as Record<string, any>;
      expect(body.ok).toBe(false);
      expect(body.error).toMatch(/text too large/);
      expect(JSON.stringify(response)).not.toContain('AAAA');
    }
  });

  test('a rejected company rule surfaces as an error response', async () => {
    const response = await scanTextHandler({
      text: 'harmlos',
      companyRules: [{ ...PROJECT_RULE, pattern: '(' }],
    });
    expect(response.isError).toBe(true);
    const body = response.structuredContent as Record<string, any>;
    expect(body.ok).toBe(false);
    expect(String(body.error)).toMatch(/rejected/i);
  });

  test('error text carries no internal absolute paths', () => {
    const message = sanitizeErrorMessage(
      new Error('WASM engine not found (looked in /Users/alice/repo/crate/pkg-node).').message
    );
    expect(message).toContain('<path>');
    expect(message).not.toContain('/Users/alice');
  });

  test('text and file scanning share one byte boundary', async () => {
    // Text at the bound is scanned; files at the bound are read whole.
    const atLimit = await scanTextHandler({ text: 'A'.repeat(MAX_TEXT_BYTES) });
    expect((atLimit.structuredContent as Record<string, any>).ok).toBe(true);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-mcp-limit-'));
    try {
      const exact = path.join(dir, 'exact.txt');
      fs.writeFileSync(exact, Buffer.alloc(MAX_FILE_BYTES, 0x41));
      const over = path.join(dir, 'over.txt');
      fs.writeFileSync(over, Buffer.alloc(MAX_FILE_BYTES + 1, 0x41));

      const body = (await scanFilesHandler({ paths: [exact, over] }))
        .structuredContent as Record<string, any>;
      const files = body.files as Record<string, any>[];
      expect(files[0]).toMatchObject({ ok: true, truncated: false, scanned_bytes: MAX_FILE_BYTES });
      expect(files[1]).toMatchObject({ ok: true, truncated: true, scanned_bytes: MAX_FILE_BYTES });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('perf log lines carry no text and no matched values', async () => {
    const written: string[] = [];
    const spy = jest
      .spyOn(process.stderr, 'write')
      .mockImplementation(((chunk: unknown) => {
        written.push(String(chunk));
        return true;
      }) as typeof process.stderr.write);
    try {
      await timed('scan_text', () => scanTextHandler({ text: SAMPLE }));
    } finally {
      spy.mockRestore();
    }
    const log = written.join('');
    expect(log).toContain('[pg-mcp] perf');
    for (const secret of SECRETS) {
      expect(log).not.toContain(secret);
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
