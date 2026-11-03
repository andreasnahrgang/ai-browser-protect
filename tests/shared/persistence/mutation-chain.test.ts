import { mutateKey } from '../../../src/shared/persistence/mutation-chain';

describe('mutateKey', () => {
  test('runs mutations on one key strictly in call order', async () => {
    const events: string[] = [];
    let releaseFirst!: () => void;

    const first = mutateKey('order', async () => {
      events.push('first:start');
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      events.push('first:end');
      return 'first';
    });
    const second = mutateKey('order', async () => {
      events.push('second:start');
      return 'second';
    });

    await Promise.resolve();
    expect(events).toEqual(['first:start']);

    releaseFirst();
    await expect(first).resolves.toBe('first');
    await expect(second).resolves.toBe('second');
    expect(events).toEqual(['first:start', 'first:end', 'second:start']);
  });

  test('a rejected mutation does not wedge the chain', async () => {
    const failed = mutateKey('failure', async () => {
      throw new Error('boom');
    });
    const next = mutateKey('failure', async () => 'recovered');

    await expect(failed).rejects.toThrow('boom');
    await expect(next).resolves.toBe('recovered');
  });

  test('different keys do not wait on each other', async () => {
    let releaseHeld!: () => void;
    const held = mutateKey('held', async () => {
      await new Promise<void>((resolve) => {
        releaseHeld = resolve;
      });
      return 'held';
    });
    const independent = mutateKey('independent', async () => 'independent');

    await expect(independent).resolves.toBe('independent');
    releaseHeld();
    await expect(held).resolves.toBe('held');
  });
});
