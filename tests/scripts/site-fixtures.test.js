const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  MAX_AGE_DAYS,
  checkSiteFixtures,
  parseProvenanceTable,
} = require('../../scripts/checks/check-site-fixtures');

const NOW = new Date('2026-06-01T00:00:00Z');

function writeFixtureTree(root, rows) {
  const dir = path.join(root, 'tests', 'fixtures', 'site-dom');
  fs.mkdirSync(dir, { recursive: true });
  for (const row of rows) {
    if (row.file === false) continue;
    fs.writeFileSync(path.join(dir, row.fixture), '<html></html>');
  }

  const table = [
    '# Captured site DOM',
    '',
    '| Fixture | Site | Last captured | Build |',
    '|---|---|---|---|',
    ...rows.map(
      (row) =>
        `| \`${row.fixture}\` | ${row.site ?? 'example.com'} | ${row.lastCaptured} | ${row.build ?? 'test-build'} |`,
    ),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'README.md'), table);
}

function rowsFor(date) {
  return [
    { fixture: 'chatgpt-web-mobile.html', lastCaptured: date },
    { fixture: 'claude.html', lastCaptured: date },
  ];
}

describe('site DOM fixture provenance check', () => {
  let tempRoot;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-site-fixtures-'));
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  test('parses fixture rows and ignores the header and separator', () => {
    const rows = parseProvenanceTable(
      [
        '| Fixture | Site | Last captured | Build |',
        '|---|---|---|---|',
        '| `a.html` | x | 2026-01-01 | b |',
      ].join('\n'),
    );

    expect(rows).toEqual([
      { fixture: 'a.html', site: 'x', lastCaptured: '2026-01-01', build: 'b' },
    ]);
  });

  test('accepts fixtures captured within the freshness window', () => {
    writeFixtureTree(tempRoot, rowsFor('2026-05-01'));

    expect(checkSiteFixtures(tempRoot, NOW)).toEqual([]);
  });

  test('rejects a fixture that was never captured from a live page', () => {
    writeFixtureTree(tempRoot, rowsFor('not yet captured'));

    const errors = checkSiteFixtures(tempRoot, NOW);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/never been captured from a live page/);
  });

  test('rejects a capture older than the freshness limit', () => {
    writeFixtureTree(tempRoot, rowsFor('2025-01-01'));

    const errors = checkSiteFixtures(tempRoot, NOW);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain(`${MAX_AGE_DAYS} days`);
  });

  test('rejects an unusable capture date', () => {
    writeFixtureTree(tempRoot, rowsFor('June 1, 2026'));

    expect(checkSiteFixtures(tempRoot, NOW)).toEqual(
      expect.arrayContaining([expect.stringMatching(/unusable capture date/)]),
    );
  });

  test('rejects a fixture file with no provenance row', () => {
    writeFixtureTree(tempRoot, rowsFor('2026-05-01'));
    fs.writeFileSync(path.join(tempRoot, 'tests', 'fixtures', 'site-dom', 'gemini.html'), '');

    expect(checkSiteFixtures(tempRoot, NOW)).toEqual(
      expect.arrayContaining([expect.stringMatching(/gemini\.html has no provenance row/)]),
    );
  });

  test('rejects a provenance row with no fixture file', () => {
    writeFixtureTree(tempRoot, [
      { fixture: 'claude.html', lastCaptured: '2026-05-01', file: false },
    ]);

    expect(checkSiteFixtures(tempRoot, NOW)).toEqual(
      expect.arrayContaining([expect.stringMatching(/has no matching \.html fixture/)]),
    );
  });

  test('reports a missing README instead of throwing', () => {
    expect(checkSiteFixtures(tempRoot, NOW)).toEqual([
      'Missing fixture provenance README: tests/fixtures/site-dom/README.md.',
    ]);
  });
});
