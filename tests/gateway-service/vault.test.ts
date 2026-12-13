import { MappingVault } from '../../gateway-service/src/vault';

const KEY = new Uint8Array(32).fill(7);

describe('mapping vault', () => {
  test('round-trips a mapping per tenant', () => {
    const vault = new MappingVault({ masterKey: KEY });
    const id = vault.store('tenant-a', { '[EMAIL_1]': 'max@example.com' });
    expect(vault.resolve(id, 'tenant-a')).toEqual({ '[EMAIL_1]': 'max@example.com' });
  });

  test('does not expose a mapping to another tenant', () => {
    const vault = new MappingVault({ masterKey: KEY });
    const id = vault.store('tenant-a', { '[EMAIL_1]': 'max@example.com' });
    expect(vault.resolve(id, 'tenant-b')).toBeNull();
    expect(vault.delete(id, 'tenant-b')).toBe(false);
  });

  test('expires mappings after the TTL', () => {
    let now = 1_000;
    const vault = new MappingVault({ masterKey: KEY, ttlMs: 500, now: () => now });
    const id = vault.store('tenant-a', { '[EMAIL_1]': 'max@example.com' });
    now += 499;
    expect(vault.resolve(id, 'tenant-a')).not.toBeNull();
    now += 1;
    expect(vault.resolve(id, 'tenant-a')).toBeNull();
    expect(vault.size()).toBe(0);
  });

  test('deletes a mapping', () => {
    const vault = new MappingVault({ masterKey: KEY });
    const id = vault.store('tenant-a', { '[EMAIL_1]': 'max@example.com' });
    expect(vault.delete(id, 'tenant-a')).toBe(true);
    expect(vault.resolve(id, 'tenant-a')).toBeNull();
  });

  test('evicts the oldest mapping at the size limit', () => {
    const vault = new MappingVault({ masterKey: KEY, maxEntries: 2 });
    const first = vault.store('tenant-a', { a: '1' });
    vault.store('tenant-a', { b: '2' });
    vault.store('tenant-a', { c: '3' });
    expect(vault.resolve(first, 'tenant-a')).toBeNull();
    expect(vault.size()).toBe(2);
  });

  test('rejects a master key of the wrong length', () => {
    expect(() => new MappingVault({ masterKey: new Uint8Array(16) })).toThrow(/32 bytes/);
  });
});
