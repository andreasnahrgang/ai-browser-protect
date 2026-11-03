/**
 * @jest-environment jsdom
 */
import { downloadVaultExport } from '../../src/options/vault-download';
import { serializeVaultFile, vaultFileName } from '../../src/options/vault-file';
import { emptyVaultData } from '../../src/shared/persistence/identity-vault';

const createObjectURL = jest.fn((_blob: Blob) => 'blob:pg-vault');
const revokeObjectURL = jest.fn((_url: string) => undefined);

beforeEach(() => {
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: createObjectURL,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: revokeObjectURL,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('downloadVaultExport', () => {
  test('downloads the serialized vault through a temporary object URL', () => {
    const vault = emptyVaultData();
    const clicked: HTMLAnchorElement[] = [];
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });

    downloadVaultExport(vault);

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0]?.[0] as Blob;
    expect(blob.type).toBe('application/json');
    expect(clicked).toHaveLength(1);
    expect(clicked[0].href).toBe('blob:pg-vault');
    expect(clicked[0].download).toBe(vaultFileName());
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:pg-vault');
    expect(click).toHaveBeenCalledTimes(1);
  });

  test('serializes the vault it was given, not an empty one', async () => {
    const vault = emptyVaultData();
    vault.records.push({
      id: 'pg-1',
      originalText: 'Ada Lovelace',
      normalizedKey: 'ada lovelace',
      entityType: 'PERSON',
      placeholder: '[PERSON_1]',
      syntheticValue: 'Grace Hopper',
      replacementMode: 'synthetic',
      pinned: false,
      createdAt: 1,
      updatedAt: 1,
      lastSeenAt: 1,
      usageCount: 1,
    });
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    downloadVaultExport(vault);

    const blob = createObjectURL.mock.calls[0]?.[0] as Blob;
    await expect(readBlob(blob)).resolves.toBe(serializeVaultFile(vault));
  });
});

/** jsdom's Blob predates Blob.text(), so read it through FileReader. */
function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('blob read failed'));
    reader.readAsText(blob);
  });
}
