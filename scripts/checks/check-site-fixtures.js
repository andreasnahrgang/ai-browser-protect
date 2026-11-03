#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const FIXTURE_DIR = path.join('tests', 'fixtures', 'site-dom');
const README = path.join(FIXTURE_DIR, 'README.md');
const MAX_AGE_DAYS = 180;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The provenance table is the only record of when each site fixture last came
 * from a real page. The adapters are written against these files, so a fixture
 * that was never captured — or has gone stale — means the suite is pinning a
 * contract instead of detecting vendor markup drift. Release-strict runs this
 * check so a release cannot claim rot protection it does not have.
 */
function parseProvenanceTable(markdown) {
  const rows = [];
  for (const line of markdown.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;

    const cells = trimmed
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
    if (cells.length < 4) continue;

    const name = /^`([^`]+)`$/.exec(cells[0]);
    if (!name) continue;

    rows.push({
      fixture: name[1],
      site: cells[1],
      lastCaptured: cells[2],
      build: cells[3],
    });
  }
  return rows;
}

function formatAge(now, capturedAt) {
  const days = Math.max(0, Math.floor((now.getTime() - capturedAt) / 86_400_000));
  return `${days} day${days === 1 ? '' : 's'}`;
}

function checkSiteFixtures(rootDir = process.cwd(), now = new Date()) {
  const readmePath = path.join(rootDir, README);
  if (!fs.existsSync(readmePath)) {
    return [`Missing fixture provenance README: ${README}.`];
  }

  const errors = [];
  const rows = parseProvenanceTable(fs.readFileSync(readmePath, 'utf8'));
  if (rows.length === 0) {
    errors.push(`No provenance rows found in ${README}.`);
  }

  const fixtureDir = path.join(rootDir, FIXTURE_DIR);
  const files = fs.existsSync(fixtureDir)
    ? fs
        .readdirSync(fixtureDir)
        .filter((file) => file.endsWith('.html'))
        .sort()
    : [];
  const listed = new Set(rows.map((row) => row.fixture));

  for (const file of files) {
    if (!listed.has(file)) {
      errors.push(`${file} has no provenance row in ${README}; record its capture date.`);
    }
  }
  for (const row of rows) {
    if (!files.includes(row.fixture)) {
      errors.push(`Provenance row for ${row.fixture} has no matching .html fixture.`);
    }

    if (/\bnot yet captured\b/i.test(row.lastCaptured)) {
      errors.push(
        `${row.fixture} has never been captured from a live page; capture it before release.`,
      );
      continue;
    }
    if (!DATE_PATTERN.test(row.lastCaptured)) {
      errors.push(
        `${row.fixture} has an unusable capture date "${row.lastCaptured}"; use YYYY-MM-DD.`,
      );
      continue;
    }

    const capturedAt = new Date(`${row.lastCaptured}T00:00:00Z`);
    if (Number.isNaN(capturedAt.getTime())) {
      errors.push(`${row.fixture} has an invalid capture date "${row.lastCaptured}".`);
      continue;
    }
    if (now.getTime() - capturedAt.getTime() > MAX_AGE_DAYS * 86_400_000) {
      errors.push(
        `${row.fixture} was last captured ${formatAge(now, capturedAt)} ago (${row.lastCaptured}); ` +
          `re-capture it before release (limit ${MAX_AGE_DAYS} days).`,
      );
    }
  }

  return errors;
}

function main() {
  const errors = checkSiteFixtures();
  if (errors.length > 0) {
    console.error(
      ['Site DOM fixture check failed:', ...errors.map((error) => `- ${error}`)].join('\n'),
    );
    process.exitCode = 1;
    return;
  }

  console.log('Site DOM fixture provenance is current.');
}

if (require.main === module) {
  main();
}

module.exports = {
  MAX_AGE_DAYS,
  checkSiteFixtures,
  parseProvenanceTable,
};
