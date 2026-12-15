import {
  buildManifest,
  diffManifests,
  findManifestEntry,
  isManifestFresh,
  normalizeDomain,
  resolveRiskTier,
  validateRegistryEntry,
  type AiSiteManifest,
  type AiSiteRegistryEntry,
} from '../../../src/shared/ai-site-shield/registry';

function entry(overrides: Partial<AiSiteRegistryEntry> = {}): AiSiteRegistryEntry {
  return {
    domain: 'example.com',
    category: 'directory',
    capabilities: ['directory-readonly'],
    riskTier: 2,
    status: 'active',
    source: 'document',
    ...overrides,
  };
}

function manifest(domains: Array<[string, 0 | 1 | 2]>): AiSiteManifest {
  return {
    version: 1,
    generatedAt: '2026-12-15T00:00:00.000Z',
    validUntil: '2026-12-16T00:00:00.000Z',
    entries: domains.map(([domain, riskTier]) => ({
      domain,
      riskTier,
      capabilities: ['chat'],
    })),
  };
}

describe('ai site registry', () => {
  test('normalizes and rejects domains', () => {
    expect(normalizeDomain(' Example.COM. ')).toBe('example.com');
    expect(normalizeDomain('sub.example.co.uk')).toBe('sub.example.co.uk');
    expect(normalizeDomain('https://example.com')).toBeNull();
    expect(normalizeDomain('not a domain')).toBeNull();
    expect(normalizeDomain('localhost')).toBeNull();
  });

  test('validates registry entries', () => {
    expect(validateRegistryEntry(entry())).toEqual([]);
    expect(validateRegistryEntry(entry({ domain: 'bad_domain' }))).toEqual(['domain is invalid.']);
    expect(
      validateRegistryEntry(entry({ category: 'other' as AiSiteRegistryEntry['category'] })),
    ).toEqual(['category is invalid.']);
    expect(validateRegistryEntry(entry({ capabilities: [] }))).toEqual([
      'capabilities must not be empty.',
    ]);
    expect(
      validateRegistryEntry(entry({ capabilities: ['other' as AiSiteRegistryEntry['capabilities'][number]] })),
    ).toEqual(['capabilities contain an unknown value.']);
    expect(validateRegistryEntry(entry({ riskTier: 3 as 0 }))).toEqual([
      'riskTier must be 0, 1 or 2.',
    ]);
    expect(validateRegistryEntry(entry({ status: 'other' as AiSiteRegistryEntry['status'] }))).toEqual([
      'status is invalid.',
    ]);
    expect(validateRegistryEntry(entry({ source: 'other' as AiSiteRegistryEntry['source'] }))).toEqual([
      'source is invalid.',
    ]);
  });

  test('builds a sorted manifest from enforced entries only', () => {
    const result = buildManifest(
      [
        entry({ domain: 'zeta.example', capabilities: ['chat', 'upload'], riskTier: 0 }),
        entry({ domain: 'alpha.example', status: 'probation' }),
        entry({ domain: 'candidate.example', status: 'candidate' }),
        entry({ domain: 'retired.example', status: 'retired' }),
      ],
      { version: 4, generatedAt: '2026-12-15T00:00:00.000Z', validUntil: '2026-12-16T00:00:00.000Z' },
    );

    expect(result.version).toBe(4);
    expect(result.entries.map((item) => item.domain)).toEqual(['alpha.example', 'zeta.example']);
    expect(result.entries[1].capabilities).toEqual(['chat', 'upload']);
  });

  test('rejects duplicate and invalid domains', () => {
    expect(() => buildManifest([entry(), entry()], { version: 1, generatedAt: 'a', validUntil: 'b' }))
      .toThrow('Duplicate AI site domain: example.com');
    expect(() => buildManifest([entry({ domain: 'bad_domain' })], { version: 1, generatedAt: 'a', validUntil: 'b' }))
      .toThrow('Invalid AI site domain: bad_domain');
  });

  test('diffs manifests by domain', () => {
    const previous = manifest([['kept.example', 2], ['changed.example', 2], ['removed.example', 2]]);
    const next = manifest([['kept.example', 2], ['changed.example', 0], ['added.example', 1]]);

    const diff = diffManifests(previous, next);

    expect(diff.added.map((item) => item.domain)).toEqual(['added.example']);
    expect(diff.changed.map((item) => item.domain)).toEqual(['changed.example']);
    expect(diff.removed).toEqual(['removed.example']);
    expect(diffManifests(null, next).added).toHaveLength(3);
  });

  test('matches hosts on a label boundary', () => {
    const current = manifest([['example.com', 2]]);

    expect(findManifestEntry(current, 'example.com')?.domain).toBe('example.com');
    expect(findManifestEntry(current, 'chat.example.com')?.domain).toBe('example.com');
    expect(findManifestEntry(current, 'notexample.com')).toBeUndefined();
    expect(findManifestEntry(current, 'bad host')).toBeUndefined();
  });

  test('checks manifest freshness', () => {
    const current = manifest([['example.com', 2]]);

    expect(isManifestFresh(current, new Date('2026-12-15T12:00:00.000Z'))).toBe(true);
    expect(isManifestFresh(current, new Date('2026-12-16T00:00:01.000Z'))).toBe(false);
    expect(isManifestFresh({ ...current, validUntil: 'not a date' }, new Date())).toBe(false);
  });

  test('overrides may narrow but never disable tier 0', () => {
    const tierTwo = manifest([['two.example', 2]]).entries[0];
    const tierOne = manifest([['one.example', 1]]).entries[0];
    const tierZero = manifest([['zero.example', 0]]).entries[0];

    expect(resolveRiskTier(tierTwo, { 'two.example': 1 })).toBe(1);
    expect(resolveRiskTier(tierOne)).toBe(1);
    expect(resolveRiskTier(tierZero, { 'zero.example': 2 })).toBe(0);
  });
});
