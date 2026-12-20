'use strict';

const {
  buildLabelRegistry,
  validateSiteClaims,
  extractBadges,
  renderCards,
  applyCards,
} = require('../../scripts/check-site-claims.js');

const FACTS = [
  {
    id: 'product-variants',
    labels: {
      'browser-extension': { de: 'Public Beta', en: 'Public beta' },
      'mcp-server': { de: 'Aktiv', en: 'Active' },
    },
  },
  { id: 'ai-site-shield', labels: { 'ai-site-shield': { de: 'Fundament', en: 'Foundation' } } },
];

const PRODUCTS = [
  { id: 'browser-extension', title: { de: 'Browser-Erweiterung', en: 'Browser extension' }, summary: { de: 'Kurz.', en: 'Short.' } },
  { id: 'mcp-server', title: { de: 'MCP-Server', en: 'MCP server' }, summary: { de: 'Kurz.', en: 'Short.' } },
  { id: 'ai-site-shield', title: { de: 'KI Blocker', en: 'KI Blocker' }, summary: { de: 'Kurz.', en: 'Short.' } },
];

describe('buildLabelRegistry', () => {
  it('flattens the labels of every fact into product entries', () => {
    const registry = buildLabelRegistry(FACTS);
    expect(registry.get('browser-extension')).toEqual({
      labels: { de: 'Public Beta', en: 'Public beta' },
      factId: 'product-variants',
    });
  });

  it('rejects a product declared by two facts', () => {
    const facts = [
      { id: 'a', labels: { 'mcp-server': { de: 'Beta', en: 'Beta' } } },
      { id: 'b', labels: { 'mcp-server': { de: 'Aktiv', en: 'Active' } } },
    ];
    expect(() => buildLabelRegistry(facts)).toThrow(/mcp-server/);
  });
});

describe('validateSiteClaims', () => {
  const registry = () => buildLabelRegistry(FACTS);

  it('accepts badges that match the register for their language', () => {
    const errors = validateSiteClaims({
      badges: [
        { productId: 'browser-extension', label: 'Public beta' },
        { productId: 'mcp-server', label: 'Active' },
        { productId: 'ai-site-shield', label: 'Foundation' },
      ],
      registry: registry(),
      lang: 'en',
    });
    expect(errors).toEqual([]);
  });

  it('rejects a badge for a product nobody registered', () => {
    const errors = validateSiteClaims({
      badges: [{ productId: 'ki-blocker', label: 'Fundament' }],
      registry: registry(),
      lang: 'de',
    });
    expect(errors.some((e) => /unknown product "ki-blocker"/.test(e))).toBe(true);
  });

  it('rejects a label that drifted from the register', () => {
    const errors = validateSiteClaims({
      badges: [{ productId: 'mcp-server', label: 'Preview' }],
      registry: registry(),
      lang: 'de',
    });
    expect(errors.some((e) => /"Preview"/.test(e) && /"Aktiv"/.test(e))).toBe(true);
  });

  it('rejects a registered product with no badge on the site', () => {
    const errors = validateSiteClaims({
      badges: [{ productId: 'mcp-server', label: 'Aktiv' }],
      registry: registry(),
      lang: 'de',
    });
    expect(errors.some((e) => /"browser-extension"/.test(e) && /no badge/.test(e))).toBe(true);
  });

  it('rejects an empty badge list so broken extraction cannot pass silently', () => {
    const errors = validateSiteClaims({ badges: [], registry: registry(), lang: 'de' });
    expect(errors.some((e) => /no badges found/.test(e))).toBe(true);
  });
});

describe('extractBadges', () => {
  it('reads product id and label from badge spans', () => {
    const html = '<span class="badge" data-product="mcp-server">Aktiv</span>';
    expect(extractBadges(html)).toEqual([{ productId: 'mcp-server', label: 'Aktiv' }]);
  });
});

describe('renderCards', () => {
  it('renders one card per product, in order, with the registered badge', () => {
    const html = renderCards(PRODUCTS, buildLabelRegistry(FACTS), 'de');
    const ids = [...html.matchAll(/data-product="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(['browser-extension', 'mcp-server', 'ai-site-shield']);
    expect(html).toContain('<h3>MCP-Server</h3>');
    expect(html).toContain('>Aktiv<');
  });

  it('rejects a product without a register entry', () => {
    const products = [...PRODUCTS, { id: 'ghost', title: { de: 'Geist' }, summary: { de: 'x' } }];
    expect(() => renderCards(products, buildLabelRegistry(FACTS), 'de')).toThrow(/ghost/);
  });

  it('rejects a product without a label in the requested language', () => {
    const registry = buildLabelRegistry([{ id: 'a', labels: { 'mcp-server': { de: 'Aktiv' } } }]);
    expect(() => renderCards([PRODUCTS[1]], registry, 'en')).toThrow(/mcp-server/);
  });
});

describe('applyCards', () => {
  const registry = () => buildLabelRegistry(FACTS);

  it('replaces the content between the markers and reports the change', () => {
    const html = '<div>\n  <!-- cards:start -->\n  alt\n  <!-- cards:end -->\n</div>';
    const result = applyCards(html, renderCards(PRODUCTS, registry(), 'de'));
    expect(result.changed).toBe(true);
    expect(result.html).not.toContain('alt');
    expect(result.html).toContain('data-product="browser-extension"');
    expect(result.html).toMatch(/\n  <div class="card">/);
  });

  it('reports no change when the rendered cards already match', () => {
    const first = applyCards('<div>\n<!-- cards:start -->\n<!-- cards:end -->\n</div>', renderCards(PRODUCTS, registry(), 'de'));
    const second = applyCards(first.html, renderCards(PRODUCTS, registry(), 'de'));
    expect(second.changed).toBe(false);
  });

  it('throws when the markers are missing', () => {
    expect(() => applyCards('<div>keine Marker</div>', 'x')).toThrow(/cards:start/);
  });
});
