import seed from '../../../packs/ai-site-shield/seed.json';
import {
  buildManifest,
  normalizeDomain,
  validateRegistryEntry,
  type AiSiteRegistryEntry,
} from '../../../src/shared/ai-site-shield/registry';

describe('ai site shield seed catalog', () => {
  const entries = seed.entries as AiSiteRegistryEntry[];

  test('every entry is valid and every domain is unique', () => {
    const domains = new Set<string>();

    for (const entry of entries) {
      expect({ domain: entry.domain, errors: validateRegistryEntry(entry) }).toEqual({
        domain: entry.domain,
        errors: [],
      });
      const domain = normalizeDomain(entry.domain);
      expect(domain).not.toBeNull();
      expect(domains.has(domain as string)).toBe(false);
      domains.add(domain as string);
    }
  });

  test('the document directories are present and only active entries are delivered', () => {
    expect(entries.some((entry) => entry.domain === 'theresanaiforthat.com')).toBe(true);
    expect(entries.some((entry) => entry.domain === 'gamma.app')).toBe(true);

    const manifest = buildManifest(entries, {
      version: 1,
      generatedAt: '2026-12-15T00:00:00.000Z',
      validUntil: '2026-12-16T00:00:00.000Z',
    });

    expect(manifest.entries.every((entry) => entry.riskTier === 2)).toBe(true);
    expect(manifest.entries.some((entry) => entry.domain === 'gamma.app')).toBe(false);
  });
});
