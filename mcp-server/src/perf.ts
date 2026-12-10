/**
 * Perf logging (GA1 evidence): one metadata-only line per tool call.
 *
 * stderr always; PG_MCP_LOG_FILE additionally appends locally (fail-open:
 * a broken log sink must never break the server). Records carry tool/ms/ok
 * and a warm flag only — never text, paths, or matched values.
 */
import { appendFileSync } from 'node:fs';

const PREFIX = '[pg-mcp] perf ';

export function logPerf(record: Record<string, unknown>): void {
  const line = PREFIX + JSON.stringify(record);
  try {
    process.stderr.write(line + '\n');
  } catch {
    /* stderr unavailable — nothing sensible to do */
  }
  const target = process.env.PG_MCP_LOG_FILE;
  if (!target) return;
  try {
    appendFileSync(target, line + '\n');
  } catch {
    // fail-open: logging must never break the server
  }
}
