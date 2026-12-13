import { CircuitBreaker } from '../../gateway-service/src/circuit-breaker';

describe('circuit breaker', () => {
  test('opens after the failure threshold and fails fast during the cooldown', () => {
    let now = 0;
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 100, now: () => now });

    expect(breaker.isOpen()).toBe(false);
    breaker.recordFailure();
    expect(breaker.isOpen()).toBe(false);
    breaker.recordFailure();
    expect(breaker.isOpen()).toBe(true);

    now = 50;
    expect(breaker.isOpen()).toBe(true);
  });

  test('allows a trial after the cooldown and reopens on another failure', () => {
    let now = 0;
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 100, now: () => now });
    breaker.recordFailure();
    breaker.recordFailure();

    now = 100;
    expect(breaker.isOpen()).toBe(false);

    breaker.recordFailure();
    expect(breaker.isOpen()).toBe(true);
  });

  test('a success closes the breaker and resets the counter', () => {
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 100 });

    breaker.recordFailure();
    breaker.recordSuccess();
    breaker.recordFailure();

    expect(breaker.isOpen()).toBe(false);
  });
});
