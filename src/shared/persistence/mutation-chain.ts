/**
 * Per-key write serialization within one JS realm for `chrome.storage`.
 *
 * `chrome.storage` has no read-modify-write transaction: a get/set pair from
 * two contexts interleaves freely, and the later `set` silently discards the
 * earlier one. Modules in one realm run their mutators through this shared
 * chain, so calls that touch the same key — even from different modules — read
 * the value the previous call wrote.
 *
 * The chain is per realm by construction: the map is module scope, and every
 * extension context (service worker, popup, options page, content script)
 * gets its own copy. It orders writes within a context; it does not serialize
 * across them, so two contexts saving the same key are last-write-wins. The
 * key is the identity within a realm, not the module that mutates it.
 */

/** Tail of the write chain for each storage key, one entry per key. */
const mutationChains = new Map<string, Promise<unknown>>();

/**
 * Chain `task` after the current tail of a serialization queue.
 *
 * `run` settles with the task's own value or rejection; `tail` always settles
 * successfully, so one failure cannot wedge the queue. Callers that keep their
 * tail outside a map — a lifecycle transition, an object field — use this so
 * every queue in the extension applies the same ordering rule.
 */
export function serializeAfter<T>(
  tail: Promise<unknown>,
  task: () => Promise<T>,
): { run: Promise<T>; tail: Promise<void> } {
  const run = tail.then(task, task);
  return {
    run,
    tail: run.then(
      () => undefined,
      () => undefined,
    ),
  };
}

/**
 * Serialize a read-modify-write on one storage key.
 *
 * Mutations for a key run strictly in call order; a failed mutation cannot
 * wedge the chain (the next one starts regardless and observes whatever state
 * the failure left behind).
 */
export function mutateKey<T>(key: string, mutate: () => Promise<T>): Promise<T> {
  const { run, tail } = serializeAfter(mutationChains.get(key) ?? Promise.resolve(), mutate);
  mutationChains.set(key, tail);
  return run;
}
