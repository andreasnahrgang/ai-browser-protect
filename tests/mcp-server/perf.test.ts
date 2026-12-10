/**
 * Perf logging tests: one metadata-only line per call (GA1 latency protocol).
 * The perf log carries the same guarantee as tool output — input values
 * never appear in it, on stderr or in PG_MCP_LOG_FILE.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { scanTextHandler, timed } from '../../mcp-server/src/server';

const WASM_BINARY = path.resolve(__dirname, '../../crate/pkg/privacy_guardrail_wasm_bg.wasm');
const describeWasm = fs.existsSync(WASM_BINARY) ? describe : describe.skip;

const SECRET = 'perf-secret@example.com';
const PREFIX = '[pg-mcp] perf ';

describeWasm('perf logging (metadata-only)', () => {
  let dir: string;
  let stderrSpy: jest.SpyInstance;
  let stderrText: () => string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-perf-'));
    stderrSpy = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    stderrText = () => stderrSpy.mock.calls.map((call) => String(call[0])).join('\n');
  });

  afterEach(() => {
    stderrSpy.mockRestore();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.PG_MCP_LOG_FILE;
  });

  test('first call logs engine_init; tool lines carry tool/ms/ok/warm, no values', async () => {
    const response = await timed('scan_text', () => scanTextHandler({ text: `Kontakt: ${SECRET}` }));
    expect((response.structuredContent as any).ok).toBe(true);
    const all = stderrText();
    const perfLines = all.split('\n').filter((line) => line.includes(PREFIX));
    // The first engine call in this file logs its one-time init.
    expect(perfLines.some((line) => line.includes('"event":"engine_init"'))).toBe(true);
    const toolLine = perfLines.find((line) => line.includes('"tool":"scan_text"'));
    expect(toolLine).toBeDefined();
    expect(toolLine).toContain('"ok":true');
    expect(toolLine).toContain('"warm":false');
    expect(all).not.toContain(SECRET);
  });

  test('calls after the first are marked warm', async () => {
    await timed('scan_text', () => scanTextHandler({ text: `Kontakt: ${SECRET}` }));
    const warmLine = stderrText()
      .split('\n')
      .find((line) => line.includes('"tool":"scan_text"'));
    expect(warmLine).toContain('"warm":true');
    expect(warmLine).not.toContain(SECRET);
  });

  test('PG_MCP_LOG_FILE appends the same metadata-only line', async () => {
    const logFile = path.join(dir, 'pg.log');
    process.env.PG_MCP_LOG_FILE = logFile;
    const response = await timed('scan_text', () => scanTextHandler({ text: `Kontakt: ${SECRET}` }));
    expect((response.structuredContent as any).ok).toBe(true);
    const content = fs.readFileSync(logFile, 'utf8');
    expect(content).toContain('"tool":"scan_text"');
    expect(content).not.toContain(SECRET);
  });

  test('broken log sink is fail-open', async () => {
    process.env.PG_MCP_LOG_FILE = path.join(dir, 'missing-dir', 'pg.log');
    const response = await timed('scan_text', () => scanTextHandler({ text: `Kontakt: ${SECRET}` }));
    expect((response.structuredContent as any).ok).toBe(true);
  });
});
