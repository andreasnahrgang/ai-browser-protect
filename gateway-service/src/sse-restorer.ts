/**
 * Restores placeholders inside OpenAI-style SSE deltas (H3).
 *
 * Each JSON delta is parsed, every string field is fed through one
 * PlaceholderStreamRestorer per JSON path, and the delta is re-serialized.
 * Per-path restorers reassemble a placeholder that is split across events,
 * and JSON.stringify keeps the restored value correctly escaped inside the
 * JSON string.
 */
import { PlaceholderStreamRestorer } from './stream-restorer';

const DATA_PREFIX = 'data:';

export class SseRestoringTransformer {
  private buffer = '';
  private readonly restorers = new Map<string, PlaceholderStreamRestorer>();

  constructor(private readonly mapping: ReadonlyMap<string, string>) {}

  /** Consumes a chunk and returns every completed, restored line. */
  push(chunk: string): string {
    this.buffer += chunk;
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() ?? '';
    if (lines.length === 0) return '';
    return `${lines.map((line) => this.transformLine(line)).join('\n')}\n`;
  }

  /** Restores the final line, if the stream ended without a newline. */
  flush(): string {
    const remaining = this.buffer;
    this.buffer = '';
    return remaining ? this.transformLine(remaining) : '';
  }

  private transformLine(line: string): string {
    if (!line.startsWith(DATA_PREFIX)) return line;
    const payload = line.slice(DATA_PREFIX.length).trim();
    if (payload === '[DONE]') {
      // A leftover tail here is an incomplete placeholder from a truncated
      // upstream stream; complete placeholders are restored immediately.
      for (const restorer of this.restorers.values()) restorer.flush();
      return line;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return line;
    }
    return `${DATA_PREFIX} ${JSON.stringify(this.walk(parsed, '$'))}`;
  }

  private walk(value: unknown, path: string): unknown {
    if (typeof value === 'string') return this.restorer(path).push(value);
    if (Array.isArray(value)) {
      return value.map((entry, index) => this.walk(entry, `${path}[${index}]`));
    }
    if (value && typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value)) {
        out[key] = this.walk(entry, `${path}.${key}`);
      }
      return out;
    }
    return value;
  }

  private restorer(path: string): PlaceholderStreamRestorer {
    let restorer = this.restorers.get(path);
    if (!restorer) {
      restorer = new PlaceholderStreamRestorer(this.mapping);
      this.restorers.set(path, restorer);
    }
    return restorer;
  }
}
