/**
 * Privacy Guardrail — canceled-detection tombstones
 *
 * Both the service worker and the offscreen document need to remember
 * recently canceled detection request IDs so an in-flight pipeline can be
 * told "this one is already canceled" when its result arrives late. The
 * registrations are deliberately self-expiring: a late DETECT_PII for an ID
 * that was canceled long ago must be served normally, or one reuse of a
 * request-ID format would make every future detection silently no-op.
 *
 * Restart semantics (documented best-effort behavior, unchanged from the
 * status quo): tombstones live in module-scoped memory, so a service-worker
 * restart or an offscreen document recreation forgets pending tombstones.
 * That is acceptable by design — the worst case is a canceled detection
 * completing normally, which Chrome's listener teardown usually prevents
 * anyway — and a durable tombstone store would leak request IDs into
 * storage for no correctness win on the extension's own boundary.
 *
 * Bounded lifetime (5 minutes): tombstones self-expire exactly as they did
 * in both call sites before this shared module existed; the TTL lives here so
 * the expiry is read from the module whose state it bounds.
 */

/** How long a canceled detection is remembered so a late result stays canceled. */
export const DETECTION_TOMBSTONE_TTL_MS = 5 * 60 * 1000;

export interface CanceledDetectionTombstones {
  /** Register a tombstone that expires after the shared TTL. */
  remember(requestId: string): void;
  /** Consume (and report) a tombstone; a late result can only see it once. */
  consume(requestId: string): boolean;
}

/**
 * Build an in-memory canceled-detection registry. `scheduleCleanup` is only a
 * seam for tests — both production contexts pass through to `setTimeout`.
 */
export function createCanceledDetectionTombstones(
  scheduleCleanup: (cleanup: () => void, ms: number) => unknown = (cleanup, ms) =>
    setTimeout(cleanup, ms),
): CanceledDetectionTombstones {
  const tombstones = new Set<string>();
  return {
    remember(requestId: string): void {
      tombstones.add(requestId);
      scheduleCleanup(() => {
        tombstones.delete(requestId);
      }, DETECTION_TOMBSTONE_TTL_MS);
    },
    consume(requestId: string): boolean {
      return tombstones.delete(requestId);
    },
  };
}
