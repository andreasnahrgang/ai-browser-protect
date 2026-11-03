/**
 * Guards a context's one-time storage read against a change it already adopted.
 *
 * Every context subscribes to `chrome.storage.onChanged` before its first read
 * so no update is missed. That ordering also means a change can land while the
 * read is in flight; assigning the read's result afterwards would restore the
 * older snapshot over the value the listener already applied. Take
 * {@link snapshot} before awaiting and assign the result only when
 * {@link unchangedSince} still holds.
 */
export class StorageReadGuard {
  private revision = 0;

  markChanged(): void {
    this.revision += 1;
  }

  snapshot(): number {
    return this.revision;
  }

  unchangedSince(snapshot: number): boolean {
    return this.revision === snapshot;
  }
}

/**
 * Apply a one-time read unless its key changed while the read was in flight;
 * the `chrome.storage.onChanged` listener has already applied the newer record.
 */
export async function readGuarded<T>(
  guard: StorageReadGuard,
  read: () => Promise<T>,
  apply: (value: T) => void,
): Promise<void> {
  const snapshot = guard.snapshot();
  const value = await read();
  if (guard.unchangedSince(snapshot)) apply(value);
}

/**
 * Adopt a changed key from a storage batch: mark the guard so an in-flight
 * initial read cannot overwrite it, then parse and apply the new value.
 * Returns false when the batch did not touch `key`.
 */
export function adoptStorageChange<T>(
  change: chrome.storage.StorageChange | undefined,
  guard: StorageReadGuard,
  parse: (raw: unknown) => T,
  apply: (value: T) => void,
): boolean {
  if (!change) return false;
  guard.markChanged();
  apply(parse(change.newValue));
  return true;
}
