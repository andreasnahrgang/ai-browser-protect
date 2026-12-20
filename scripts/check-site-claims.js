'use strict';

// Product cards and maturity badges on the website are generated from the
// `labels` of website/facts/facts.json plus the card copy in
// website/facts/products.json. CI verifies both registers agree with the HTML;
// `npm run sync:site` rewrites the card blocks.

const fs = require('fs');

const SITE_FILES = [
  { path: 'website/public/index.html', lang: 'de' },
  { path: 'website/public/produkte.html', lang: 'de' },
  { path: 'website/public/en/index.html', lang: 'en' },
];
const FACTS_FILE = 'website/facts/facts.json';
const PRODUCTS_FILE = 'website/facts/products.json';
const MARKER_OPEN = '<!-- cards:start -->';
const MARKER_CLOSE = '<!-- cards:end -->';
const BADGE_SOURCE = 'class="badge[^"]*"[^>]*data-product="([^"]+)"[^>]*>\\s*([^<]+?)\\s*<';

function badgeRegex() {
  return new RegExp(BADGE_SOURCE, 'g');
}

function buildLabelRegistry(facts) {
  const registry = new Map();
  for (const fact of facts) {
    for (const [productId, labels] of Object.entries(fact.labels || {})) {
      const existing = registry.get(productId);
      if (existing) {
        throw new Error(`product "${productId}" is declared by both "${existing.factId}" and "${fact.id}"`);
      }
      registry.set(productId, { labels, factId: fact.id });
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

function validateSiteClaims({ badges, registry, lang }) {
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
    } else if (entry.labels[lang] !== label) {
      errors.push(`badge for "${productId}" says "${label}" but the register says "${entry.labels[lang]}" for "${lang}" – run npm run sync:site`);
    }
  }
  for (const productId of registry.keys()) {
    if (!present.has(productId)) {
      errors.push(`product "${productId}" is registered in ${FACTS_FILE} but has no badge on the site`);
    }
  }
  return [...new Set(errors)];
}

function renderCards(products, registry, lang) {
  return products.map((product) => {
    const entry = registry.get(product.id);
    if (!entry) {
      throw new Error(`product "${product.id}" from ${PRODUCTS_FILE} has no labels in ${FACTS_FILE}`);
    }
    const label = entry.labels[lang];
    if (!label) {
      throw new Error(`product "${product.id}" has no "${lang}" label in ${FACTS_FILE}`);
    }
    const title = (product.title || {})[lang];
    const summary = (product.summary || {})[lang];
    if (!title || !summary) {
      throw new Error(`product "${product.id}" has no "${lang}" title or summary in ${PRODUCTS_FILE}`);
    }
    for (const text of [label, title, summary]) {
      if (/[<>]/.test(text)) {
        throw new Error(`product "${product.id}" contains HTML-significant characters – keep the registers plain text`);
      }
    }
    return `<div class="card"><h3>${title}</h3><p>${summary}</p><span class="badge" data-product="${product.id}">${label}</span></div>`;
  }).join('\n');
}

function applyCards(html, rendered) {
  const open = html.indexOf(MARKER_OPEN);
  const close = html.indexOf(MARKER_CLOSE);
  if (open === -1 || close === -1 || close < open) {
    throw new Error(`cards markers missing – keep ${MARKER_OPEN} and ${MARKER_CLOSE} around the card block`);
  }
  const lineStart = html.lastIndexOf('\n', open) + 1;
  const indent = html.slice(lineStart, open);
  const block = rendered
    .split('\n')
    .map((line) => indent + line)
    .join('\n');
  const next = html.slice(0, open + MARKER_OPEN.length) + '\n' + block + '\n' + indent + html.slice(close);
  return { html: next, changed: next !== html };
}

function main() {
  const fix = process.argv.includes('--fix');
  const facts = JSON.parse(fs.readFileSync(FACTS_FILE, 'utf8')).facts;
  const products = JSON.parse(fs.readFileSync(PRODUCTS_FILE, 'utf8')).products;
  const registry = buildLabelRegistry(facts);
  let failed = false;
  let updated = 0;
  for (const { path, lang } of SITE_FILES) {
    let html = fs.readFileSync(path, 'utf8');
    const rendered = renderCards(products, registry, lang);
    const applied = applyCards(html, rendered);
    if (fix && applied.changed) {
      fs.writeFileSync(path, applied.html);
      html = applied.html;
      updated += 1;
      console.log(`site claims: updated ${path}`);
    }
    const errors = validateSiteClaims({ badges: extractBadges(html), registry, lang });
    if (!fix && applied.changed) {
      errors.push(`${path}: card block differs from the registers – run npm run sync:site`);
    }
    for (const error of errors) {
      failed = true;
      console.error(`site claims: ${error}`);
    }
  }
  if (fix) {
    console.log(updated > 0 ? `site claims: ${updated} file(s) synced` : 'site claims: already in sync');
    if (failed) process.exit(1);
    return;
  }
  if (failed) process.exit(1);
  console.log(`site claims: ${registry.size} products match the facts register`);
}

if (require.main === module) main();

module.exports = { buildLabelRegistry, validateSiteClaims, extractBadges, renderCards, applyCards };
