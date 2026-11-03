/**
 * Sequential reader for the `--flag value` pairing shared by the benchmark
 * CLIs. `value()` consumes the token after the flag the caller just read and
 * rejects a missing value or another flag in that position.
 */
export class ArgCursor {
  private index = 0;
  private current = '';

  constructor(private readonly argv: readonly string[]) {}

  get done(): boolean {
    return this.index >= this.argv.length;
  }

  next(): string {
    this.current = this.argv[this.index] ?? '';
    this.index += 1;
    return this.current;
  }

  value(): string {
    const value = this.argv[this.index];
    if (!value || value.startsWith('--')) {
      throw new Error(`${this.current} requires a value.`);
    }
    this.index += 1;
    return value;
  }
}
