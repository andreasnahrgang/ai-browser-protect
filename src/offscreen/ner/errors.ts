export class NerProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NerProviderUnavailableError';
  }
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;

  throw new DOMException('Detection canceled', 'AbortError');
}
