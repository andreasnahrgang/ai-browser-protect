import type { IdentityVaultData } from '../shared/persistence/identity-vault';

import { serializeVaultFile, vaultFileName } from './vault-file';

/**
 * Save a vault export through the browser's download path. Kept apart from
 * `vault-file.ts`, which stays pure so parsing and merging are testable
 * without a document.
 */
export function downloadVaultExport(vault: IdentityVaultData): void {
  const blob = new Blob([serializeVaultFile(vault)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = vaultFileName();
  anchor.click();
  URL.revokeObjectURL(url);
}
