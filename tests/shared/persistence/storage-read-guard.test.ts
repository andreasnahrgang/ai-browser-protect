import {
  StorageReadGuard,
  adoptStorageChange,
  readGuarded,
} from '../../../src/shared/persistence/storage-read-guard';

describe('StorageReadGuard', () => {
  test('starts unchanged and tracks every mark', () => {
    const guard = new StorageReadGuard();
    const snapshot = guard.snapshot();

    expect(guard.unchangedSince(snapshot)).toBe(true);
    guard.markChanged();
    expect(guard.unchangedSince(snapshot)).toBe(false);
    expect(guard.unchangedSince(guard.snapshot())).toBe(true);
  });
});

describe('readGuarded', () => {
  test('applies a read whose key did not change in flight', async () => {
    const guard = new StorageReadGuard();
    const apply = jest.fn();

    await readGuarded(guard, async () => 'stored', apply);

    expect(apply).toHaveBeenCalledWith('stored');
  });

  test('drops a read that finished after the key changed', async () => {
    const guard = new StorageReadGuard();
    const apply = jest.fn();
    let resolveRead: (value: string) => void = () => undefined;
    const read = new Promise<string>((resolve) => {
      resolveRead = resolve;
    });

    const pending = readGuarded(guard, () => read, apply);
    guard.markChanged();
    resolveRead('stale');
    await pending;

    expect(apply).not.toHaveBeenCalled();
  });
});

describe('adoptStorageChange', () => {
  test('returns false without touching the guard when the key is absent', () => {
    const guard = new StorageReadGuard();
    const parse = jest.fn((raw: unknown) => String(raw));
    const apply = jest.fn();
    const snapshot = guard.snapshot();

    expect(adoptStorageChange(undefined, guard, parse, apply)).toBe(false);
    expect(parse).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
    expect(guard.snapshot()).toBe(snapshot);
  });

  test('marks the guard before applying the parsed new value', () => {
    const guard = new StorageReadGuard();
    const parse = jest.fn((raw: unknown) => `parsed:${String(raw)}`);
    const apply = jest.fn();
    const snapshot = guard.snapshot();
    const change = { oldValue: 'old', newValue: 'new' };

    expect(adoptStorageChange(change, guard, parse, apply)).toBe(true);

    expect(parse).toHaveBeenCalledWith('new');
    expect(apply).toHaveBeenCalledWith('parsed:new');
    expect(guard.unchangedSince(snapshot)).toBe(false);
  });
});
