import fs from 'fs';
import path from 'path';

interface InventoryEntry {
  id: string;
  category: string;
  origin: string;
  processing: string;
  storage: { location: string; ttl: string; encryption: string };
  transmission: string;
  purpose: string;
  permissions: string[];
  storeDeclarations: { chrome: Record<string, boolean>; edge: Record<string, boolean> };
  privacyPolicyAnchor: string;
  evidence: { code: string[]; test?: string[]; canary?: string[] };
  owner: string;
  status: 'verified' | 'to-verify';
  lastReviewed: string;
}

const root = path.join(__dirname, '../..');
const inventory = JSON.parse(
  fs.readFileSync(path.join(root, 'docs/security/data-inventory.json'), 'utf8'),
) as { version: number; entries: InventoryEntry[] };

const ALLOWED_TRANSMISSION = ['none', 'local-native-host', 'customer-initiated', 'aggregate-only'];
const CHROME_CATEGORIES = [
  'personallyIdentifiableInformation',
  'healthInformation',
  'financialAndPaymentInformation',
  'authenticationInformation',
  'personalCommunications',
  'location',
  'webHistory',
  'userActivity',
  'websiteContent',
];
const EDGE_FIELDS = [
  'dataHandled',
  'sharedWithThirdParties',
  'soldToThirdParties',
  'transferredOffDevice',
  'userInitiatedExport',
];

function collectManifests(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'coverage', 'release', '.git', '.bifrost'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...collectManifests(full));
    else if (entry.name === 'manifest.json' || entry.name === 'manifest.enterprise.json') results.push(full);
  }
  return results;
}

function manifestPermissions(file: string): string[] {
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8')) as {
    permissions?: string[];
    optional_permissions?: string[];
  };
  return [...(manifest.permissions ?? []), ...(manifest.optional_permissions ?? [])];
}

describe('data inventory', () => {
  test('entries have the required shape', () => {
    expect(inventory.version).toBeGreaterThanOrEqual(1);
    expect(inventory.entries.length).toBeGreaterThan(0);
    const ids = new Set<string>();
    for (const entry of inventory.entries) {
      for (const field of [
        entry.id, entry.category, entry.origin, entry.processing, entry.transmission,
        entry.purpose, entry.owner, entry.privacyPolicyAnchor,
        entry.storage.location, entry.storage.ttl, entry.storage.encryption,
      ]) {
        expect(typeof field).toBe('string');
        expect(field.length).toBeGreaterThan(0);
      }
      expect(entry.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(['verified', 'to-verify']).toContain(entry.status);
      expect(ALLOWED_TRANSMISSION).toContain(entry.transmission);
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);

      expect(Object.keys(entry.storeDeclarations).sort()).toEqual(['chrome', 'edge']);
      const unknownChrome = Object.keys(entry.storeDeclarations.chrome).filter(
        (key) => !CHROME_CATEGORIES.includes(key),
      );
      expect(unknownChrome).toEqual([]);
      expect(Object.keys(entry.storeDeclarations.edge).sort()).toEqual([...EDGE_FIELDS].sort());
    }
  });

  test('evidence paths exist', () => {
    for (const entry of inventory.entries) {
      const files = [
        ...entry.evidence.code,
        ...(entry.evidence.test ?? []),
        ...(entry.evidence.canary ?? []),
      ];
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) {
        expect({ file, exists: fs.existsSync(path.join(root, file)) }).toEqual({ file, exists: true });
      }
    }
  });

  test('manifest permissions and the inventory map each other', () => {
    const manifestFiles = collectManifests(root);
    expect(manifestFiles.length).toBeGreaterThan(0);
    const fromManifests = new Set(manifestFiles.flatMap(manifestPermissions));
    const fromInventory = new Set(inventory.entries.flatMap((entry) => entry.permissions));

    const unmapped = [...fromManifests].filter((permission) => !fromInventory.has(permission));
    const unused = [...fromInventory].filter((permission) => !fromManifests.has(permission));

    expect({ unmapped, unused }).toEqual({ unmapped: [], unused: [] });
  });
});
