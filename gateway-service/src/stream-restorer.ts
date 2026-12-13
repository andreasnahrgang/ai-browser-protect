/**
 * Restores placeholders in a streamed response.
 *
 * A placeholder such as `[EMAIL_1]` can be split across chunks, so the tail of
 * the buffer is held back while it still looks like the beginning of one. The
 * rest is restored immediately to keep time-to-first-token low.
 */
const PLACEHOLDER = /\[[A-Z0-9_]+\]/g;
/** A trailing fragment that may still grow into a placeholder. */
const PARTIAL_TAIL = /\[[A-Z0-9_]*$/;

export class PlaceholderStreamRestorer {
  private buffer = '';

  constructor(private readonly mapping: ReadonlyMap<string, string>) {}

  private restore(text: string): string {
    return text.replace(PLACEHOLDER, (placeholder) => this.mapping.get(placeholder) ?? placeholder);
  }

  /** Feed one chunk, get back the stable prefix with placeholders restored. */
  push(chunk: string): string {
    this.buffer += chunk;
    const partial = this.buffer.match(PARTIAL_TAIL);
    if (!partial || partial.index === undefined) {
      const stable = this.buffer;
      this.buffer = '';
      return this.restore(stable);
    }
    const stable = this.buffer.slice(0, partial.index);
    this.buffer = this.buffer.slice(partial.index);
    return this.restore(stable);
  }

  /** Emit whatever is still buffered, restoring complete placeholders. */
  flush(): string {
    const rest = this.restore(this.buffer);
    this.buffer = '';
    return rest;
  }
}
