import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  GatewayAuditEmitter,
  createJsonlAuditFileSink,
  type GatewayAuditEvent,
} from '../../gateway-service/src/audit-emitter';

describe('gateway audit emitter', () => {
  test('emits versioned metadata-only events', () => {
    const events: GatewayAuditEvent[] = [];
    const emitter = new GatewayAuditEmitter({ write: (event) => events.push(event) });

    emitter.emit({ event: 'request', route: 'POST /v1/analyze', status: 200, durationMs: 12 });

    expect(events[0]).toMatchObject({
      version: 1,
      event: 'request',
      route: 'POST /v1/analyze',
      status: 200,
      durationMs: 12,
    });
    expect(events[0].timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(Object.keys(events[0]).sort()).toEqual([
      'durationMs',
      'event',
      'route',
      'status',
      'timestamp',
      'version',
    ]);
  });

  test('writes one JSON line per event with owner-only permissions', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pg-audit-'));
    try {
      const file = path.join(dir, 'nested', 'audit.jsonl');
      const emitter = new GatewayAuditEmitter(createJsonlAuditFileSink(file));
      emitter.emit({ event: 'request', route: 'GET /v1/health', status: 200, durationMs: 1 });
      emitter.emit({ event: 'request', route: 'POST /v1/restore', status: 404, durationMs: 2 });

      const lines = readFileSync(file, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as GatewayAuditEvent);
      expect(lines).toHaveLength(2);
      expect(lines[1]).toMatchObject({ route: 'POST /v1/restore', status: 404 });
      expect(statSync(file).mode & 0o777).toBe(0o600);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('drops events without a sink', () => {
    expect(() =>
      new GatewayAuditEmitter().emit({ event: 'request', route: 'x', status: 200, durationMs: 0 })
    ).not.toThrow();
  });

  test('rotates the audit file and keeps only the configured generations', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pg-audit-rotate-'));
    try {
      const file = path.join(dir, 'audit.jsonl');
      const emitter = new GatewayAuditEmitter(createJsonlAuditFileSink(file, {
        maxBytes: 200,
        maxFiles: 2,
      }));
      for (let index = 0; index < 10; index += 1) {
        emitter.emit({ event: 'request', route: 'GET /v1/health', status: 200, durationMs: index });
      }

      expect(existsSync(`${file}.1`)).toBe(true);
      expect(existsSync(`${file}.2`)).toBe(true);
      expect(existsSync(`${file}.3`)).toBe(false);
      expect(Buffer.byteLength(readFileSync(file, 'utf8'))).toBeLessThanOrEqual(200);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
