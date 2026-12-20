'use strict';

// Maturity badges on the website are driven by the `labels` of
// website/facts/facts.json: the register is the single source. This script
// verifies it in CI or applies it to the HTML with `npm run sync:site`.

const fs = require('fs');

const SITE_FILES = ['website/public/index.html', 'website/public/produkte.html'];
const FACTS_FILE = 'website/facts/facts.json';
const BADGE_SOURCE = 'class="badge[^"]*"[^>]*data-product="([^"]+)"[^>]*>\\s*([^<]+?)\\s*<';

function badgeRegex() {
  return new RegExp(BADGE_SOURCE, 'g');
}

function buildLabelRegistry(facts) {
  const registry = new Map();
  for (const fact of facts) {
    for (const [productId, label] of Object.entries(fact.labels || {})) {
      const existing = registry.get(productId);
      if (existing) {
        throw new Error(`product "${productId}" is declared by both "${existing.factId}" and "${fact.id}"`);
      }
      registry.set(productId, { label, factId: fact.id });
    }
  }
  return registry;
}

function extractBadges(html) {
  const badges = [];
  const re = badgeRegex();
  let match;
  while ((match = re.exec(html)) !== null) {
    badges.push({ productId: match[1], label: match[2] });
  }
  return badges;
}

function validateSiteClaims({ badges, registry }) {
  const errors = [];
  if (badges.length === 0) {
    errors.push('no badges found on the website – extraction is broken or the page lost its maturity labels');
  }
  const present = new Set();
  for (const { productId, label } of badges) {
    present.add(productId);
    const entry = registry.get(productId);
    if (!entry) {
      errors.push(`unknown product "${productId}" – declare it in a fact's labels in ${FACTS_FILE}`);
    } else if (entry.label !== label) {
      errors.push(`badge for "${productId}" says "${label}" but the register says "${entry.label}" – run npm run sync:site`);
    }
  }
  for (const productId of registry.keys()) {
    if (!present.has(productId)) {
      errors.push(`product "${productId}" is registered in ${FACTS_FILE} but has no badge on the site`);
    }
  }
  return [...new Set(errors)];
}

function applyLabels(html, registry) {
  let changed = false;
  const out = html.replace(badgeRegex(), (full, productId, label) => {
    const entry = registry.get(productId);
    if (!entry || entry.label === label) return full;
    changed = true;
    return full.replace(`>${label}<`, `>${entry.label}<`);
  });
  return { html: out, changed };
}

function main() {
  const fix = process.argv.includes('--fix');
  const facts = JSON.parse(fs.readFileSync(FACTS_FILE, 'utf8')).facts;
  const registry = buildLabelRegistry(facts);
  if (fix) {
    let updated = 0;
    for (const file of SITE_FILES) {
      const before = fs.readFileSync(file, 'utf8');
      const { html, changed } = applyLabels(before, registry);
      if (changed) {
        fs.writeFileSync(file, html);
        updated += 1;
        console.log(`site claims: updated ${file}`);
      }
    }
    console.log(updated > 0 ? `site claims: ${updated} file(s) synced from ${FACTS_FILE}` : 'site claims: already in sync');
    return;
  }
  const badges = SITE_FILES.flatMap((file) => extractBadges(fs.readFileSync(file, 'utf8')));
  const errors = validateSiteClaims({ badges, registry });
  if (errors.length > 0) {
    for (const error of errors) console.error(`site claims: ${error}`);
    process.exit(1);
  }
  console.log(`site claims: ${registry.size} products match the facts register`);
}

if (require.main === module) main();

module.exports = { buildLabelRegistry, validateSiteClaims, extractBadges, applyLabels };
