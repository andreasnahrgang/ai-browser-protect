'use strict';

const {
  validateSiteClaims,
  extractBadges,
} = require('../../scripts/check-site-claims.js');

const FACT_IDS = [
  'product-variants',
  'ai-site-shield',
  'management-reporting',
];

describe('validateSiteClaims', () => {
  it('accepts every badge that maps to an existing fact', () => {
    const errors = validateSiteClaims({
      badges: ['Public Beta', 'Fundament', 'In Arbeit'],
      factIds: FACT_IDS,
    });
    expect(errors).toEqual([]);
  });

  it('rejects an unknown badge', () => {
    const errors = validateSiteClaims({ badges: ['Live'], factIds: FACT_IDS });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/unknown badge "Live"/);
  });

  it('rejects a badge whose mapped fact is missing from facts.json', () => {
    const errors = validateSiteClaims({
      badges: ['Fundament'],
      factIds: ['product-variants'],
    });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/"Fundament"/);
    expect(errors[0]).toMatch(/"ai-site-shield"/);
  });

  it('rejects an empty badge list so broken extraction cannot pass silently', () => {
    const errors = validateSiteClaims({ badges: [], factIds: FACT_IDS });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/no badges found/);
  });

  it('reports each bad badge once even when it appears repeatedly', () => {
    const errors = validateSiteClaims({
      badges: ['Live', 'Live', 'Public Beta'],
      factIds: FACT_IDS,
    });
    expect(errors).toHaveLength(1);
  });
});

describe('extractBadges', () => {
  it('collects the text of badge spans in document order', () => {
    const html = [
      '<span class="badge">Public Beta</span>',
      '<span class="badge dev">In Entwicklung</span>',
      '<span class="badge base">Fundament</span>',
    ].join('\n');
    expect(extractBadges(html)).toEqual([
      'Public Beta',
      'In Entwicklung',
      'Fundament',
    ]);
  });

  it('ignores non-badge spans', () => {
    expect(extractBadges('<span class="tag">Live</span>')).toEqual([]);
  });
});
