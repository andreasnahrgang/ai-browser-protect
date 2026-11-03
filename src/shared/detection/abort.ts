export function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;

  throw new DOMException('Detection canceled', 'AbortError');
}
