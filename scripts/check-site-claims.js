'use strict';

// Every badge shown on the website must be backed by a fact in
// website/facts/facts.json. Changing a maturity badge therefore forces a
// deliberate edit of this table, never a silent claim.
const BADGE_FACTS = {
  'Public Beta': 'product-variants',
  'Aktiv': 'product-variants',
  'Beta': 'product-variants',
  'In Entwicklung': 'product-variants',
  'Fundament': 'ai-site-shield',
  'In Arbeit': 'management-reporting',
};

const SITE_FILES = [
  'website/public/index.html',
  'website/public/produkte.html',
];

const FACTS_FILE = 'website/facts/facts.json';

function extractBadges(html) {
  const badges = [];
  const re = /class="badge[^"]*"[^>]*>\s*([^<]+?)\s*</g;
  let match;
  while ((match = re.exec(html)) !== null) {
    badges.push(match[1]);
  }
  return badges;
}

function validateSiteClaims({ badges, factIds }) {
  const errors = [];
  if (badges.length === 0) {
    errors.push('no badges found on the website – extraction is broken or the page lost its maturity labels');
  }
  for (const badge of new Set(badges)) {
    const factId = BADGE_FACTS[badge];
    if (!factId) {
      errors.push(`unknown badge "${badge}" – add it to BADGE_FACTS with a fact id from ${FACTS_FILE}`);
    } else if (!factIds.includes(factId)) {
      errors.push(`badge "${badge}" maps to missing fact "${factId}" in ${FACTS_FILE}`);
    }
  }
  return errors;
}

function main() {
  const fs = require('fs');
  const badges = SITE_FILES.flatMap((file) => extractBadges(fs.readFileSync(file, 'utf8')));
  const factIds = JSON.parse(fs.readFileSync(FACTS_FILE, 'utf8')).facts.map((fact) => fact.id);
  const errors = validateSiteClaims({ badges, factIds });
  if (errors.length > 0) {
    for (const error of errors) console.error(`site claims: ${error}`);
    process.exit(1);
  }
  console.log(`site claims: ${new Set(badges).size} badges match the facts register`);
}

if (require.main === module) main();

module.exports = { validateSiteClaims, extractBadges, BADGE_FACTS };
