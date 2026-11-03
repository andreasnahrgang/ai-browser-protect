import type { IdentityVaultData } from '../shared/persistence/identity-vault';
import { errorMessage } from '../shared/protocol/error-message';
import type { StatusRead } from '../shared/protocol/status-read';

/** Validated contents of an exported vault file. */
export interface VaultFileContents {
  records: unknown;
  counters?: unknown;
}

function failure(error: string): StatusRead<VaultFileContents> {
  return { ok: false, error };
}

/** Encode a vault for export. The matching parser is {@link parseVaultFile}. */
export function serializeVaultFile(vault: IdentityVaultData): string {
  return JSON.stringify(vault, null, 2);
}

/** Download name for an export, dated so repeated exports stay distinguishable. */
export function vaultFileName(date: Date = new Date()): string {
  return `privacy-guardrail-vault-${date.toISOString().slice(0, 10)}.json`;
}

/**
 * Decode an exported vault file without touching storage. Shape checks stay
 * here so the model only has to merge the records it accepts.
 */
export function parseVaultFile(text: string): StatusRead<VaultFileContents> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return failure(`Failed to import vault: ${errorMessage(error)}`);
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray((parsed as { records?: unknown }).records)
  ) {
    return failure('Invalid vault file: missing records array.');
  }
  const { records, counters } = parsed as { records: unknown; counters?: unknown };
  return { ok: true, value: { records, counters } };
}
