/**
 * In-memory mapping vault for reversible redaction (H1/H2).
 *
 * A mapping (placeholder → original value) is encrypted with a per-tenant key
 * derived from the deployment master key and kept only in process memory. It
 * expires after a TTL and is never written to disk or logged. KMS/HSM key
 * management is a deployment concern: this module takes the master key as
 * input and never persists it.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from 'node:crypto';

export interface MappingVaultOptions {
  /** 32-byte deployment master key. */
  masterKey: Uint8Array;
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

interface VaultEntry {
  tenantId: string;
  expiresAt: number;
  iv: Buffer;
  tag: Buffer;
  ciphertext: Buffer;
}

const INFO = 'pge-gateway-vault-v1';

export class MappingVault {
  private readonly entries = new Map<string, VaultEntry>();
  private readonly masterKey: Uint8Array;
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(options: MappingVaultOptions) {
    if (options.masterKey.length !== 32) throw new Error('The vault master key must be 32 bytes.');
    this.masterKey = options.masterKey;
    this.ttlMs = options.ttlMs ?? 15 * 60_000;
    this.maxEntries = options.maxEntries ?? 1_000;
    this.now = options.now ?? Date.now;
  }

  store(tenantId: string, mapping: Record<string, string>): string {
    this.prune();
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    const id = randomUUID();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.tenantKey(tenantId), iv);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(mapping), 'utf8'),
      cipher.final(),
    ]);
    this.entries.set(id, {
      tenantId,
      expiresAt: this.now() + this.ttlMs,
      iv,
      tag: cipher.getAuthTag(),
      ciphertext,
    });
    return id;
  }

  resolve(id: string, tenantId: string): Record<string, string> | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(id);
      return null;
    }
    // Tenant isolation: a mapping is invisible to any other tenant, even with
    // the correct ID.
    if (entry.tenantId !== tenantId) return null;
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.tenantKey(tenantId), entry.iv, {
        authTagLength: 16,
      });
      decipher.setAuthTag(entry.tag);
      const plain = Buffer.concat([
        decipher.update(entry.ciphertext),
        decipher.final(),
      ]).toString('utf8');
      return JSON.parse(plain) as Record<string, string>;
    } catch {
      return null;
    }
  }

  delete(id: string, tenantId: string): boolean {
    const entry = this.entries.get(id);
    if (!entry || entry.tenantId !== tenantId) return false;
    return this.entries.delete(id);
  }

  size(): number {
    this.prune();
    return this.entries.size;
  }

  private prune(): void {
    const now = this.now();
    for (const [id, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(id);
    }
  }

  private tenantKey(tenantId: string): Buffer {
    return Buffer.from(
      hkdfSync('sha256', this.masterKey, Buffer.from(tenantId, 'utf8'), INFO, 32)
    );
  }
}
