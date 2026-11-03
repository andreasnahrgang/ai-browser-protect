/**
 * Privacy Guardrail — tagged console logging
 *
 * A module declares its component tag once and every log call inherits it.
 * Keeping the tag out of the format strings means diagnostics render with one
 * consistent prefix, and a future level filter has a single choke point
 * instead of forty hand-written `[PG:...]` strings.
 */

export interface TaggedLogger {
  debug(...args: unknown[]): void;
  log(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

export function createLogger(tag: string): TaggedLogger {
  const prefix = `[${tag}]`;
  const tagged = (args: unknown[]): unknown[] =>
    typeof args[0] === 'string' ? [`${prefix} ${args[0]}`, ...args.slice(1)] : [prefix, ...args];
  return {
    debug: (...args) => console.debug(...tagged(args)),
    log: (...args) => console.log(...tagged(args)),
    warn: (...args) => console.warn(...tagged(args)),
    error: (...args) => console.error(...tagged(args)),
  };
}

/**
 * A logger whose `debug` level honours a caller-owned flag.
 *
 * The offscreen document learns its debug setting from an asynchronous
 * settings read and updates it at runtime, so the gate is injected rather than
 * baked into `createLogger` (which would couple every context to that flag).
 * `log`, `warn` and `error` stay unconditional; only the verbose breadcrumbs
 * are gated, and the tag is still declared once.
 */
export function createDebugLogger(tag: string, isDebugEnabled: () => boolean): TaggedLogger {
  const logger = createLogger(tag);
  return {
    ...logger,
    debug: (...args) => {
      if (isDebugEnabled()) logger.debug(...args);
    },
  };
}

/**
 * Chain intentionally un-awaited work onto a rejection handler.
 *
 * Event listeners and background refreshes cannot report their failures to a
 * caller, and MV3 ignores the promise a listener returns, so a bare `void
 * promise` turns a bug into an unhandled rejection with no context. This logs
 * under the caller's tag and still returns an awaitable promise for tests.
 */
export function fireAndForget(
  work: Promise<unknown>,
  label: string,
  logger: TaggedLogger,
): Promise<void> {
  return work.then(
    () => undefined,
    (err) => {
      logger.error(`${label} failed:`, err);
    },
  );
}
