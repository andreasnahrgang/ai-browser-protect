/**
 * Consecutive-failure circuit breaker for the detection path.
 *
 * After `failureThreshold` failures the breaker opens for `cooldownMs`; while
 * open, requests fail fast with 503 instead of queueing behind a broken
 * engine. After the cooldown one request may try again (half-open); a success
 * closes the breaker, a failure re-opens it immediately.
 */
export interface CircuitBreakerOptions {
  failureThreshold?: number;
  cooldownMs?: number;
  now?: () => number;
}

export class CircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 5;
    this.cooldownMs = options.cooldownMs ?? 30_000;
    this.now = options.now ?? Date.now;
  }

  /** True while the breaker is open; after the cooldown it allows one trial. */
  isOpen(): boolean {
    if (this.openedAt === null) return false;
    if (this.now() - this.openedAt < this.cooldownMs) return true;
    this.openedAt = null;
    this.failures = this.failureThreshold - 1;
    return false;
  }

  /** Read-only view for readiness reporting: true while within the open
   *  cooldown. Unlike isOpen() it never transitions to half-open. */
  isRecovering(): boolean {
    return this.openedAt !== null && this.now() - this.openedAt < this.cooldownMs;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openedAt = null;
  }

  recordFailure(): void {
    this.failures += 1;
    if (this.failures >= this.failureThreshold) this.openedAt = this.now();
  }
}
