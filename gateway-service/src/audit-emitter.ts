/**
 * Metadata-only audit emitter for the gateway (H6).
 *
 * The event type has no free-text field, so content logging is off by
 * construction: request text, findings values and mapping values cannot be
 * represented. Events go to an optional JSONL sink (file mode 0600) and are
 * dropped when no sink is configured.
 */
import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

export interface GatewayAuditEvent {
  version: 1;
  timestamp: string;
  event: 'request';
  route: string;
  status: number;
  durationMs: number;
  /** Correlates audit lines with plugin verdicts (x-pg-request-id). */
  request_id?: string;
}

export type GatewayAuditEventInput = Omit<GatewayAuditEvent, 'version' | 'timestamp'>;

export interface GatewayAuditSink {
  write(event: GatewayAuditEvent): void;
}

export class GatewayAuditEmitter {
  constructor(private readonly sink: GatewayAuditSink | null = null) {}

  emit(event: GatewayAuditEventInput): void {
    if (!this.sink) return;
    this.sink.write({ version: 1, timestamp: new Date().toISOString(), ...event });
  }
}

export interface AuditFileSinkOptions {
  /** Rotate before a line would push the file past this size. */
  maxBytes?: number;
  /** Keep this many rotated generations (file.1 is the newest). */
  maxFiles?: number;
}

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_FILES = 5;

function rotateIfNeeded(
  filePath: string,
  incomingBytes: number,
  maxBytes: number,
  maxFiles: number
): void {
  let size: number;
  try {
    size = statSync(filePath).size;
  } catch {
    return;
  }
  if (size + incomingBytes <= maxBytes) return;
  rmSync(`${filePath}.${maxFiles}`, { force: true });
  for (let index = maxFiles - 1; index >= 1; index -= 1) {
    try {
      renameSync(`${filePath}.${index}`, `${filePath}.${index + 1}`);
    } catch {
      // Generation does not exist yet.
    }
  }
  try {
    renameSync(filePath, `${filePath}.1`);
  } catch {
    // Another writer rotated first; the next append creates a fresh file.
  }
}

export function createJsonlAuditFileSink(
  filePath: string,
  options: AuditFileSinkOptions = {}
): GatewayAuditSink {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxFiles = Math.max(1, options.maxFiles ?? DEFAULT_MAX_FILES);
  return {
    write(event: GatewayAuditEvent): void {
      mkdirSync(dirname(filePath), { recursive: true });
      const line = `${JSON.stringify(event)}\n`;
      rotateIfNeeded(filePath, Buffer.byteLength(line), maxBytes, maxFiles);
      appendFileSync(filePath, line, { mode: 0o600 });
    },
  };
}

export function createGatewayAuditEmitter(
  filePath?: string,
  options: AuditFileSinkOptions = {}
): GatewayAuditEmitter {
  return new GatewayAuditEmitter(
    filePath ? createJsonlAuditFileSink(filePath, options) : null
  );
}
