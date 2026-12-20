'use strict';

const {
  buildLabelRegistry,
  validateSiteClaims,
  extractBadges,
  applyLabels,
} = require('../../scripts/check-site-claims.js');

const FACTS = [
  {
    id: 'product-variants',
    labels: { 'browser-extension': 'Public Beta', 'mcp-server': 'Aktiv' },
  },
  { id: 'ai-site-shield', labels: { 'ai-site-shield': 'Fundament' } },
];

describe('buildLabelRegistry', () => {
  it('flattens the labels of every fact into product entries', () => {
    const registry = buildLabelRegistry(FACTS);
    expect(registry.get('browser-extension')).toEqual({
      label: 'Public Beta',
      factId: 'product-variants',
    });
    expect(registry.get('ai-site-shield')).toEqual({
      label: 'Fundament',
      factId: 'ai-site-shield',
    });
  });

  it('rejects a product declared by two facts', () => {
    const facts = [
      { id: 'a', labels: { 'browser-extension': 'Beta' } },
      { id: 'b', labels: { 'browser-extension': 'Aktiv' } },
    ];
    expect(() => buildLabelRegistry(facts)).toThrow(/browser-extension/);
  });
});

describe('validateSiteClaims', () => {
  const registry = () => buildLabelRegistry(FACTS);

  it('accepts badges that match the register', () => {
    const errors = validateSiteClaims({
      badges: [
        { productId: 'browser-extension', label: 'Public Beta' },
        { productId: 'ai-site-shield', label: 'Fundament' },
        { productId: 'mcp-server', label: 'Aktiv' },
      ],
      registry: registry(),
    });
    expect(errors).toEqual([]);
  });

  it('rejects a badge for a product nobody registered', () => {
    const errors = validateSiteClaims({
      badges: [{ productId: 'ki-blocker', label: 'Fundament' }],
      registry: registry(),
    });
    expect(errors.some((e) => /unknown product "ki-blocker"/.test(e))).toBe(true);
  });

  it('rejects a label that drifted from the register', () => {
    const errors = validateSiteClaims({
      badges: [{ productId: 'mcp-server', label: 'Preview' }],
      registry: registry(),
    });
    expect(errors.some((e) => /"Preview"/.test(e) && /"Aktiv"/.test(e))).toBe(true);
  });

  it('rejects a registered product with no badge on the site', () => {
    const errors = validateSiteClaims({
      badges: [{ productId: 'browser-extension', label: 'Public Beta' }],
      registry: registry(),
    });
    expect(errors.some((e) => /"mcp-server"/.test(e) && /no badge/.test(e))).toBe(true);
  });

  it('rejects an empty badge list so broken extraction cannot pass silently', () => {
    const errors = validateSiteClaims({ badges: [], registry: registry() });
    expect(errors.some((e) => /no badges found/.test(e))).toBe(true);
  });
});

describe('extractBadges', () => {
  it('reads product id and label from badge spans', () => {
    const html = [
      '<span class="badge" data-product="browser-extension">Public Beta</span>',
      '<span class="badge dev" data-product="ai-gateway-plugin">In Entwicklung</span>',
    ].join('\n');
    expect(extractBadges(html)).toEqual([
      { productId: 'browser-extension', label: 'Public Beta' },
      { productId: 'ai-gateway-plugin', label: 'In Entwicklung' },
    ]);
  });

  it('ignores spans without a product id', () => {
    expect(extractBadges('<span class="badge">Live</span>')).toEqual([]);
  });
});

describe('applyLabels', () => {
  it('rewrites drifted labels to the register value and reports the change', () => {
    const html = '<span class="badge" data-product="mcp-server">Preview</span>';
    const result = applyLabels(html, buildLabelRegistry(FACTS));
    expect(result.changed).toBe(true);
    expect(result.html).toBe('<span class="badge" data-product="mcp-server">Aktiv</span>');
  });

  it('leaves matching labels untouched', () => {
    const html = '<span class="badge" data-product="mcp-server">Aktiv</span>';
    const result = applyLabels(html, buildLabelRegistry(FACTS));
    expect(result.changed).toBe(false);
    expect(result.html).toBe(html);
  });
});
